"""Unified Google GenAI SDK (v2.34.0) gateway for Gemini Enterprise Agent Platform (Gemini 3.x)."""

from typing import Any

from google import genai
from google.genai import types
from pydantic import BaseModel

from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.idempotency import HoneycombIdempotencyGuard
from agents_swarm.models import GenAIQuotaExceededError


class StructuredProbePlan(BaseModel):
    """Structured output schema for adaptive Scout probing or Inspector semantic clustering."""

    utterance: str
    rationale: str
    target_dimension: str


class GenAIGateway:
    """Unified wrapper over google.genai.Client supporting ThinkingConfig, structured outputs, and offline fallback."""

    def __init__(
        self,
        settings: HiveSettings | None = None,
        *,
        idempotency_guard: HoneycombIdempotencyGuard | None = None,
    ) -> None:
        self.settings = settings or HiveSettings()
        self.idempotency_guard = idempotency_guard
        self._client: genai.Client | None = None
        self._live_model_fallbacks: dict[str, str] = {}

    @property
    def is_live_configured(self) -> bool:
        """Return True if either GCP Enterprise credentials or a Gemini API key are configured (unless forced to local simulation)."""
        if self.settings.ai_provider == "local_simulation":
            return False
        return bool(self.settings.gcp_project_id or self.settings.gemini_api_key)

    def _get_client(self) -> genai.Client:
        if self._client is None:
            if self.settings.gcp_project_id and self.settings.genai_use_enterprise:
                self._client = genai.Client(
                    vertexai=True,
                    project=self.settings.gcp_project_id,
                    location=self.settings.gcp_location,
                )
            elif self.settings.gemini_api_key:
                self._client = genai.Client(
                    api_key=self.settings.gemini_api_key,
                    vertexai=False,
                )
            else:
                raise RuntimeError("GenAIGateway live client requested without credentials.")
        return self._client

    def build_generation_config(
        self,
        *,
        use_thinking: bool = False,
        response_schema: type[BaseModel] | None = None,
        temperature: float = 0.4,
    ) -> types.GenerateContentConfig:
        """Build a typed google.genai GenerateContentConfig with optional ThinkingConfig and Pydantic schema."""
        kwargs: dict[str, Any] = {"temperature": temperature}
        if use_thinking and self.settings.genai_thinking_budget_tokens > 0:
            kwargs["thinking_config"] = types.ThinkingConfig(
                thinking_budget=self.settings.genai_thinking_budget_tokens
            )
        if response_schema is not None:
            kwargs["response_mime_type"] = "application/json"
            kwargs["response_schema"] = response_schema
        return types.GenerateContentConfig(**kwargs)

    @staticmethod
    def resolve_model(
        requested_model: str | None,
        fallback_alias: str = "gemini-flash-latest",
    ) -> str:
        """Resolve a model identifier, upgrading legacy 1.x/2.x pins or 'latest' to rolling -latest aliases."""
        raw = (requested_model or "").strip()
        if not raw or raw.lower() in {"latest", "auto", "default"}:
            return fallback_alias
        lower = raw.lower()
        if lower.startswith(("gemini-1.", "gemini-2.")):
            if "pro" in lower:
                return "gemini-pro-latest"
            if "lite" in lower:
                return "gemini-flash-lite-latest"
            return "gemini-flash-latest"
        return raw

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
    ) -> str:
        """Generate text with Gemini via google.genai or return deterministic offline fallback."""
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
        selected_model = self.resolve_model(
            model or self.settings.genai_model_flash,
            fallback_alias="gemini-flash-latest",
        )
        selected_model = self._live_model_fallbacks.get(selected_model, selected_model)
        fallback_latest = (
            "gemini-pro-latest"
            if "pro" in selected_model.lower()
            else "gemini-flash-lite-latest"
            if "lite" in selected_model.lower()
            else "gemini-flash-latest"
        )
        cfg = self.build_generation_config(use_thinking=use_thinking)
        try:
            client = self._get_client()
            resp = await client.aio.models.generate_content(
                model=selected_model,
                contents=prompt,
                config=cfg,
            )
            return (resp.text or fallback_text).strip()
        except Exception as exc:
            msg = str(exc).lower()
            if "429" in msg or "quota" in msg or "resource_exhausted" in msg:
                raise GenAIQuotaExceededError(str(exc)) from exc
            if ("404" in msg or "not found" in msg) and selected_model != fallback_latest:
                self._live_model_fallbacks[selected_model] = fallback_latest
                try:
                    client = self._get_client()
                    resp = await client.aio.models.generate_content(
                        model=fallback_latest,
                        contents=prompt,
                        config=cfg,
                    )
                    return (resp.text or fallback_text).strip()
                except Exception:
                    return fallback_text
            return fallback_text

    async def verify_connection(self, test_model: str | None = None) -> dict[str, Any]:
        """Verify live Gemini API connectivity and return model, reply, and latency."""
        import time

        candidate_model = self.resolve_model(
            test_model or self.settings.genai_model_flash,
            fallback_alias="gemini-flash-latest",
        )
        if not self.is_live_configured:
            return {
                "ok": False,
                "model": candidate_model,
                "sample_reply": "",
                "latency_ms": 0,
                "error": "No GEMINI_API_KEY or GCP_PROJECT_ID configured.",
            }
        fallback_latest = (
            "gemini-pro-latest"
            if "pro" in candidate_model.lower()
            else "gemini-flash-lite-latest"
            if "lite" in candidate_model.lower()
            else "gemini-flash-latest"
        )
        prompt = (
            "Responda em português em 1 frase curta como uma consumidora brasileira "
            "cumprimentando um canal de atendimento oficial no WhatsApp."
        )
        started = time.perf_counter()
        try:
            self._client = None
            client = self._get_client()
            try:
                resp = await client.aio.models.generate_content(
                    model=candidate_model,
                    contents=prompt,
                    config=types.GenerateContentConfig(temperature=0.4),
                )
                effective_model = candidate_model
            except Exception as inner_exc:
                msg = str(inner_exc).lower()
                if ("404" in msg or "not found" in msg) and candidate_model != fallback_latest:
                    resp = await client.aio.models.generate_content(
                        model=fallback_latest,
                        contents=prompt,
                        config=types.GenerateContentConfig(temperature=0.4),
                    )
                    effective_model = fallback_latest
                else:
                    raise
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return {
                "ok": True,
                "model": effective_model,
                "sample_reply": (resp.text or "").strip(),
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
        """Return the active Gemini model lineup configured for the Hive."""
        return {
            "queen_inspector": self.settings.genai_model_pro,
            "scout_external": self.settings.genai_model_flash,
        }

