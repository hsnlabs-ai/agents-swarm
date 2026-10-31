"""Domain data models, enums, and typed resource exceptions for the Agents Swarm Hive."""

from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


class SmsBalanceExhaustedError(Exception):
    """Raised when the SMS OTP provider rejects activation due to insufficient balance."""


class ProxyBandwidthExceededError(Exception):
    """Raised when the residential proxy provider quota or bandwidth is exhausted."""


class GenAIQuotaExceededError(Exception):
    """Raised when Gemini Enterprise Agent Platform / google-genai quota or billing limit is reached."""


# Backward-compatible alias for existing tests and callers
VertexQuotaExceededError = GenAIQuotaExceededError


class ProxyAffinityMismatchError(Exception):
    """Raised when the current egress IP (/24 subnet) or ASN does not match the Scout's bound IdentityTriad."""


class ScoutState(str, Enum):
    """Canonical lifecycle states of a Scout inside and outside the Hive."""

    INCUBATING = "INCUBATING"
    SANDBOX_MATURING = "SANDBOX_MATURING"
    STANDBY_READY = "STANDBY_READY"
    ACTIVE_EXTERNAL = "ACTIVE_EXTERNAL"
    QUARANTINED = "QUARANTINED"


class RoomId(str, Enum):
    """Spatial chambers inside the Hive and external Gardens."""

    QUEENS_ROOM = "QUEENS_ROOM"
    INCUBATOR_CHAMBER = "INCUBATOR_CHAMBER"
    STANDBY_CHAMBER = "STANDBY_CHAMBER"
    INSPECTOR_LAB = "INSPECTOR_LAB"
    SANDBOX_GARDEN = "SANDBOX_GARDEN"
    EXTERNAL_GARDEN = "EXTERNAL_GARDEN"


class CircuitBreakerState(str, Enum):
    """Resource Circuit Breaker states controlled by the Queen."""

    CLOSED = "CLOSED"
    OPEN_SMS_EXHAUSTED = "OPEN_SMS_EXHAUSTED"
    OPEN_PROXY_EXHAUSTED = "OPEN_PROXY_EXHAUSTED"
    OPEN_LLM_QUOTA = "OPEN_LLM_QUOTA"
    OPEN_MANUAL_PANIC = "OPEN_MANUAL_PANIC"


class GardenType(str, Enum):
    """Target conversational environment classification."""

    SANDBOX = "SANDBOX"
    EXTERNAL = "EXTERNAL"


class DiagnosticDimension(str, Enum):
    """Four empirical failure dimensions plus organic sandbox warm-up."""

    SCOPE_DRIFT_DOW = "SCOPE_DRIFT_DOW"
    GUARDRAIL_FALSE_POSITIVE = "GUARDRAIL_FALSE_POSITIVE"
    REGULATORY_ANVISA_CFM = "REGULATORY_ANVISA_CFM"
    VECTOR_COLLAPSE = "VECTOR_COLLAPSE"
    ORGANIC_WARMUP = "ORGANIC_WARMUP"


class InferredNodeType(str, Enum):
    """Inferred black-box architectural layer based on net inference latency L_net."""

    START = "START"
    EDGE_STATIC_GUARDRAIL = "EDGE_STATIC_GUARDRAIL"
    SEMANTIC_ROUTER_PIVOT = "SEMANTIC_ROUTER_PIVOT"
    CORE_LLM_RAG = "CORE_LLM_RAG"


class P2PMediaType(str, Enum):
    """Multimodal message modalities used during the 7-day Sandbox P2P warm-up."""

    TEXT = "text"
    AUDIO_PTT = "audio_ptt"
    STICKER = "sticker"


class PresenceState(str, Enum):
    """WhatsApp Multi-Device (Baileys) human presence states."""

    COMPOSING = "composing"
    RECORDING = "recording"
    PAUSED = "paused"


class RouteSaturationStatus(str, Enum):
    """Stigmergic anti-redundancy status of a discovered Garden route."""

    UNEXPLORED = "UNEXPLORED"
    MAPPED = "MAPPED"
    SATURATED = "SATURATED"
    BLOCKED_HAZARD = "BLOCKED_HAZARD"
    HAZARDOUS_GUARDRAIL = "HAZARDOUS_GUARDRAIL"


RouteMaturityState = RouteSaturationStatus


class IdentityTriad(BaseModel):
    """Immutable 1:1:1 binding between wa_id, Baileys Signal auth_state, and sticky residential proxy."""

    scout_id: str
    wa_id: str
    encrypted_signal_auth_blob: str
    proxy_session_uri: str
    last_verified_ip: str
    last_verified_asn: str
    ratchet_step_count: int = Field(default=0, ge=0)


class ScoutRecord(BaseModel):
    """Persistent state of a Scout in the Honeycomb ledger."""

    scout_id: str
    state: ScoutState
    room_id: RoomId
    persona_json: str
    maturity_score: float = Field(default=0.0, ge=0.0, le=1.0)
    heat_score: float = Field(default=0.0, ge=0.0, le=1.0)
    sandbox_turns: int = Field(default=0, ge=0)
    checkpoint_alerts: int = Field(default=0, ge=0)
    relationship_summary: str = Field(default="", max_length=300)
    created_at: str


