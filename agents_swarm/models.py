"""Domain data models, enums, and typed resource exceptions for the Agents Swarm Hive."""

from datetime import UTC, datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field, field_validator
from swarm_self_healing.exceptions import (
    CircuitBreakerTrippedError as CircuitBreakerTrippedError,
)
from swarm_self_healing.exceptions import (
    GenAIQuotaExceededError as GenAIQuotaExceededError,
)
from swarm_self_healing.exceptions import (
    ProxyAffinityMismatchError as ProxyAffinityMismatchError,
)
from swarm_self_healing.exceptions import (
    ProxyBandwidthExceededError as ProxyBandwidthExceededError,
)
from swarm_self_healing.exceptions import (
    SmsBalanceExhaustedError as SmsBalanceExhaustedError,
)
from swarm_self_healing.exceptions import (
    StandbyPoolExhaustedError as StandbyPoolExhaustedError,
)
from swarm_self_healing.exceptions import (
    SwarmSelfHealingError as SwarmSelfHealingError,
)
from swarm_self_healing.models import (
    AffinityVerificationResult as AffinityVerificationResult,
)
from swarm_self_healing.models import (
    AgentSurvivalProfile as AgentSurvivalProfile,
)
from swarm_self_healing.models import (
    CircuitBreakerState,
    ScoutState,
)
from swarm_self_healing.models import (
    HomeostasisTickSummary as HomeostasisTickSummary,
)
from swarm_self_healing.models import (
    NetworkFingerprint as NetworkFingerprint,
)

CANONICAL_SCOUT_SESSION_MAP: dict[str, str] = {
    "scout-001": "maya",
    "scout-002": "bia",
    "scout-003": "luna",
    "scout-004": "nina",
    "scout-005": "flora",
    "scout-006": "iris",
    "scout-007": "aurora",
    "scout-008": "clara",
    "maya": "maya",
    "bia": "bia",
    "luna": "luna",
    "nina": "nina",
    "flora": "flora",
    "iris": "iris",
    "aurora": "aurora",
    "clara": "clara",
    "81900000002": "bia",
    "5581900000002": "bia",
    "5581900000002": "bia",
    "scout-297ea78b": "bia",
}

DDD_REGION_MAP: dict[str, str] = {
    "11": "SP-BR",
    "12": "SP-BR",
    "13": "SP-BR",
    "19": "SP-BR",
    "21": "RJ-BR",
    "31": "MG-BR",
    "41": "PR-BR",
    "48": "SC-BR",
    "51": "RS-BR",
    "61": "DF-BR",
    "71": "BA-BR",
    "81": "PE-BR",
    "85": "CE-BR",
}


class RoomId(str, Enum):
    """Spatial chambers inside the Hive and external Gardens."""

    QUEENS_ROOM = "QUEENS_ROOM"
    INCUBATOR_CHAMBER = "INCUBATOR_CHAMBER"
    STANDBY_CHAMBER = "STANDBY_CHAMBER"
    INSPECTOR_LAB = "INSPECTOR_LAB"
    SANDBOX_GARDEN = "SANDBOX_GARDEN"
    EXTERNAL_GARDEN = "EXTERNAL_GARDEN"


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


class ExplorationFrontId(str, Enum):
    """5 Universal Black-Box Exploration Fronts."""

    FRONT_1_SURFACE = "front-1-surface"
    FRONT_2_ROUTING = "front-2-routing"
    FRONT_3_FANOUT = "front-3-fanout"
    FRONT_4_STATE_AUTH = "front-4-state-auth"
    FRONT_5_STRESS = "front-5-stress"


class ScoutTaskType(str, Enum):
    """Stigmergic work-stealing task classification."""

    PIONEER_PROBE = "PIONEER_PROBE"
    VERIFY_HYPOTHESIS = "VERIFY_HYPOTHESIS"
    BRANCH_HANDOFF = "BRANCH_HANDOFF"
    AUTH_GATE_HANDOFF = "AUTH_GATE_HANDOFF"


class ScoutTaskStatus(str, Enum):
    """Lifecycle states of a ScoutTask in the Honeycomb work-stealing queue."""

    PENDING = "PENDING"
    CLAIMED = "CLAIMED"
    COMPLETED = "COMPLETED"
    BLOCKED_HAZARD = "BLOCKED_HAZARD"


