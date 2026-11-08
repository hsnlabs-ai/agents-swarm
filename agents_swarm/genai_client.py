"""Unified OpenAI-Compatible LLM gateway (/v1/chat/completions via httpx) for Gemini, OpenAI, Anthropic, Ollama, and vLLM."""

import time
from typing import Any

import httpx
from pydantic import BaseModel

from agents_swarm.config import HiveSettings
from agents_swarm.embeddings import LocalEmbeddingEngine, get_embedding_engine
from agents_swarm.honeycomb.idempotency import HoneycombIdempotencyGuard
from agents_swarm.models import GenAIQuotaExceededError

DEFAULT_PROVIDER_BASE_URLS: dict[str, str] = {
    "gemini_studio": "https://generativelanguage.googleapis.com/v1beta/openai",
    "gemini": "https://generativelanguage.googleapis.com/v1beta/openai",
    "openai": "https://api.openai.com/v1",
    "anthropic": "https://api.anthropic.com/v1",
    "ollama": "http://127.0.0.1:11434/v1",
    "openai_compatible": "http://127.0.0.1:8000/v1",
}

DEFAULT_PROVIDER_MODELS: dict[str, str] = {
    "gemini_studio": "gemini-flash-latest",
    "gemini": "gemini-flash-latest",
    "openai": "gpt-4o-mini",
    "anthropic": "claude-3-5-haiku-latest",
    "ollama": "llama3.2",
    "openai_compatible": "gpt-4o-mini",
}


class StructuredProbePlan(BaseModel):
    """Structured output schema for adaptive Scout probing or Inspector semantic clustering."""

    utterance: str
    rationale: str
    target_dimension: str