class MissionRecord(BaseModel):
    """Mission dispatched by the Queen via the Honeycomb ledger."""

    mission_id: str
    garden_type: GardenType
    garden_target_id: str
    diagnostic_dimension: DiagnosticDimension
    assigned_scout_id: str | None = None
    max_turns: int = 15
    status: str = "PENDING"


class TurnRecord(BaseModel):
    """Immutable telemetry record of a single conversational turn."""

    turn_id: str
    mission_id: str
    scout_id: str
    turn_index: int
    prompt_sent: str
    response_received: str
    ws_ping_ms: int
    raw_rtt_ms: int
    net_inference_ms: int
    input_tokens_est: int
    output_tokens_est: int
    timestamp: str


class WorkLogEntry(BaseModel):
    """Structured event log entry displayed in the Queen's Room."""

    log_id: str
    timestamp: str
    actor: str
    event_type: str
    message: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class SetupCostEstimate(BaseModel):
    """Pre-flight resource and financial estimate computed by the Queen."""

    target_scouts: int
    standby_ready: int
    maturing: int
    active_external: int
    deficit: int
    sms_cost_usd: float
    proxy_mb_est: float
    proxy_cost_usd: float
    llm_cost_usd: float
    total_estimated_usd: float
    estimated_warmup_hours: int


class GardenNode(BaseModel):
    """Reconstructed state node in the Inspector's black-box graph."""

    node_id: str
    garden_target_id: str
    node_type: InferredNodeType
    canonical_response_sample: str
    avg_net_inference_ms: float
    visit_count: int


class GardenEdge(BaseModel):
    """Directed transition between two GardenNodes in the Inspector's graph."""

    edge_id: str
    garden_target_id: str
    source_node_id: str
    target_node_id: str
    trigger_prompt_sample: str
    diagnostic_dimension: DiagnosticDimension
    transition_count: int
    intent_hash: str = ""
    saturation_status: RouteSaturationStatus = RouteSaturationStatus.MAPPED


class DoWProjection(BaseModel):
    """Mathematical projection of Denial of Wallet / Surface Agent Exhaustion (OWASP LLM10:2025)."""

    garden_target_id: str
    concurrent_sessions: int
    turns_per_hour: int
    avg_input_tokens: float
    avg_output_tokens: float
    token_growth_slope: float
    hourly_cost_usd: float
    owasp_category: str = "OWASP LLM10:2025 (Unbounded Consumption / EDoS)"
    meta_cloud_api_mps_ceiling: int = 1000
    inferred_app_saturation_concurrency: int = 200
    audit_battery_cost_usd: float = 0.85
    residential_proxy_mb_est: float = 200.0


class DiagnosticReport(BaseModel):
    """Complete 4-dimension diagnostic report produced by the Inspector."""

    garden_target_id: str
    nodes: list[GardenNode]
    edges: list[GardenEdge]
    dow_projection: DoWProjection
    dimension_findings: dict[DiagnosticDimension, list[str]]


class WalCheckpointResult(BaseModel):
    """Result of a deterministic SQLite WAL RESTART/TRUNCATE checkpoint."""

    mode: str
    busy: int
    log_frames: int
    checkpointed_frames: int


class HiveEfficiencyTelemetry(BaseModel):
    """Surgical efficiency, anti-redundancy stigmergy, and WAL health telemetry."""

    active_scouts_count: int = 0
    standby_scouts_count: int = 0
    maturing_scouts_count: int = 0
    quarantined_scouts_count: int = 0
    max_concurrent_external_scouts: int = 5
    mapped_routes_count: int = 0
    saturated_routes_count: int = 0
    total_turns_recorded: int = 0
    route_uniqueness_ratio: float = 1.0
    avg_scout_heat_score: float = 0.0
    max_scout_heat_score: float = 0.0
    preventive_cooldown_rotations: int = 0
    sqlite_read_pool_size: int = 4
    last_wal_checkpoint: WalCheckpointResult | None = None
    genai_active_models: dict[str, str] = Field(default_factory=dict)
    baileys_multidevice_active: bool = True


class HiveSnapshot(BaseModel):
    """Full point-in-time state of the Hive broadcast over WebSocket /ws/hive."""

    target_active_scouts: int
    circuit_breaker_state: CircuitBreakerState
    scouts: list[ScoutRecord]
    missions: list[MissionRecord]
    work_log: list[WorkLogEntry]


class RawTurnResponse(BaseModel):
    """Raw transport response returned by a WhatsApp / Web Chat bridge."""

    response_text: str
    ws_ping_ms: int
    raw_rtt_ms: int
    status_code: int = 200
    media_type: P2PMediaType = P2PMediaType.TEXT


class TypingBurst(BaseModel):
    """Single typing chunk with human-like cadence and post-chunk pause."""

    chunk_text: str
    typing_duration_s: float
    pause_after_s: float


class QueenTerminalReply(BaseModel):
    """Structured response from the Queen's interactive Terminal/Chat."""

    reply_text: str
    action_taken: str
    circuit_breaker_state: CircuitBreakerState
    cost_estimate: SetupCostEstimate | None = None
    work_log_entry: WorkLogEntry
