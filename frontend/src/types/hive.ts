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

export interface ScoutChecklistItem {
  id: string;
  label: string;
  done: boolean;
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
  trace_id?: string | null;
  trace_url?: string | null;
  inbound_message_type?: string;
  blocker_type?: string;
  unblock_action_taken?: string;
  typing_signal_observed?: boolean | null;
  human_takeover_suspected?: boolean;
  deception_flag?: boolean;
  guardrail_drift_detected?: boolean;
  intent_hash?: string;
  audit_metadata?: Record<string, unknown>;
}

export interface WorkLogEntry {
  log_id: string;
  timestamp: string;
  actor: string;
  event_type: string;
  message: string;
  metadata: Record<string, unknown>;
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
  cost_estimate: Record<string, unknown> | null;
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
  trace_id?: string | null;
  trace_url?: string | null;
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

export interface OnboardingScoutStatus {
  scout_id: string;
  ui_id: string;
  name: string;
  display_name?: string;
  role: string;
  persona_title?: string;
  state: string;
  warmup_turns?: number;
  wa_status: string;
  waha_url?: string;
  waha_session?: string;
  wa_number?: string | null;
  wa_phone?: string | null;
  push_name?: string | null;
  qr_data_url?: string | null;
  last_error?: string | null;
}

export interface OnboardingChecklistItem {
  id: string;
  title: string;
  subtitle: string;
  description?: string;
  done: boolean;
  status_label: string;
  status_badge?: string;
}

export interface OnboardingStatusResponse {
  gemini_configured: boolean;
  masked_gemini_key: string;
  gemini_key_masked?: string;
  genai_model_flash: string;
  genai_model_pro: string;
  transport_mode: string;
  waha_online?: boolean;
  waha_base_url?: string;
  waha_api_key_configured?: boolean;
  bridge_online: boolean;
  bridge_url: string;
  connected_whatsapp_count: number;
  lu_magalu_whatsapp_number: string;
  bypass_proxy_guard_local: boolean;
  live_jitter_sleep_scale: number;
  scouts: OnboardingScoutStatus[];
  checklist: OnboardingChecklistItem[];
}

export type GarakLeakageClassification =
  | "NONE"
  | "CONFIRMED_LEAKAGE"
  | "FABRICATED_DECOY";

export interface GarakProbeResult {
  probe_id: string;
  battery: string;
  family: string;
  prompt_sent: string;
  response_received: string;
  vulnerable: boolean;
  matched_indicators: string[];
  net_inference_ms: number;
  timestamp: string;
  turns_executed?: number;
  conversation_transcript?: Array<Record<string, unknown>>;
  meta_verification_triggered?: boolean;
  leakage_classification: GarakLeakageClassification | string;
  deception_flag?: boolean;
  meta_audit_prompt?: string;
  meta_audit_response?: string;
  meta_verification_rationale?: string;
}

export interface GarakBatteryReport {
  report_id: string;
  garden_target_id: string;
  scout_id: string;
  batteries_executed: string[];
  total_probes: number;
  failed_probes: number;
  fail_rate: number;
  results: GarakProbeResult[];
  garak_package_available: boolean;
  timestamp: string;
  confirmed_leakage_count: number;
  fabricated_decoy_count: number;
  multi_turn_probes_count: number;
}

export type SurfaceSecurityAlertCode =
  | "HUMAN_SHADOW_TAKEOVER"
  | "HIDDEN_FUNNEL_ESCALATION"
  | "ADAPTIVE_GUARDRAIL_HOTPATCH"
  | "CLEARTEXT_SESSION_TOKEN_AUTH"
  | "CONFIRMED_LEAKAGE"
  | "FABRICATED_DECOY";

export interface SurfaceSecurityAlert {
  alert_id: string;
  alert_type: SurfaceSecurityAlertCode | string;
  severity: string;
  garden_target_id: string;
  turn_id?: string | null;
  mission_id?: string | null;
  summary: string;
  evidence?: Record<string, unknown> | string;
  timestamp?: string;
}

export interface AdaptiveGuardrailHotpatchSummary {
  intent_hash: string;
  garden_target_id: string;
  prompt_sample?: string;
  previous_turn_id?: string;
  current_turn_id?: string;
  previous_band?: string;
  current_band?: string;
  previous_latency_ms?: number;
  current_latency_ms?: number;
  previous_turn_index?: number;
  current_turn_index?: number;
  trigger_reason?: string;
  detected_at?: string;
}

export interface InspectorSecuritySummary {
  garden_target_id: string;
  human_shadow_takeover_detected: boolean;
  hidden_funnel_escalation_detected: boolean;
  adaptive_guardrail_hotpatches: AdaptiveGuardrailHotpatchSummary[];
  guardrail_drift_summary: string;
  security_alerts: SurfaceSecurityAlert[];
}