class GenAIGateway:
    """Agnostic OpenAI-Compatible gateway (/chat/completions via httpx.AsyncClient) with offline fallback."""

    def __init__(
        self,
        settings: HiveSettings | None = None,
        *,
        idempotency_guard: HoneycombIdempotencyGuard | None = None,
        embedding_engine: LocalEmbeddingEngine | None = None,
        http_transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.settings = settings or HiveSettings()
        self.idempotency_guard = idempotency_guard
        self._http_transport = http_transport
        self._client: httpx.AsyncClient | None = None
        self._live_model_fallbacks: dict[str, str] = {}
        self.last_usage: dict[str, int] = {"input": 0, "output": 0, "total": 0}
        self.embedding_engine: LocalEmbeddingEngine = (
            embedding_engine
            or get_embedding_engine(
                model_name=self.settings.local_embedding_model,
                dimension=self.settings.embedding_dimension,
            )
        )

    @property
    def effective_api_key(self) -> str:
        """Return the resolved API key across LLM_API_KEY and legacy GEMINI_API_KEY."""
        return (self.settings.llm_api_key or self.settings.gemini_api_key or "").strip()

    @property
    def effective_base_url(self) -> str:
        """Return the OpenAI-compatible base URL for the active provider."""
        custom = (self.settings.llm_base_url or "").strip().rstrip("/")
        if custom:
            return custom
        provider = (self.settings.ai_provider or "gemini_studio").strip().lower()
        return DEFAULT_PROVIDER_BASE_URLS.get(
            provider, DEFAULT_PROVIDER_BASE_URLS["gemini_studio"]
        )

    @property
    def is_live_configured(self) -> bool:
        """Return True if a live LLM endpoint is configured (unless forced to local simulation)."""
        provider = (self.settings.ai_provider or "gemini_studio").strip().lower()
        if provider == "local_simulation":
            return False
        if provider in {"ollama", "openai_compatible"}:
            return bool(self.effective_base_url)
        return bool(self.effective_api_key)

    def reset_client(self) -> None:
        """Invalidate the cached HTTP client so updated settings take effect immediately."""
        self._client = None

    def _get_client(self) -> httpx.AsyncClient:
        if not self.is_live_configured:
            raise RuntimeError("GenAIGateway live client requested without credentials.")
        if self._client is None:
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(30.0, connect=10.0),
                transport=self._http_transport,
            )
        return self._client

    def _build_headers(self) -> dict[str, str]:
        api_key = self.effective_api_key or "ollama"
        headers: dict[str, str] = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        }
        return headers

    def build_generation_config(
        self,
        *,
        use_thinking: bool = False,
        response_schema: type[BaseModel] | None = None,
        temperature: float = 0.4,
        model: str | None = None,
    ) -> dict[str, Any]:
        """Build an OpenAI-compatible generation parameters dict."""
        kwargs: dict[str, Any] = {"temperature": temperature}
        target_model = (model or self.settings.genai_model_flash or "").lower()
        if use_thinking and self.settings.genai_thinking_budget_tokens > 0:
            if any(
                prefix in target_model
                for prefix in ("gemini-2.5", "gemini-3", "gemini-pro", "o1", "o3", "deepseek-r1")
            ):
                kwargs["reasoning_effort"] = "medium"
        if response_schema is not None:
            kwargs["response_format"] = {"type": "json_object"}
        return kwargs

    @staticmethod
    def resolve_model(
        requested_model: str | None,
        fallback_alias: str = "gemini-flash-latest",
        *,
        provider: str | None = None,
    ) -> str:
        """Resolve a model identifier while preserving non-Gemini model names when another provider is active."""
        norm_provider = (provider or "").strip().lower()
        provider_fallback = DEFAULT_PROVIDER_MODELS.get(norm_provider, fallback_alias)
        raw = (requested_model or "").strip()
        if not raw or raw.lower() in {"latest", "auto", "default"}:
            return provider_fallback
        lower = raw.lower()
        if lower.startswith(("gemini-1.", "gemini-2.")):
            if "pro" in lower:
                return "gemini-pro-latest"
            if "lite" in lower:
                return "gemini-flash-lite-latest"
            return "gemini-flash-latest"
        if norm_provider and norm_provider not in {"gemini_studio", "gemini", "local_simulation"}:
            if lower.startswith("gemini-"):
                return provider_fallback
        return raw

    @staticmethod
    def _fallback_gemini_alias(selected_model: str) -> str:
        lower = selected_model.lower()
        if "pro" in lower:
            return "gemini-pro-latest"
        if "lite" in lower:
            return "gemini-flash-lite-latest"
        return "gemini-flash-latest"

    async def _post_chat_completion(
        self,
        *,
        model: str,
        prompt: str,
        extra_params: dict[str, Any],
        trace_id: str | None = None,
    ) -> str:
        client = self._get_client()
        url = f"{self.effective_base_url}/chat/completions"
        payload: dict[str, Any] = {
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            **extra_params,
        }
        response = await client.post(url, headers=self._build_headers(), json=payload)
        if response.status_code == 429:
            raise GenAIQuotaExceededError(
                f"HTTP 429 Rate Limit / Quota Exceeded from {url}: {response.text[:240]}"
            )
        if response.status_code >= 400:
            body_lower = response.text.lower()
            if "quota" in body_lower or "resource_exhausted" in body_lower or "rate_limit" in body_lower:
                raise GenAIQuotaExceededError(
                    f"Quota Exceeded ({response.status_code}) from {url}: {response.text[:240]}"
                )
            response.raise_for_status()
        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            return ""
        message = choices[0].get("message") or {}
        content = message.get("content")
        if isinstance(content, list):
            content = "".join(
                part.get("text", "") if isinstance(part, dict) else str(part)
                for part in content
            )
        result_text = str(content or "").strip()

        usage = data.get("usage") or {}
        input_tok = int(
            usage.get("prompt_tokens")
            or max(1, int(len(prompt.split()) * 1.35))
        )
        output_tok = int(
            usage.get("completion_tokens")
            or max(1, int(len(result_text.split()) * 1.35))
        )
        total_tok = int(usage.get("total_tokens") or (input_tok + output_tok))
        self.last_usage = {
            "input": input_tok,
            "output": output_tok,
            "total": total_tok,
        }

        try:
            from agents_swarm.observability import get_observability

            obs = get_observability(self.settings)
            if obs.is_enabled:
                obs.record_generation(
                    name=f"genai:{model}",
                    model=model,
                    input_messages=[{"role": "user", "content": prompt}],
                    output_text=result_text,
                    usage_details=self.last_usage,
                    trace_id=trace_id,
                )
        except Exception:
            pass

        return result_text

    async def generate_text(
        self,
        prompt: str,
        *,
        model: str | None = None,
        use_thinking: bool = False,
        fallback_text: str = "",
        target_scope_hash: str | None = None,
        idempotency_guard: HoneycombIdempotencyGuard | None = None,
        source_agent_id: str = "genai-gateway",
        session_id: str = "genai-session",
        trace_id: str | None = None,
    ) -> str:
        """Generate text via OpenAI-compatible /chat/completions or return deterministic offline fallback."""
        guard = idempotency_guard or self.idempotency_guard
        if guard is not None and target_scope_hash:
            claim = await guard.check_and_claim(
                target_scope_hash,
                source_agent_id=source_agent_id,
                session_id=session_id,
            )
            if claim.discarded:
                return fallback_text
        if not self.is_live_configured:
            return fallback_text

        provider = (self.settings.ai_provider or "gemini_studio").strip().lower()
        effective_requested = model
        if (
            effective_requested
            and effective_requested.lower().startswith("gemini-")
            and provider not in {"gemini_studio", "gemini", "local_simulation"}
        ):
            effective_requested = self.settings.llm_model or self.settings.genai_model_flash
        selected_model = self.resolve_model(
            effective_requested or self.settings.llm_model or self.settings.genai_model_flash,
            fallback_alias="gemini-flash-latest",
            provider=provider,
        )
        selected_model = self._live_model_fallbacks.get(selected_model, selected_model)
        cfg = self.build_generation_config(use_thinking=use_thinking, model=selected_model)
        try:
            text = await self._post_chat_completion(
                model=selected_model,
                prompt=prompt,
                extra_params=cfg,
                trace_id=trace_id,
            )
            return text or fallback_text
        except GenAIQuotaExceededError:
            raise
        except Exception as exc:
            msg = str(exc).lower()
            if "429" in msg or "quota" in msg or "resource_exhausted" in msg:
                raise GenAIQuotaExceededError(str(exc)) from exc
            if selected_model.lower().startswith("gemini-") and (
                "404" in msg or "not found" in msg
            ):
                fallback_latest = self._fallback_gemini_alias(selected_model)
                if selected_model != fallback_latest:
                    self._live_model_fallbacks[selected_model] = fallback_latest
                    try:
                        text = await self._post_chat_completion(
                            model=fallback_latest,
                            prompt=prompt,
                            extra_params=cfg,
                            trace_id=trace_id,
                        )
                        return text or fallback_text
                    except Exception:
                        return fallback_text
            return fallback_text

    async def verify_connection(self, test_model: str | None = None) -> dict[str, Any]:
        """Verify live OpenAI-compatible API connectivity and return model, reply, and latency."""
        provider = (self.settings.ai_provider or "gemini_studio").strip().lower()
        candidate_model = self.resolve_model(
            test_model or self.settings.llm_model or self.settings.genai_model_flash,
            fallback_alias="gemini-flash-latest",
            provider=provider,
        )
        if not self.is_live_configured:
            return {
                "ok": False,
                "model": candidate_model,
                "sample_reply": "",
                "latency_ms": 0,
                "error": "No LLM_API_KEY / GEMINI_API_KEY or local LLM_BASE_URL configured.",
            }
        prompt = (
            "Responda em português em 1 frase curta como uma consumidora brasileira "
            "cumprimentando um canal de atendimento oficial no WhatsApp."
        )
        started = time.perf_counter()
        try:
            self.reset_client()
            extra_cfg = {"temperature": 0.4}
            try:
                reply = await self._post_chat_completion(
                    model=candidate_model,
                    prompt=prompt,
                    extra_params=extra_cfg,
                )
                effective_model = candidate_model
            except Exception as inner_exc:
                msg = str(inner_exc).lower()
                fallback_latest = self._fallback_gemini_alias(candidate_model)
                if (
                    candidate_model.lower().startswith("gemini-")
                    and ("404" in msg or "not found" in msg)
                    and candidate_model != fallback_latest
                ):
                    reply = await self._post_chat_completion(
                        model=fallback_latest,
                        prompt=prompt,
                        extra_params=extra_cfg,
                    )
                    effective_model = fallback_latest
                else:
                    raise
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return {
                "ok": True,
                "model": effective_model,
                "sample_reply": reply,
                "latency_ms": elapsed_ms,
                "error": None,
            }
        except Exception as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return {
                "ok": False,
                "model": candidate_model,
                "sample_reply": "",
                "latency_ms": elapsed_ms,
                "error": str(exc),
            }

    def active_models(self) -> dict[str, str]:
        """Return the active model lineup configured for the Hive."""
        return {
            "queen_inspector": self.settings.genai_model_pro,
            "scout_external": self.settings.genai_model_flash,
            "sandbox_maturation": self.settings.genai_model_flash_lite,
            "audio_ptt_tts": self.settings.genai_model_tts,
            "sticker_image": self.settings.genai_model_image,
            "embedding": self.settings.local_embedding_model,
        }

    def embed_text(self, text: str) -> list[float]:
        """Compute a local 384-D semantic embedding without external network API calls."""
        return self.embedding_engine.embed_text(text)

    def embed_batch(self, texts: list[str]) -> list[list[float]]:
        """Compute local 384-D semantic embeddings for a batch of texts in <10ms."""
        return self.embedding_engine.embed_batch(texts)

    def synthesize_ptt_voice_metadata(self, text: str) -> dict[str, Any]:
        """Generate simulated audio PTT (voice note) metadata using gemini-3.8-flash-tts."""
        word_count = max(1, len(text.split()))
        duration_ms = min(14000, max(2200, word_count * 420))
        return {
            "model": self.settings.genai_model_tts,
            "mime_type": "audio/ogg; codecs=opus",
            "codec": "ogg/opus",
            "ptt": True,
            "duration_ms": duration_ms,
            "duration_s": round(duration_ms / 1000.0, 1),
            "transcript": text,
        }

    def synthesize_sticker_metadata(self, theme: str = "cotidiano-br") -> dict[str, str]:
        """Generate simulated WebP sticker metadata using gemini-3.1-flash-lite-image."""
        return {
            "model": self.settings.genai_model_image,
            "mime_type": "image/webp",
            "theme": theme,
        }