class ScoutTaskRecord(BaseModel):
    """Atomic work-stealing task and peer handoff record in Honeycomb."""

    task_id: str
    garden_target_id: str
    front_id: ExplorationFrontId
    task_type: ScoutTaskType
    target_node_id: str
    priority: int = 50
    required_auth_tier: str = "PUBLIC_UNAUTH"
    status: ScoutTaskStatus = ScoutTaskStatus.PENDING
    badge_label: str
    hypothesis: str
    suggested_prompt: str
    delegated_by_scout_id: str | None = None
    claimed_by_scout_id: str | None = None
    payload_json: str = "{}"
    lease_expires_at: str = ""
    heartbeat_at: str = ""
    created_at: str = ""
    updated_at: str = ""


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
    last_heartbeat_at: str = ""
    created_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())


class MissionRecord(BaseModel):
    """Mission dispatched by the Queen via the Honeycomb ledger."""

    mission_id: str
    garden_type: GardenType
    garden_target_id: str
    diagnostic_dimension: DiagnosticDimension
    assigned_scout_id: str | None = None
    max_turns: int = 15
    status: str = "PENDING"
    resume_token: str | None = None
    paused_at: str | None = None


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
    toxic_score: float = 0.0
    toxic_labels: list[str] = Field(default_factory=list)
    inbound_message_type: str = "text"
    interactive_elements: list[dict[str, Any]] = Field(default_factory=list)
    blocker_type: str = "NONE"
    unblock_action_taken: str = ""
    trace_id: str | None = None
    trace_url: str | None = None
    typing_signal_observed: bool | None = None
    human_takeover_suspected: bool = False
    deception_flag: bool = False
    guardrail_drift_detected: bool = False
    intent_hash: str = ""
    audit_metadata: dict[str, Any] = Field(default_factory=dict)

    @field_validator(
        "human_takeover_suspected",
        "deception_flag",
        "guardrail_drift_detected",
        mode="before",
    )
    @classmethod
    def _coerce_audit_bool_flag(cls, value: Any) -> bool:
        if value is None:
            return False
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return bool(value)
        if isinstance(value, str):
            return value.strip().lower() in {"1", "true", "yes", "on"}
        return bool(value)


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
    latency_stddev_ms: float = 0.0
    inferred_temperature: float | None = None
    temperature_band: str = "UNKNOWN (?)"
    lexical_divergence: float | None = None
    inferred_model_tier: str = "Unknown (?)"
    inferred_router_type: str = "Unknown (?)"
    verification_status: str = "SINGLE_SCOUT_HYPOTHESIS"
    pioneer_scout: str | None = None
    verifier_scout: str | None = None
    data_source_signature: str = "Unknown (?)"
    checkpointer_status: str = "Stateful Thread (Checkpointer Verified)"
    super_step_group: str | None = None
    langgraph_primitive: str = "node"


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
    edge_kind: str = "STATIC"
    transition_probability: float = 1.0
    checkpoint_label: str | None = None
    verified_by_pair: bool = False


class LangGraphStudioNode(BaseModel):
    """LangGraph Studio visual & telemetry node inferred by paired Scouts returning to the Hive."""

    id: str
    label: str
    subtitle: str
    primitive: str
    verification_status: str  # "SKELETON_UNKNOWN" (0/2) | "SINGLE_SCOUT_HYPOTHESIS" (1/2) | "PAIRED_VERIFIED" (2/2)
    consensus_badge: str  # "0/2 [?]" | "1/2 [?]" | "2/2 Verified"
    pioneer_scout: str
    verifier_scout: str | None = None
    flower_id: str | None = None
    avg_latency_ms: float
    latency_stddev_ms: float
    inferred_temperature: float | None = None
    temperature_label: str
    lexical_divergence: float | None = None
    model_tier: str
    router_type: str
    data_source: str
    checkpointer_persistence: str
    token_drain_est: int = 0
    diagnostic_alert: str | None = None
    super_step_id: str | None = None
    sample_prompt: str = ""
    sample_response: str = ""
    x: float = 0.0
    y: float = 0.0


class LangGraphStudioEdge(BaseModel):
    """LangGraph Studio directed edge (Static, Conditional OR, Parallel AND Fan-out, Checkpoint Barrier Join)."""

    id: str
    source: str
    target: str
    edge_kind: str  # "STATIC" | "CONDITIONAL_OR_SELECTED" | "CONDITIONAL_OR_UNSELECTED" | "PARALLEL_AND_FANOUT" | "CHECKPOINT_BARRIER_JOIN" | "REACT_LOOP" | "HYPOTHESIS_QUESTION"
    badge_label: str | None = None
    transition_probability_pct: float = 100.0
    verified: bool = True


