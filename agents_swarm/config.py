"""Configuration settings and homeostasis/cost constants for the Agents Swarm Hive."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class HiveSettings(BaseSettings):
    """Centralized configuration for the Hive, Queen, Incubator, Scouts, and Inspector."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Core Security & Persistence
    hive_master_key: str = "dev-default-32-byte-secret-passphrase-for-hive"
    honeycomb_db_path: str = "./data/honeycomb.sqlite3"
    sqlite_read_pool_size: int = 4
    sqlite_wal_autocheckpoint_pages: int = 1000
    wal_checkpoint_interval_ticks: int = 5

    # Gemini Enterprise Agent Platform & Unified google-genai SDK (v2.34.0)
    gcp_project_id: str = ""
    gcp_location: str = "us-central1"
    genai_use_enterprise: bool = True
    gemini_api_key: str = ""
    genai_model_pro: str = "gemini-3.1-pro-preview"
    genai_model_flash: str = "gemini-3.8-flash"
    genai_model_flash_lite: str = "gemini-3.5-flash-lite"
    genai_model_tts: str = "gemini-3.8-flash-tts"
    genai_model_image: str = "gemini-3.1-flash-lite-image"
    genai_model_embedding: str = "gemini-embedding-001"
    genai_thinking_budget_tokens: int = 1024

    # Backward-compatible aliases mapped to Gemini 3.x lineup
    vertex_model_pro: str = "gemini-3.1-pro-preview"
    vertex_model_flash: str = "gemini-3.8-flash"
    vertex_model_flash_lite: str = "gemini-3.5-flash-lite"

    # External Provider Endpoints (Baileys Multi-Device & Sticky Residential Proxy)
    sms_provider_api_url: str = "https://sms-provider.example.com/api/v1"
    sms_provider_api_key: str = ""
    proxy_sticky_template_uri: str = (
        "http://user:pass@br-residential.proxy.example.com:10000"
    )
    operator_webhook_url: str = ""
    whatsapp_bridge_url: str = "http://localhost:3001"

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

    # Unit Cost Constants for Pre-Flight Setup Estimator & OWASP LLM10:2025 DoW Projection
    sms_cost_usd: float = 0.35
    proxy_cost_per_gb_usd: float = 3.50
    estimated_mb_per_scout: float = 25.0
    estimated_mb_per_audit_battery: float = 200.0
    genai_pro_in_cost_per_1k_usd: float = 0.00125
    genai_pro_out_cost_per_1k_usd: float = 0.00500
    vertex_pro_in_cost_per_1k_usd: float = 0.00125
    vertex_pro_out_cost_per_1k_usd: float = 0.00500
    dow_turns_per_hour: int = 60
    meta_cloud_api_mps_ceiling: int = 1000
    inferred_app_saturation_concurrency: int = 200
