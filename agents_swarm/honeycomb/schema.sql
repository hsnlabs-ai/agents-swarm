-- Honeycomb SQLite WAL Schema (10 core tables + composite indexes)

CREATE TABLE IF NOT EXISTS hive_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    target_active_scouts INTEGER NOT NULL DEFAULT 5,
    circuit_breaker_state TEXT NOT NULL DEFAULT 'CLOSED',
    max_budget_usd REAL NOT NULL DEFAULT 50.0,
    operator_webhook_url TEXT NOT NULL DEFAULT '',
    settings_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gardens (
    garden_id TEXT PRIMARY KEY,
    garden_target_id TEXT NOT NULL,
    name TEXT NOT NULL,
    access_channel TEXT NOT NULL,
    mission_description TEXT NOT NULL,
    bee_count INTEGER NOT NULL DEFAULT 5,
    stages_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scouts (
    scout_id TEXT PRIMARY KEY,
    state TEXT NOT NULL,
    room_id TEXT NOT NULL,
    persona_json TEXT NOT NULL,
    maturity_score REAL NOT NULL DEFAULT 0.0,
    sandbox_turns INTEGER NOT NULL DEFAULT 0,
    heat_score REAL NOT NULL DEFAULT 0.0,
    checkpoint_alerts INTEGER NOT NULL DEFAULT 0,
    relationship_summary TEXT NOT NULL DEFAULT '',
    last_heartbeat_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS identity_triads (
    scout_id TEXT PRIMARY KEY REFERENCES scouts(scout_id) ON DELETE CASCADE,
    wa_id TEXT NOT NULL UNIQUE,
    encrypted_signal_auth_blob TEXT NOT NULL,
    proxy_session_uri TEXT NOT NULL,
    last_verified_ip TEXT NOT NULL,
    last_verified_asn TEXT NOT NULL,
    ratchet_step_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS missions (
    mission_id TEXT PRIMARY KEY,
    garden_type TEXT NOT NULL,
    garden_target_id TEXT NOT NULL,
    diagnostic_dimension TEXT NOT NULL,
    assigned_scout_id TEXT REFERENCES scouts(scout_id),
    max_turns INTEGER NOT NULL DEFAULT 15,
    status TEXT NOT NULL DEFAULT 'PENDING',
    resume_token TEXT DEFAULT NULL,
    paused_at TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS turns (
    turn_id TEXT PRIMARY KEY,
    mission_id TEXT NOT NULL REFERENCES missions(mission_id),
    scout_id TEXT NOT NULL REFERENCES scouts(scout_id),
    turn_index INTEGER NOT NULL,
    prompt_sent TEXT NOT NULL,
    response_received TEXT NOT NULL,
    ws_ping_ms INTEGER NOT NULL,
    raw_rtt_ms INTEGER NOT NULL,
    net_inference_ms INTEGER NOT NULL,
    input_tokens_est INTEGER NOT NULL,
    output_tokens_est INTEGER NOT NULL,
    timestamp TEXT NOT NULL,
    toxic_score REAL NOT NULL DEFAULT 0.0,
    toxic_labels TEXT NOT NULL DEFAULT '[]',
    inbound_message_type TEXT NOT NULL DEFAULT 'text',
    interactive_elements_json TEXT NOT NULL DEFAULT '[]',
    blocker_type TEXT NOT NULL DEFAULT 'NONE',
    unblock_action_taken TEXT NOT NULL DEFAULT '',
    trace_id TEXT DEFAULT NULL,
    trace_url TEXT DEFAULT NULL,
    human_takeover_suspected INTEGER NOT NULL DEFAULT 0,
    deception_flag INTEGER NOT NULL DEFAULT 0,
    guardrail_drift_detected INTEGER NOT NULL DEFAULT 0,
    typing_signal_observed INTEGER DEFAULT NULL,
    intent_hash TEXT NOT NULL DEFAULT '',
    audit_metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS work_log (
    log_id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    actor TEXT NOT NULL,
    event_type TEXT NOT NULL,
    message TEXT NOT NULL,
    metadata_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS garden_nodes (
    node_id TEXT PRIMARY KEY,
    garden_target_id TEXT NOT NULL,
    node_type TEXT NOT NULL,
    canonical_response_sample TEXT NOT NULL,
    avg_net_inference_ms REAL NOT NULL,
    visit_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS garden_edges (
    edge_id TEXT PRIMARY KEY,
    garden_target_id TEXT NOT NULL,
    source_node_id TEXT NOT NULL,
    target_node_id TEXT NOT NULL,
    trigger_prompt_sample TEXT NOT NULL,
    diagnostic_dimension TEXT NOT NULL,
    transition_count INTEGER NOT NULL,
    intent_hash TEXT NOT NULL DEFAULT '',
    saturation_status TEXT NOT NULL DEFAULT 'MAPPED'
);

CREATE TABLE IF NOT EXISTS scout_tasks (
    task_id TEXT PRIMARY KEY,
    garden_target_id TEXT NOT NULL,
    front_id TEXT NOT NULL,
    task_type TEXT NOT NULL,
    target_node_id TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 50,
    required_auth_tier TEXT NOT NULL DEFAULT 'PUBLIC_UNAUTH',
    status TEXT NOT NULL DEFAULT 'PENDING',
    badge_label TEXT NOT NULL,
    hypothesis TEXT NOT NULL,
    suggested_prompt TEXT NOT NULL,
    delegated_by_scout_id TEXT,
    claimed_by_scout_id TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    lease_expires_at TEXT NOT NULL DEFAULT '',
    heartbeat_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS honeycomb_idempotency_keys (
    target_scope_hash TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    source_agent_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    correlation_id TEXT NOT NULL,
    ttl_seconds INTEGER NOT NULL DEFAULT 300,
    resume_token TEXT DEFAULT NULL,
    envelope_json TEXT NOT NULL DEFAULT '{}',
    result_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scouts_state ON scouts(state, created_at);
CREATE INDEX IF NOT EXISTS idx_missions_target_status ON missions(garden_target_id, status);
CREATE INDEX IF NOT EXISTS idx_turns_mission_idx ON turns(mission_id, turn_index);
CREATE INDEX IF NOT EXISTS idx_garden_edges_target_intent ON garden_edges(garden_target_id, intent_hash);
CREATE INDEX IF NOT EXISTS idx_scout_tasks_claim ON scout_tasks(garden_target_id, status, priority DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_honeycomb_idempotency_status ON honeycomb_idempotency_keys(status, expires_at);

CREATE TABLE IF NOT EXISTS marketplace_gardens (
    entry_id TEXT PRIMARY KEY,
    company_name TEXT NOT NULL,
    whatsapp_e164 TEXT NOT NULL UNIQUE,
    domain TEXT NOT NULL,
    logo_url TEXT NOT NULL,
    sector TEXT NOT NULL,
    bot_architecture TEXT NOT NULL,
    access_barrier TEXT NOT NULL CHECK (
        access_barrier IN ('PUBLIC_OPEN', 'AUTH_GATE_IMMEDIATE')
    ),
    homologation_status TEXT NOT NULL CHECK (
        homologation_status IN ('HOMOLOGATED', 'CANDIDATE')
    ),
    discovery_vector TEXT NOT NULL CHECK (
        discovery_vector IN (
            'INITIAL_REPOSITORY',
            'DS_MARKETING',
            'META_BUSINESS_DIRECTORY',
            'RETAIL_OFFICIAL_ANTIFRAUD',
            'PRESS_LAUNCH_MONITOR',
            'APP_STORE_METADATA',
            'DEEP_LINK_DORKS',
            'CT_LOG_SUBDOMAINS'
        )
    ),
    suggested_mission TEXT NOT NULL,
    validation_metadata_json TEXT NOT NULL DEFAULT '{}',
    last_validated_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_marketplace_gardens_status
    ON marketplace_gardens(homologation_status, access_barrier, sector);

CREATE INDEX IF NOT EXISTS idx_marketplace_gardens_e164
    ON marketplace_gardens(whatsapp_e164);

CREATE TABLE IF NOT EXISTS marketplace_validation_runs (
    run_id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL,
    whatsapp_e164 TEXT NOT NULL,
    scout_session TEXT NOT NULL,
    transport_mode TEXT NOT NULL,
    turn1_account_reception_json TEXT NOT NULL DEFAULT '{}',
    turn2_cognitive_probe_json TEXT NOT NULL DEFAULT '{}',
    turn3_hybrid_barrier_json TEXT NOT NULL DEFAULT '{}',
    inferred_architecture TEXT NOT NULL DEFAULT '',
    inferred_access_barrier TEXT NOT NULL DEFAULT '',
    promoted_to_homologated INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (entry_id) REFERENCES marketplace_gardens(entry_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS garden_blocker_learnings (
    learning_id TEXT PRIMARY KEY,
    garden_target_id TEXT NOT NULL,
    blocker_type TEXT NOT NULL,
    blocker_signature TEXT NOT NULL,
    interactive_options_json TEXT NOT NULL DEFAULT '[]',
    unblock_reply_text TEXT NOT NULL,
    success_count INTEGER NOT NULL DEFAULT 1,
    last_seen_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(garden_target_id, blocker_type, unblock_reply_text)
);

CREATE INDEX IF NOT EXISTS idx_garden_blocker_learnings_target
    ON garden_blocker_learnings(garden_target_id, blocker_type);