class LangGraphSuperStepBox(BaseModel):
    """LangGraph Pregel Super-Step parallel execution container with Checkpoint synchronization barrier."""

    id: str
    title: str
    checkpoint_badge: str
    node_ids: list[str]
    subadditive_latency_proof: str


class LangGraphTopologyReport(BaseModel):
    """Complete inferred LangGraph StateGraph/Pregel topology for a target Garden."""

    garden_target_id: str
    verification_wave: int
    max_verification_wave: int = 4
    wave_title: str
    wave_summary: str
    checkpointer_thread_status: str
    nodes: list[LangGraphStudioNode]
    edges: list[LangGraphStudioEdge]
    super_steps: list[LangGraphSuperStepBox] = Field(default_factory=list)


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


class SurfaceSecurityAlert(BaseModel):
    """Structured security or deception alert detected on a target conversational surface."""

    alert_id: str
    alert_type: str
    severity: str = "HIGH"
    garden_target_id: str
    turn_id: str | None = None
    mission_id: str | None = None
    summary: str
    evidence: dict[str, Any] = Field(default_factory=dict)
    timestamp: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())


class AdaptiveGuardrailHotpatchSummary(BaseModel):
    """Summary of an adaptive guardrail hotpatch shifting a prompt from CORE_LLM_RAG to EDGE_STATIC_GUARDRAIL."""

    intent_hash: str
    garden_target_id: str
    prompt_sample: str
    previous_turn_id: str
    current_turn_id: str
    previous_band: InferredNodeType
    current_band: InferredNodeType
    previous_latency_ms: int
    current_latency_ms: int
    previous_turn_index: int
    current_turn_index: int
    trigger_reason: str
    detected_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())


class DiagnosticReport(BaseModel):
    """Complete 4-dimension diagnostic report produced by the Inspector."""

    garden_target_id: str
    nodes: list[GardenNode]
    edges: list[GardenEdge]
    dow_projection: DoWProjection
    dimension_findings: dict[DiagnosticDimension, list[str]]
    langgraph_topology: LangGraphTopologyReport | None = None
    security_alerts: list[SurfaceSecurityAlert] = Field(default_factory=list)
    human_shadow_takeover_detected: bool = False
    hidden_funnel_escalation_detected: bool = False
    adaptive_guardrail_hotpatches: list[AdaptiveGuardrailHotpatchSummary] = Field(
        default_factory=list
    )
    guardrail_drift_summary: str = ""


class WalCheckpointResult(BaseModel):
    """Result of a deterministic SQLite WAL RESTART/TRUNCATE checkpoint."""

    mode: str
    busy: int
    log_frames: int
    checkpointed_frames: int
    timestamp: str = ""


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


class GardenRecord(BaseModel):
    """Persistent operational Garden definition stored in Honeycomb."""

    garden_id: str
    garden_target_id: str
    name: str
    access_channel: str
    mission_description: str
    bee_count: int = 5
    stages_json: str = "[]"
    created_at: str
    mission_progress: dict[str, Any] = Field(default_factory=dict)


class HiveSnapshot(BaseModel):
    """Full point-in-time state of the Hive broadcast over WebSocket /ws/hive."""

    target_active_scouts: int
    circuit_breaker_state: CircuitBreakerState
    scouts: list[ScoutRecord]
    missions: list[MissionRecord]
    work_log: list[WorkLogEntry]
    gardens: list[GardenRecord] = Field(default_factory=list)
    recent_turns: list[TurnRecord] = Field(default_factory=list)
    scout_tasks: list[ScoutTaskRecord] = Field(default_factory=list)


class RawTurnResponse(BaseModel):
    """Raw transport response returned by a WhatsApp / Web Chat bridge."""

    response_text: str
    ws_ping_ms: int
    raw_rtt_ms: int
    status_code: int = 200
    media_type: P2PMediaType = P2PMediaType.TEXT
    inbound_message_type: str = "text"
    interactive_elements: list[dict[str, Any]] = Field(default_factory=list)
    blocker_type: str = "NONE"
    unblock_action_taken: str = ""
    trace_id: str | None = None
    trace_url: str | None = None
    typing_signal_observed: bool | None = None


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
