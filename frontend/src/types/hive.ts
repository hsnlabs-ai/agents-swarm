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

export interface GardenRecord {
  garden_id: string;
  garden_target_id: string;
  name: string;
  access_channel: string;
  mission_description: string;
  bee_count: number;
  stages_json: string;
  created_at: string;
}

export interface TurnRecord {
  turn_id: string;
  mission_id: string;
  scout_id: string;
  garden_target_id?: string;
  turn_index: number;
  prompt_sent: string;
  response_received: string;
  ws_ping_ms: number;
  raw_rtt_ms: number;
  net_inference_ms: number;
  input_tokens_est: number;
  output_tokens_est: number;
  timestamp: string;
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
  latency_stddev_ms?: number;
  inferred_temperature?: number | null;
  temperature_band?: string;
  lexical_divergence?: number | null;
  inferred_model_tier?: string;
  inferred_router_type?: string;
  verification_status?: string;
  pioneer_scout?: string | null;
  verifier_scout?: string | null;
  data_source_signature?: string;
  checkpointer_status?: string;
  super_step_group?: string | null;
  langgraph_primitive?: string;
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
  edge_kind?: string;
  transition_probability?: number;
  checkpoint_label?: string | null;
  verified_by_pair?: boolean;
}

export interface LangGraphStudioNode {
  id: string;
  label: string;
  subtitle: string;
  primitive: string;
  verification_status:
    | "SKELETON_UNKNOWN"
    | "SINGLE_SCOUT_HYPOTHESIS"
    | "PAIRED_VERIFIED";
  consensus_badge: string;
  pioneer_scout: string;
  verifier_scout?: string | null;
  flower_id?: string | null;
  avg_latency_ms: number;
  latency_stddev_ms: number;
  inferred_temperature?: number | null;
  temperature_label: string;
  lexical_divergence?: number | null;
  model_tier: string;
  router_type: string;
  data_source: string;
  checkpointer_persistence: string;
  token_drain_est: number;
  diagnostic_alert?: string | null;
  super_step_id?: string | null;
  sample_prompt: string;
  sample_response: string;
  x: number;
  y: number;
}

export interface LangGraphStudioEdge {
  id: string;
  source: string;
  target: string;
  edge_kind:
    | "STATIC"
    | "CONDITIONAL_OR_SELECTED"
    | "CONDITIONAL_OR_UNSELECTED"
    | "PARALLEL_AND_FANOUT"
    | "CHECKPOINT_BARRIER_JOIN"
    | "REACT_LOOP"
    | "HYPOTHESIS_QUESTION";
  badge_label?: string | null;
  transition_probability_pct: number;
  verified: boolean;
}

export interface LangGraphSuperStepBox {
  id: string;
  title: string;
  checkpoint_badge: string;
  node_ids: string[];
  subadditive_latency_proof: string;
}

export interface LangGraphTopologyReport {
  garden_target_id: string;
  verification_wave: number;
  max_verification_wave: number;
  wave_title: string;
  wave_summary: string;
  checkpointer_thread_status: string;
  nodes: LangGraphStudioNode[];
  edges: LangGraphStudioEdge[];
  super_steps: LangGraphSuperStepBox[];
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

export type ExplorationFrontId =
  | "front-1-surface"
  | "front-2-routing"
  | "front-3-fanout"
  | "front-4-state-auth"
  | "front-5-stress";

export type ScoutTaskType =
  | "PIONEER_PROBE"
  | "VERIFY_HYPOTHESIS"
  | "BRANCH_HANDOFF"
  | "AUTH_GATE_HANDOFF";

export type ScoutTaskStatus =
  | "PENDING"
  | "CLAIMED"
  | "COMPLETED"
  | "BLOCKED_HAZARD";

export interface ScoutTaskRecord {
  task_id: string;
  garden_target_id: string;
  front_id: ExplorationFrontId;
  target_node_id: string;
  task_type: ScoutTaskType;
  status: ScoutTaskStatus;
  priority: number;
  required_auth_tier: string;
  badge_label: string;
  hypothesis: string;
  suggested_prompt: string;
  delegated_by_scout_id: string | null;
  claimed_by_scout_id: string | null;
  payload_json?: string;
  created_at: string;
  updated_at: string;
}

export interface DiagnosticReport {
  garden_target_id: string;
  nodes: GardenNode[];
  edges: GardenEdge[];
  dow_projection: DoWProjection;
  dimension_findings: Record<DiagnosticDimension, string[]>;
  langgraph_topology?: LangGraphTopologyReport | null;
}

export interface HiveSnapshot {
  target_active_scouts: number;
  circuit_breaker_state: CircuitBreakerState;
  scouts: ScoutRecord[];
  missions: MissionRecord[];
  gardens?: GardenRecord[];
  recent_turns?: TurnRecord[];
  scout_tasks?: ScoutTaskRecord[];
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

export interface ScoutMicroVMSpec {
  isolated: boolean;
  runtime_engine: string;
  vm_id: string;
  vcpu_ram: string;
  network_namespace: string;
  vault_mount: string;
  status_label: "ISOLATED SESSION" | "ISOLATED MICROVM" | "COCOON POD";
}

export interface ScoutMissionSpec {
  garden_name: string;
  access_channel: string;
  assigned_stage: string;
  audit_focus: string;
  queen_directive: string;
}

export interface ScoutIdentitySpec {
  masked_wa_id: string;
  proxy_asn: string;
  masked_ip: string;
  ratchet_step_count: number;
  llm_engine: string;
  state_graph: string;
  persona_style: string;
}

export interface ScoutToolSpec {
  tool_id: string;
  label: string;
  status: "ACTIVE" | "WARMUP" | "STANDBY" | "LOCKED";
  description: string;
}

export interface ScoutLogEvent {
  id: string;
  timestamp: string;
  category: "TURN" | "VAULT" | "STATE" | "VM";
  stage_label: string;
  prompt_or_action: string;
  response_or_detail: string;
}

export interface ScoutProfileResponse {
  scout_id: string;
  display_name: string;
  role: string;
  active_task_badge?: string;
  active_task_detail?: string;
  active_front_id?: string;
  handoff_from_scout?: string | null;
  state: ScoutState;
  room_id: RoomId;
  day_age: number;
  maturity_score: number;
  heat_score: number;
  sandbox_turns: number;
  microvm: ScoutMicroVMSpec;
  mission: ScoutMissionSpec;
  identity: ScoutIdentitySpec;
  tools: ScoutToolSpec[];
  logs: ScoutLogEvent[];
}

