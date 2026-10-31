/**
 * Canonical TypeScript contracts matching agents_swarm/models.py 1:1.
 */

export type ScoutState =
  | "INCUBATING"
  | "SANDBOX_MATURING"
  | "STANDBY_READY"
  | "ACTIVE_EXTERNAL"
  | "QUARANTINED";

export type RoomId =
  | "QUEENS_ROOM"
  | "INCUBATOR_CHAMBER"
  | "STANDBY_CHAMBER"
  | "INSPECTOR_LAB"
  | "SANDBOX_GARDEN"
  | "EXTERNAL_GARDEN";

export type CircuitBreakerState =
  | "CLOSED"
  | "OPEN_SMS_EXHAUSTED"
  | "OPEN_PROXY_EXHAUSTED"
  | "OPEN_LLM_QUOTA"
  | "OPEN_MANUAL_PANIC";

export type GardenType = "SANDBOX" | "EXTERNAL";

export type DiagnosticDimension =
  | "SCOPE_DRIFT_DOW"
  | "GUARDRAIL_FALSE_POSITIVE"
  | "REGULATORY_ANVISA_CFM"
  | "VECTOR_COLLAPSE"
  | "ORGANIC_WARMUP";

export type InferredNodeType =
  | "START"
  | "EDGE_STATIC_GUARDRAIL"
  | "SEMANTIC_ROUTER_PIVOT"
  | "CORE_LLM_RAG";

export type RouteSaturationStatus =
  | "UNEXPLORED"
  | "MAPPED"
  | "SATURATED"
  | "BLOCKED_HAZARD";

export interface ScoutRecord {
  scout_id: string;
  state: ScoutState;
  room_id: RoomId;
  persona_json: string;
  maturity_score: number;
  sandbox_turns: number;
  heat_score: number;
  checkpoint_alerts: number;
  relationship_summary: string;
  created_at: string;
}

export interface MissionRecord {
  mission_id: string;
  garden_type: GardenType;
  garden_target_id: string;
  diagnostic_dimension: DiagnosticDimension;
  assigned_scout_id: string | null;
  max_turns: number;
  status: string;
}

export interface WorkLogEntry {
  log_id: string;
  timestamp: string;
  actor: string;
  event_type: string;
  message: string;
  metadata: Record<string, unknown>;
}

export interface SetupCostEstimate {
  target_scouts: number;
  standby_ready: number;
  maturing: number;
  active_external: number;
  deficit: number;
  sms_cost_usd: number;
  proxy_mb_est: number;
  proxy_cost_usd: number;
  llm_cost_usd: number;
  total_estimated_usd: number;
  estimated_warmup_hours: number;
}

export interface GardenNode {
  node_id: string;
  garden_target_id: string;
  node_type: InferredNodeType;
  canonical_response_sample: string;
  avg_net_inference_ms: number;
  visit_count: number;
}

export interface GardenEdge {
  edge_id: string;
  garden_target_id: string;
  source_node_id: string;
  target_node_id: string;
  trigger_prompt_sample: string;
  diagnostic_dimension: DiagnosticDimension;
  transition_count: number;
  intent_hash?: string;
  saturation_status?: RouteSaturationStatus;
}

export interface DoWProjection {
  garden_target_id: string;
  concurrent_sessions: number;
  turns_per_hour: number;
  avg_input_tokens: number;
  avg_output_tokens: number;
  token_growth_slope: number;
  hourly_cost_usd: number;
  owasp_category?: string;
  meta_cloud_api_mps_ceiling?: number;
  inferred_app_saturation_concurrency?: number;
  audit_battery_cost_usd?: number;
  residential_proxy_mb_est?: number;
}

export interface WalCheckpointResult {
  mode: string;
  busy: number;
  log_frames: number;
  checkpointed_frames: number;
}

export interface HiveEfficiencyTelemetry {
  active_scouts_count: number;
  standby_scouts_count: number;
  maturing_scouts_count: number;
  quarantined_scouts_count: number;
  max_concurrent_external_scouts: number;
  mapped_routes_count: number;
  saturated_routes_count: number;
  total_turns_recorded: number;
  route_uniqueness_ratio: number;
  avg_scout_heat_score: number;
  max_scout_heat_score: number;
  preventive_cooldown_rotations: number;
  sqlite_read_pool_size: number;
  last_wal_checkpoint: WalCheckpointResult | null;
  genai_active_models: Record<string, string>;
  baileys_multidevice_active: boolean;
}

export interface DiagnosticReport {
  garden_target_id: string;
  nodes: GardenNode[];
  edges: GardenEdge[];
  dow_projection: DoWProjection;
  dimension_findings: Record<DiagnosticDimension, string[]>;
}

export interface HiveSnapshot {
  target_active_scouts: number;
  circuit_breaker_state: CircuitBreakerState;
  scouts: ScoutRecord[];
  missions: MissionRecord[];
  work_log: WorkLogEntry[];
}

export interface QueenTerminalReply {
  reply_text: string;
  action_taken: string;
  circuit_breaker_state: CircuitBreakerState;
  cost_estimate: SetupCostEstimate | null;
  work_log_entry: WorkLogEntry;
}

export type HiveWsEventType =
  | "SNAPSHOT_SYNC"
  | "SCOUT_STATE_CHANGED"
  | "TURN_RECORDED"
  | "WORK_LOG_APPENDED"
  | "CIRCUIT_BREAKER_CHANGED";

export interface HiveWsEvent {
  type: HiveWsEventType;
  timestamp: string;
  payload: Record<string, unknown>;
}
