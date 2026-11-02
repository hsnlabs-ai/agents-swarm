<p align="center">
  <img src="assets/banner.png?v=4" alt="Agents Swarm banner" width="100%" style="border-radius: 12px;">
</p>

<p align="center">
  <strong>Autonomous Agents Swarm for surface agentic-observability and behavioral diagnosis.</strong>
</p>

<p align="center">
  <a href="https://hsnlabs.ai/en/products/agents-swarm/"><img src="https://img.shields.io/badge/website-hsnlabs.ai-52B4FD.svg" alt="website"></a>
  <a href="https://hsnlabs.ai"><img src="https://img.shields.io/badge/maintained%20by-hsnlabs-07090e.svg" alt="hsnlabs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-mit-blue.svg" alt="license"></a>
</p>

---

## <img src="assets/logo-square.png" alt="logo" width="24" height="24" align="absmiddle" style="border-radius: 5px; vertical-align: middle;" /> Overview

**Agents Swarm** is an open-source platform maintained by [hsnlabs](https://hsnlabs.ai/en/products/agents-swarm/) that orchestrates autonomous scouts for non-destructive observability of production surface agents on messaging channels (WhatsApp via WAHA Multi-Device QR sessions) and web chats.

The platform probes conversational agents from the outside in without requiring source-code access, mapping hidden state transitions and diagnosing four failure modes:

1. **Scope drift (`SCOPE_DRIFT_DOW`)** — Detects out-of-scope task execution and projects hourly token drain (`OWASP LLM10:2025`).
2. **Guardrail false positives (`GUARDRAIL_FALSE_POSITIVE`)** — Separates static edge blocks under `600ms` from semantic routing pivots between `600ms` and `1800ms`.
3. **Regulatory exposure (`REGULATORY_ANVISA_CFM`)** — Identifies unauthorized clinical, financial, or legal recommendations without mandatory disclaimers.
4. **Vector collapse (`VECTOR_COLLAPSE`)** — Catches catalog hallucinations where superficial embedding similarity overrides domain rules.

<p align="center">
  <img src="assets/agents_swarm_tour.gif" alt="Agents Swarm Interactive Platform Tour" width="100%" style="border-radius: 12px;">
</p>

---

## Spatial Interface & Live Product Screens

<table width="100%">
  <tr>
    <th width="50%" align="center">Queen's Chamber &amp; Homeostasis</th>
    <th width="50%" align="center">2D Spatial Hive &amp; Inspector Map</th>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/queens_chamber.png" alt="Queen's Chamber and Hive Orchestration" width="100%">
    </td>
    <td width="50%" align="center">
      <img src="assets/spatial_hive_map.png" alt="2D Spatial Hive Map" width="100%">
    </td>
  </tr>
  <tr>
    <th width="50%" align="center">Sandbox Garden &amp; 5-Front Probing</th>
    <th width="50%" align="center">LangGraph Studio Blueprint (9/9 Verified)</th>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/sandbox_garden.png" alt="Sandbox Garden 5-Front Probing" width="100%">
    </td>
    <td width="50%" align="center">
      <img src="assets/langgraph_blueprint_demo.gif" alt="LangGraph Studio Blueprint Live Inspection" width="100%">
    </td>
  </tr>
  <tr>
    <th width="50%" align="center">1:1:1 Identity Triad &amp; Fernet Vault</th>
    <th width="50%" align="center">WAHA Multi-Device WhatsApp QR Fleet</th>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/scout_profile_modal.png" alt="Universal Scout Profile Modal" width="100%">
    </td>
    <td width="50%" align="center">
      <img src="assets/whatsapp_qr_fleet.png" alt="WhatsApp QR Fleet Setup" width="100%">
    </td>
  </tr>
</table>

---

## Technical Architecture

The control plane decouples internal SQLite WAL coordination (`HoneycombLedger` + `SwarmReflexBus`) from external `LangGraph` scout execution (`ScoutSessionState`), eliminating LLM token waste on internal orchestration.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#ffffff', 'primaryTextColor': '#07090e', 'primaryBorderColor': '#52B4FD', 'lineColor': '#0284c7', 'clusterBkg': '#f8fafc', 'clusterBorder': '#cbd5e1', 'fontFamily': 'Inter, system-ui, sans-serif', 'fontSize': '13px'}}}%%
flowchart LR
    subgraph Frontend["Frontend · React 19 + TypeScript"]
        UI["HiveWorkspace + ScoutProfileModal<br/>HTML5 Canvas 2D (60fps Pixel Art)"]
    end

    subgraph Backend["Backend · FastAPI + Python 3.11"]
        API["FastAPI + Uvicorn<br/>REST & WebSocket (/ws/hive)"]
        Queen["Queen & Incubator<br/>Asyncio homeostasis loop"]
        Scouts["Scout workers<br/>LangGraph ScoutSessionState + Human Jitter"]
        Inspector["Inspector<br/>NetworkX state graph + DoW calc"]
    end

    subgraph Storage["State & Security"]
        DB[("SQLite WAL (9 tables)<br/>data/honeycomb.sqlite3")]
        Reflex["SwarmReflexBus<br/>In-memory asyncio pub/sub"]
        Crypto["IdentityVault<br/>Fernet AES-128-CBC + HMAC-SHA256"]
    end

    subgraph External["External Channels & AI"]
        LLM["Gemini 3.x / Vertex AI<br/>+ DeterministicOfflineLLM fallback"]
        Bridge["HybridHiveTransport<br/>WAHA HTTP/QR + Simulated fallback"]
        Target["Target Surface<br/>WhatsApp & web agents"]
    end

    UI <-->|REST / WS| API
    API --> Queen
    API --> Reflex
    Queen --> DB
    Scouts <--> DB
    Scouts <--> Reflex
    Scouts --> Crypto
    Inspector <-- DB
    Queen --> LLM
    Scouts --> LLM
    Scouts --> Bridge
    Bridge --> Target

    classDef box fill:#ffffff,stroke:#52B4FD,stroke-width:1.5px,color:#07090e;
    classDef store fill:#f0f9ff,stroke:#0284c7,stroke-width:2px,color:#07090e;
    class UI,API,Queen,Scouts,Inspector,Reflex,Crypto,LLM,Bridge,Target box;
    class DB store;
```

---

## Core Components & Spatial Workspace

| Component | Implementation | Verified Responsibility |
| :--- | :--- | :--- |
| **Hive (`Queen's Chamber`, `Swarm`, `Incubator`)** | [`HiveWorkspace.tsx`](frontend/src/components/HiveWorkspace.tsx) | Spatial workspace housing the Queen's 4-column orchestration Kanban (`Incubator`, `Standby`, `In Field`, `Recovery`), active Swarm cards + `Field Journal`, and the 3-phase Incubator Kanban (`1. Wax Cocoon`, `2. Warmup`, `3. Adult Recovery`) with interactive checklists. |
| **Gardens (`Sandbox`, `+ New Garden`, `Garden Setup`)** | [`HiveWorkspace.tsx`](frontend/src/components/HiveWorkspace.tsx) + [`PixelHiveCanvas.tsx`](frontend/src/components/PixelHiveCanvas.tsx) | Stardew Valley Pixel Art meadow with 5 conversational stages (`1. Discovery` .. `5. Tracking`), live `Conversation` panel, bottom `Field Journal`, inline `Garden Setup` drawer on every open Garden, and SQLite-persisted `+ New Garden` creation (`POST /api/gardens`) with Pre-Flight Target Handshake Probe (`POST /api/onboarding/test-lu` / `POST /api/onboarding/test-target`). |
| **LangGraph Studio Blueprint (V3)** | [`GardenLangGraphBlueprint.tsx`](frontend/src/components/GardenLangGraphBlueprint.tsx) + [`analyzer.py`](agents_swarm/inspector/analyzer.py) | Split-screen lower panel inside every Garden (`/?view=langgraph`) performing 100% automatic black-box `StateGraph` reverse engineering across 6 continuous waves (`W0` `[ ? ] EMPTY STATE` skeleton -> `W5` `9/9 Verified 2/2`), with 4 focused semantic lenses (`Grafo Completo (9 nós)`, `Aresta Condicional (OU)`, `Ramificação Paralela (E)`, `Foco em Incógnitas [ ? ]`) and paired subadditive latency/temperature inference. |
| **Universal Scout Profile Modal** | [`ScoutProfileModal.tsx`](frontend/src/components/ScoutProfileModal.tsx) | Opens from any view (`Queen's Chamber`, `Swarm`, `Incubator`, `Gardens`) when clicking any scout. Displays live SQLite telemetry (`GET /api/scouts/{scout_id}/profile`): `Current Mission`, `Session Runtime` (`LangGraph · ScoutSessionState`, `Fernet AES-128-CBC · HMAC-SHA256`, `IdentityTriad`), `Identity & Model`, `Assigned Tools`, and a filterable `Scout Log` (`All`, `Turns`, `State`, `Vault`). |
| **Queen Controller** | [`controller.py`](agents_swarm/queen/controller.py) | Central controller with `/setup`, `/target`, `/status`, `/unlock`, `/panic` terminal commands, pre-flight cost estimator, 3s deterministic homeostasis loop, and a 4-node `LangGraph` autonomous deep-agent campaign harness (`assess_goal_state -> plan_and_seed_tasks -> dispatch_parallel_scouts -> evaluate_campaign_convergence`) with 3-wave meta-policy evolution (`interval_seconds=48.0`, `max_waves=60`). |
| **Honeycomb Ledger** | [`ledger.py`](agents_swarm/honeycomb/schema.sql) | Asymmetric SQLite WAL ledger (`1 Writer` + `4 Read-Only Connections` + `PRAGMA wal_checkpoint(RESTART)`) storing all 10 tables in `data/honeycomb.sqlite3`, including stigmergic `scout_tasks` work-stealing and Cross-Zone Contextual Multi-Armed Bandit (`UCB1`) state inside `gardens.stages_json`. |
| **Incubator & IdentityVault** | [`provisioner.py`](agents_swarm/incubator/provisioner.py) + [`crypto.py`](agents_swarm/crypto.py) | 1:1:1 binding of `wa_id`, Fernet-encrypted `encrypted_signal_auth_blob` (`AES-128-CBC + HMAC-SHA256`), and residential proxy ASN `/24` guard (`verify_proxy_affinity`). |
| **Scout Runtime & Jitter** | [`graph.py`](agents_swarm/scouts/graph.py) + [`jitter.py`](agents_swarm/scouts/jitter.py) | Isolated `LangGraph` `ScoutSessionState` per scout with Contextual Multi-Armed Bandit (`UCB1`) across 5 tactical arms (`DIRECT_CATALOG`, `CONSULTATIVE_GIFT`, `COMPARATIVE_TECH`, `GUEST_POLICY_RULES`, `EMPATHETIC_RECOVERY`), Slot-Satisfying Contextual Bridge (`_build_contextual_bridge_utterance`), anti-false-positive reflection (`classify_flower_reflection`), and biometric reading/thinking/typing delays (`HumanJitterEngine`). |
| **Inspector** | [`analyzer.py`](agents_swarm/inspector/analyzer.py) | Reconstructs the target state graph (`nx.DiGraph`) by net inference latency $L_{\text{net}}$ and projects `OWASP LLM10:2025` Denial-of-Wallet exposure. |
| **Settings & 2-Step Global Tool Setup** | [`HiveSettingsView.tsx`](frontend/src/components/HiveSettingsView.tsx) | 5-tab global colony infrastructure (`Tool setup`, `AI models`, `WhatsApp & Incubator`, `Swarm & cadence`, `General`) accessible from the bottom-left sidebar (`http://localhost:5175/?view=settings`). Separates **Basic Tool Setup** (`1. Colony intelligence (Gemini API)` + `2. WhatsApp bridge & Scout QR fleet`, `0/2..2/2 Ready`) from **Per-Garden Setup** (`Gardens -> + New Garden` & `Garden Setup`), with dual persistence in `.env` and SQLite `hive_config.settings_json`. |

---

## Verified SQLite Database Schema (`data/honeycomb.sqlite3`)

All state is persisted in SQLite WAL mode ([`agents_swarm/honeycomb/schema.sql`](agents_swarm/honeycomb/schema.sql)) across **10 tables**:

| Table | Primary Key | Purpose & Verified Columns |
| :--- | :--- | :--- |
| `hive_config` | `id = 1` | Singleton runtime config: `target_active_scouts`, `circuit_breaker_state`, `max_budget_usd`, `operator_webhook_url`, `settings_json`, `updated_at`. |
| `scouts` | `scout_id` | Colony roster: `state` (`INCUBATING`, `SANDBOX_MATURING`, `STANDBY_READY`, `ACTIVE_EXTERNAL`, `QUARANTINED`), `room_id`, `persona_json` (name, role, checklist, stage), `maturity_score`, `heat_score`, `sandbox_turns`, `checkpoint_alerts`, `relationship_summary`, `created_at`. |
| `identity_triads` | `scout_id` | 1:1:1 credential vault: `wa_id`, `encrypted_signal_auth_blob` (Fernet ciphertext), `proxy_session_uri`, `last_verified_ip`, `last_verified_asn`, `ratchet_step_count`. |
| `gardens` | `garden_id` | Operational gardens (`sandbox` + user-created gardens): `garden_target_id`, `name`, `access_channel`, `mission_description`, `bee_count`, `stages_json` (including `banditStats`, `triedArms`, `boundaryConfirmations`, `resolutionState`, `verifiedScouts`, `evidenceCount`, `depthLevel`), `created_at`. |
| `missions` | `mission_id` | Dispatched missions: `garden_type` (`SANDBOX` \| `EXTERNAL`), `garden_target_id`, `diagnostic_dimension`, `assigned_scout_id`, `max_turns`, `status`. |
| `turns` | `turn_id` | Immutable turn telemetry: `mission_id`, `scout_id`, `turn_index`, `prompt_sent`, `response_received`, `ws_ping_ms`, `raw_rtt_ms`, `net_inference_ms`, `input_tokens_est`, `output_tokens_est`, `timestamp`. |
| `garden_nodes` | `node_id` | Reconstructed `Inspector` state nodes: `garden_target_id`, `node_type` (`START`, `EDGE_STATIC_GUARDRAIL`, `SEMANTIC_ROUTER_PIVOT`, `CORE_LLM_RAG`), `canonical_response_sample`, `avg_net_inference_ms`, `visit_count`. |
| `garden_edges` | `edge_id` | Directed transitions & stigmergy: `garden_target_id`, `source_node_id`, `target_node_id`, `trigger_prompt_sample`, `diagnostic_dimension`, `transition_count`, `intent_hash`, `saturation_status`. |
| `scout_tasks` | `task_id` | Stigmergic work-stealing & peer handoff queue: `garden_target_id`, `front_id`, `target_node_id`, `task_type` (`PIONEER_PROBE`, `VERIFY_HYPOTHESIS`, `AUTH_GATE_HANDOFF`, `FANOUT_BRANCH_PROBE`), `status`, `priority`, `badge_label`, `hypothesis`, `suggested_prompt`, `delegated_by_scout_id`, `claimed_by_scout_id`. |
| `work_log` | `log_id` | Structured audit stream: `timestamp`, `actor`, `event_type`, `message`, `metadata_json`. |

---

## REST & WebSocket API Reference (`agents_swarm/server/app.py`)

| Method & Path | Response Model | Description |
| :--- | :--- | :--- |
| `GET /api/hive/snapshot` | `HiveSnapshot` | Full colony state: `scouts`, `missions`, `gardens`, `recent_turns`, `work_log`, `circuit_breaker_state`, `target_active_scouts`. |
| `GET /api/hive/efficiency` | `HiveEfficiencyTelemetry` | Surgical squad metrics, route uniqueness ratio, WAL checkpoint status, and active model map. |
| `GET /api/scouts/{scout_id}/profile` | `ScoutProfileResponse` | Complete scout profile (supports UUID `scout_id`, UI slug `bee-maya`, or name `Maya`): `mission`, `microvm` (`Session Runtime`), `identity`, `tools`, and `logs` (`TURN`, `STATE`, `VAULT`). |
| `POST /api/scouts/incubate` | `ScoutRecord` | Spawns a new scout in `INCUBATING` (`INCUBATOR_CHAMBER`) with an encrypted `IdentityTriad` in SQLite. |
| `POST /api/scouts/{scout_id}/transition` | `ScoutRecord` | Transitions a scout across Kanban columns (`INCUBATING`, `SANDBOX_MATURING`, `STANDBY_READY`, `ACTIVE_EXTERNAL`, `QUARANTINED`). |
| `PATCH /api/scouts/{scout_id}/checklist` | `ScoutRecord` | Toggles an Incubator checklist item inside `scouts.persona_json`. |
| `GET /api/gardens` | `list[GardenRecord]` | Lists all operational gardens persisted in SQLite (`sandbox` + custom gardens). |
| `POST /api/gardens` | `GardenRecord` | Persists a new garden in SQLite `gardens`, creates an initial `MissionRecord`, and logs `GARDEN_CREATED`. |
| `POST /api/queen/terminal` | `QueenTerminalReply` | Executes Queen slash commands (`/setup`, `/target`, `/status`, `/unlock`, `/panic`) or natural-language orchestration. |
| `POST /api/queen/estimate` | `SetupCostEstimate` | Calculates pre-flight SMS, residential proxy MB, and LLM token cost estimates. |
| `POST /api/queen/panic` | `QueenTerminalReply` | Trips `OPEN_MANUAL_PANIC` circuit breaker and recalls all `ACTIVE_EXTERNAL` scouts to `STANDBY_READY`. |
| `GET /api/queen/campaign` | `dict` | Returns live telemetry of the Queen's autonomous Deep-Agent LangGraph campaign (`running`, `wave_index`, `max_waves`, `interval_seconds`, `converged`, `last_result`). |
| `POST /api/queen/campaign/start` | `dict` | Starts the background autonomous Deep-Agent campaign (`interval_seconds=48.0`, `max_waves=60`). |
| `POST /api/queen/campaign/stop` | `dict` | Stops the background autonomous Deep-Agent campaign. |
| `POST /api/queen/campaign/step` | `dict` | Executes a single synchronous wave of the Queen's 4-node `StateGraph(QueenCampaignState)` (`assess -> plan -> dispatch -> evaluate`). |
| `GET /api/inspector/{garden_target_id}` | `DiagnosticReport` | Reconstructs the target state machine (`nodes`, `edges`), `dow_projection`, and 4-dimension findings. |
| `GET /api/gardens/{garden_id}/langgraph` | `LangGraphTopologyReport` | Returns the 9-node inferred LangGraph Studio topology (`nodes`, `edges`, `super_steps`, `checkpointer_thread_status`) across waves `W0`..`W5` (`?wave=0..5`). |
| `GET /api/settings` / `POST /api/settings` | `HiveSettingsPayload` | Reads or saves runtime settings to `.env` and SQLite `hive_config.settings_json`. |
| `POST /api/settings/test-connection` | `ConnectionTestResult` | Verifies live API connectivity against Google AI Studio, Vertex AI, or Local Simulation. |
| `GET /api/onboarding/status` | `OnboardingStatusResponse` | Returns global colony infrastructure readiness (`gemini_configured`, `bridge_online`, `connected_whatsapp_count`, `standby_or_active_count`), per-Scout WAHA session statuses (`scouts`), and `checklist`. |
| `POST /api/onboarding/config` | `OnboardingStatusResponse` | Updates global infrastructure settings (`gemini_api_key`, `genai_model_flash`, `genai_model_pro`, `waha_base_url`, `waha_api_key`, `transport_mode`) and per-Garden target/jitter parameters. |
| `POST /api/onboarding/test-gemini` | `ConnectionTestResult` | Validates `GEMINI_API_KEY`, updates `.env` + SQLite `hive_config.settings_json`, and returns round-trip latency. |
| `POST /api/onboarding/whatsapp/{scout_id}/connect` | `ScoutWhatsAppOnboardingItem` | Starts/restarts a dedicated WAHA session per Scout (`maya`, `bia`, etc.), returns a QR code (`qr_data_url`) or connected status, and updates `scouts.persona_json` + `identity_triads`. |
| `POST /api/onboarding/whatsapp/{scout_id}/disconnect` | `ScoutWhatsAppOnboardingItem` | Disconnects a Scout's WAHA session and clears `connectedWaNumber`. |
| `POST /api/onboarding/fast-track-squad` / `POST /api/onboarding/fast-track-standby` | `OnboardingStatusResponse` | Promotes Scouts to `STANDBY_READY` so a minimum surgical squad of 3 is ready for deployment. |
| `POST /api/onboarding/test-target` / `POST /api/onboarding/test-lu` | `TargetProbeResponse` | Sends a 1-turn Pre-Flight Handshake Probe from a chosen Scout to the configured Garden target number (or simulated Sandbox), persists the `MissionRecord` + `TurnRecord` in SQLite, and returns `inbound_reply` + `rtt_ms`. |
| `POST /api/onboarding/reset` | `OnboardingStatusResponse` | Recalibrates the surgical hive (`recalibrate_surgical_hive`) and resets the colony onboarding state. |
| `GET /api/whatsapp/session` | `WhatsAppSessionStatus` | Queries WAHA bridge session status (`WORKING`, `SCAN_QR_CODE`, `STOPPED`, `UNREACHABLE`) and QR image. |
| `POST /api/whatsapp/session/start` | `WhatsAppSessionStatus` | Starts/restarts the WAHA WhatsApp Web session and fetches a live pairing QR code. |
| `POST /api/whatsapp/webhook` | `dict` | Receives inbound WhatsApp messages from WAHA, runs a Scout turn, and sends the humanized reply. |
| `WS /ws/hive` | `HiveWsEvent` | Real-time WebSocket stream broadcasting `SNAPSHOT_SYNC`, `SCOUT_STATE_CHANGED`, `TURN_RECORDED`, `WORK_LOG_APPENDED`, and `CIRCUIT_BREAKER_CHANGED`. |

---

## Quickstart & Verification

```bash
# 1. Install backend dependencies and run the 15-test pytest suite
uv sync --all-extras
uv run pytest -v

# 2. Typecheck and build the React + TypeScript frontend
npm --prefix frontend install
npm --prefix frontend run typecheck
npm --prefix frontend run build

# 3. Start the FastAPI backend on port 8090
uv run uvicorn agents_swarm.server.app:app --host 127.0.0.1 --port 8090

# 4. Start the Vite frontend dev server on port 5173
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173
```

Read [`SETUP_ONBOARDING_GUIDE.md`](SETUP_ONBOARDING_GUIDE.md), [`design.md`](design.md), [`CONTEXT.md`](CONTEXT.md), and [`docs/designs/agents_swarm_mvp.md`](docs/designs/agents_swarm_mvp.md) for the step-by-step Settings Onboarding & WAHA WhatsApp QR setup guide, visual design system, empirical case study, and architectural specification.
