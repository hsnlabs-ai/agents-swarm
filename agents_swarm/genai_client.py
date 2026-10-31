"""Unified Google GenAI SDK (v2.34.0) gateway for Gemini Enterprise Agent Platform (Gemini 3.x)."""

from typing import Any

from google import genai
from google.genai import types
from pydantic import BaseModel

from agents_swarm.config import HiveSettings
from agents_swarm.models import GenAIQuotaExceededError


class StructuredProbePlan(BaseModel):
    """Structured output schema for adaptive Scout probing or Inspector semantic clustering."""

    utterance: str
    rationale: str
    target_dimension: str


class GenAIGateway:
    """Unified wrapper over google.genai.Client supporting ThinkingConfig, structured outputs, and offline fallback."""

    def __init__(self, settings: HiveSettings | None = None) -> None:
        self.settings = settings or HiveSettings()
        self._client: genai.Client | None = None

    @property
    def is_live_configured(self) -> bool:
        """Return True if either GCP Enterprise credentials or a Gemini API key are configured."""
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
                self._client = genai.Client(api_key=self.settings.gemini_api_key)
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

    async def generate_text(
        self,
        prompt: str,
        *,
        model: str | None = None,
        use_thinking: bool = False,
        fallback_text: str = "",
    ) -> str:
        """Generate text with Gemini 3.x via google.genai or return deterministic offline fallback."""
        if not self.is_live_configured:
            return fallback_text
        selected_model = model or self.settings.genai_model_flash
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
            return fallback_text

    def active_models(self) -> dict[str, str]:
        """Return the active Gemini 3.x model lineup configured for the Hive."""
        return {
            "queen_inspector": self.settings.genai_model_pro,
            "scout_external": self.settings.genai_model_flash,
            "sandbox_maturation": self.settings.genai_model_flash_lite,
            "audio_ptt_tts": self.settings.genai_model_tts,
            "sticker_image": self.settings.genai_model_image,
            "embedding": self.settings.genai_model_embedding,
        }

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
