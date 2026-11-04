"""Configuration settings and homeostasis/cost constants for the Agents Swarm Hive."""

import os
from pathlib import Path

from pydantic import AliasChoices, Field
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

    # Gemini Enterprise Agent Platform & Unified google-genai SDK (v2.34.0)
    ai_provider: str = "gemini_studio"  # "gemini_studio" | "vertex_ai" | "local_simulation"
    gcp_project_id: str = ""
    gcp_location: str = "us-central1"
    genai_use_enterprise: bool = True
    gemini_api_key: str = ""
    genai_model_pro: str = "gemini-3.1-pro-preview"
    genai_model_flash: str = "gemini-3.8-flash"
    genai_model_flash_lite: str = "gemini-3.5-flash-lite"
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
