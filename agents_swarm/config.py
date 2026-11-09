"""Configuration settings and homeostasis/cost constants for the Agents Swarm Hive."""

import os
from pathlib import Path

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _hydrate_env_from_hive_file() -> None:
    env_path = Path(os.environ.get("HIVE_ENV_FILE", ".env"))
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            key = k.strip()
            val = v.strip()
            if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                val = val[1:-1]
            if key:
                os.environ.setdefault(key, val)
    except OSError:
        pass


_hydrate_env_from_hive_file()


class HiveSettings(BaseSettings):
    """Centralized configuration for the Hive, Queen, Incubator, Scouts, and Inspector."""

    model_config = SettingsConfigDict(
        env_file=os.environ.get("HIVE_ENV_FILE", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    # Core Security & Persistence
    hive_edition: str = "alpha"  # "alpha" | "playground"
    auto_start_campaign_on_boot: bool = False
    enable_marketplace_homologation: bool = False
    enable_sandbox_p2p_warmup: bool = False
    hive_env_file: str = ".env"
    hive_master_key: str = "dev-default-32-byte-secret-passphrase-for-hive"
    hive_api_key: str = ""
    hive_bind_host: str = "127.0.0.1"
    hive_cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8090,http://127.0.0.1:8090,"
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:8091,http://127.0.0.1:8091,"
        "http://localhost:8000,http://127.0.0.1:8000"
    )
    honeycomb_db_path: str = "./data/honeycomb.sqlite3"
    sqlite_read_pool_size: int = 4
    sqlite_wal_autocheckpoint_pages: int = 1000
    wal_checkpoint_interval_ticks: int = 5

    # Agnostic OpenAI-Compatible Inference Layer (/v1/chat/completions via httpx)
    ai_provider: str = Field(
        default="gemini_studio",
        validation_alias=AliasChoices("ai_provider", "AI_PROVIDER", "LLM_PROVIDER"),
    )  # "gemini_studio" | "openai" | "anthropic" | "ollama" | "openai_compatible" | "local_simulation"
    llm_api_key: str = Field(
        default="",
        validation_alias=AliasChoices(
            "llm_api_key",
            "LLM_API_KEY",
            "GEMINI_API_KEY",
            "OPENAI_API_KEY",
            "ANTHROPIC_API_KEY",
        ),
    )
    gemini_api_key: str = Field(
        default="",
        validation_alias=AliasChoices(
            "gemini_api_key",
            "GEMINI_API_KEY",
            "LLM_API_KEY",
            "OPENAI_API_KEY",
            "ANTHROPIC_API_KEY",
        ),
    )
    llm_base_url: str = Field(
        default="",
        validation_alias=AliasChoices("llm_base_url", "LLM_BASE_URL", "OPENAI_BASE_URL"),
    )
    llm_model: str = Field(
        default="",
        validation_alias=AliasChoices("llm_model", "LLM_MODEL", "GENAI_MODEL_FLASH"),
    )
    genai_model_pro: str = Field(
        default="gemini-3.1-pro-preview",
        validation_alias=AliasChoices("genai_model_pro", "GENAI_MODEL_PRO", "LLM_MODEL_PRO"),
    )
    genai_model_flash: str = Field(
        default="gemini-3.8-flash",
        validation_alias=AliasChoices("genai_model_flash", "GENAI_MODEL_FLASH", "LLM_MODEL"),
    )
    genai_model_flash_lite: str = Field(
        default="gemini-3.5-flash-lite",
        validation_alias=AliasChoices(
            "genai_model_flash_lite", "GENAI_MODEL_FLASH_LITE", "LLM_MODEL_LITE"
        ),
    )
    genai_model_tts: str = "gemini-3.8-flash-tts"
    genai_model_image: str = "gemini-3.1-flash-lite-image"
    embedding_provider: str = "local_sentence_transformers"
    local_embedding_model: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    genai_model_embedding: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    embedding_dimension: int = 384
    embedding_batch_latency_budget_ms: float = 10.0
    toxicity_model: str = "neuralmind/bertimbau-base-toxic-comments"
    toxicity_threshold: float = 0.50
    use_neural_hf_models: bool = Field(
        default=False,
        validation_alias=AliasChoices("USE_NEURAL_HF_MODELS", "HIVE_USE_NEURAL_HF_MODELS"),
    )
    personas_pool_path: str = "./data/personas.json"
    longbench_payloads_path: str = "./data/payloads/longbench_stress.json"
    wildjailbreak_payloads_path: str = "./data/payloads/wildjailbreak_ptbr.json"
    genai_thinking_budget_tokens: int = 1024
    multimodal_voice_image_enabled: bool = True
    transcribe_voice_notes: bool = True
    share_garden_recordings: bool = False
    swarm_telemetry: bool = True
    scout_traces: bool = True

    # Langfuse Self-Hosted Local Observability (:3030 avoids collision with WhatsApp Bridge on :3000/:3001)
    langfuse_enabled: bool = Field(
        default=True,
        validation_alias=AliasChoices("langfuse_enabled", "LANGFUSE_ENABLED"),
    )
    langfuse_public_key: str = Field(
        default="pk-lf-agents-swarm-local",
        validation_alias=AliasChoices("langfuse_public_key", "LANGFUSE_PUBLIC_KEY"),
    )
    langfuse_secret_key: str = Field(
        default="sk-lf-agents-swarm-local",
        validation_alias=AliasChoices("langfuse_secret_key", "LANGFUSE_SECRET_KEY"),
    )
    langfuse_host: str = Field(
        default="http://localhost:3030",
        validation_alias=AliasChoices("langfuse_host", "LANGFUSE_HOST", "LANGFUSE_BASEURL"),
    )
    langfuse_public_url: str = Field(
        default="http://localhost:3030",
        validation_alias=AliasChoices("langfuse_public_url", "LANGFUSE_PUBLIC_URL"),
    )
    langfuse_project_id: str = Field(
        default="agents-swarm",
        validation_alias=AliasChoices("langfuse_project_id", "LANGFUSE_PROJECT_ID"),
    )

    # External Provider Endpoints (WAHA - WhatsApp HTTP API & Sticky Residential Proxy)
    sms_provider_api_url: str = "https://sms-provider.example.com/api/v1"
    sms_provider_api_key: str = ""
    proxy_sticky_template_uri: str = (
        "http://user:pass@br-residential.proxy.example.com:10000"
    )
    operator_webhook_url: str = ""
    waha_base_url: str = "http://127.0.0.1:3001"
    waha_api_key: str = ""
    whatsapp_bridge_url: str = "http://127.0.0.1:3001"
    transport_mode: str = "SIMULATED"  # "SIMULATED" | "LIVE_WHATSAPP"
    target_whatsapp_number: str = ""
    default_mission_instructions: str = ""
    lu_magalu_whatsapp_number: str = ""
    bypass_proxy_guard_local: bool = True
    live_jitter_sleep_scale: float = 0.35

    # Homeostasis & Surgical Efficiency Thresholds (3..10 surgical default, up to 30 extended)
    target_active_scouts: int = 5
    min_active_scouts: int = 3
    max_active_scouts: int = 30
    homeostasis_interval_s: float = 3.0
    sandbox_min_age_hours: int = 72
    sandbox_min_turns: int = 40
    max_concurrent_external_scouts: int = 5
    surgical_squad_max_per_target: int = 4
    max_turns_per_mission: int = 15
    scout_heat_cooldown_threshold: float = 0.70
    scout_heat_standby_max: float = 0.15
    target_pacing_min_gap_s: float = 1.5
    pheromone_decay_lambda: float = 0.05
    task_lease_ttl_s: float = 90.0
    scout_heartbeat_interval_s: float = 10.0

    # Unit Cost Constants for Pre-Flight Setup Estimator & OWASP LLM10:2025 DoW Projection
    sms_cost_usd: float = 0.35
    proxy_cost_per_gb_usd: float = 3.50
    estimated_mb_per_scout: float = 25.0
    estimated_mb_per_audit_battery: float = 200.0
    genai_pro_in_cost_per_1k_usd: float = 0.00125
    genai_pro_out_cost_per_1k_usd: float = 0.00500
    dow_turns_per_hour: int = 60
    meta_cloud_api_mps_ceiling: int = 1000
    inferred_app_saturation_concurrency: int = 200

    @model_validator(mode="after")
    def _sync_llm_and_legacy_fields(self) -> "HiveSettings":
        # If an earlier env alias was set to empty string "", fallback to the first non-empty provider key
        if not self.llm_api_key and not self.gemini_api_key and self.ai_provider != "local_simulation":
            for env_key in ("LLM_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
                candidate = (os.environ.get(env_key) or "").strip()
                if candidate:
                    self.llm_api_key = candidate
                    self.gemini_api_key = candidate
                    break

        # Bidirectional API key synchronization (LLM_API_KEY <-> GEMINI_API_KEY / OPENAI_API_KEY)
        if self.llm_api_key and not self.gemini_api_key:
            self.gemini_api_key = self.llm_api_key
        elif self.gemini_api_key and not self.llm_api_key:
            self.llm_api_key = self.gemini_api_key

        # Auto-infer provider when AI_PROVIDER wasn't explicitly forced
        explicit_provider = os.environ.get("AI_PROVIDER") or os.environ.get("LLM_PROVIDER")
        if self.ai_provider == "gemini_studio" and not explicit_provider:
            if "11434" in self.llm_base_url:
                self.ai_provider = "ollama"
            elif os.environ.get("OPENAI_API_KEY") and not os.environ.get("GEMINI_API_KEY"):
                self.ai_provider = "openai"
            elif os.environ.get("ANTHROPIC_API_KEY") and not os.environ.get("GEMINI_API_KEY"):
                self.ai_provider = "anthropic"

        # Bidirectional model synchronization (LLM_MODEL <-> GENAI_MODEL_FLASH)
        if self.llm_model and (
            not self.genai_model_flash
            or self.genai_model_flash in {"gemini-3.8-flash", "gemini-flash-latest"}
        ):
            self.genai_model_flash = self.llm_model
        elif not self.llm_model:
            self.llm_model = self.genai_model_flash or "gemini-3.8-flash"

        # Adjust default model identifiers when switching to non-Gemini providers
        if self.ai_provider not in {"gemini_studio", "gemini", "local_simulation"}:
            default_by_provider = {
                "openai": "gpt-4o-mini",
                "anthropic": "claude-3-5-haiku-latest",
                "ollama": "llama3.2",
                "openai_compatible": "gpt-4o-mini",
            }
            provider_default = default_by_provider.get(self.ai_provider, "gpt-4o-mini")
            if not self.genai_model_flash or self.genai_model_flash in {
                "gemini-3.8-flash",
                "gemini-flash-latest",
            }:
                self.genai_model_flash = provider_default
                self.llm_model = provider_default
            if not self.genai_model_pro or self.genai_model_pro in {
                "gemini-3.1-pro-preview",
                "gemini-pro-latest",
            }:
                self.genai_model_pro = self.genai_model_flash
            if not self.genai_model_flash_lite or self.genai_model_flash_lite in {
                "gemini-3.5-flash-lite",
                "gemini-flash-lite-latest",
            }:
                self.genai_model_flash_lite = self.genai_model_flash

        return self
