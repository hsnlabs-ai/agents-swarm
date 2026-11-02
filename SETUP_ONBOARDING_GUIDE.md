# Basic Tool Setup (`Settings`) vs. Garden Setup (`Gardens`) Guide

> **Arquitetura 24/7 no macOS + Cofre Externo + Hermes Agent:**
> Para detalhes completos sobre os daemons `launchd` (`:3001`, `:8090`, `:5173`), o Cofre externo (`~/.agents-swarm/`), o ambiente de desenvolvimento isolado (`:8091` / `:5174`) e os comandos do [`scripts/hive_ctl.sh`](scripts/hive_ctl.sh) via Telegram (Hermes Agent), consulte [`MAC_24x7_OPERATIONS_AND_HERMES_GUIDE.md`](MAC_24x7_OPERATIONS_AND_HERMES_GUIDE.md).

This guide documents the operational setup architecture of **Agents Swarm**, separating **Basic Tool Setup (Global Colony Infrastructure)** inside **Settings** ([`HiveSettingsView.tsx`](frontend/src/components/HiveSettingsView.tsx)) from **Garden Setup (Per-Target Mission, Channel & Pre-Flight Handshake)** inside the **Gardens** menu ([`HiveWorkspace.tsx`](frontend/src/components/HiveWorkspace.tsx)).

---

## 1. Architectural Boundary: Tool Setup vs. Garden Setup

| Dimension | Basic Tool Setup (`Settings -> Tool setup`) | Garden Setup (`Gardens -> + New Garden` & `Garden Setup`) |
| :--- | :--- | :--- |
| **Scope & Frequency** | **1× per Workspace** (Global colony infrastructure) | **N× per Target Surface** (One configuration per Garden) |
| **Menu Location** | `Settings -> Tool setup` (`0/2..2/2 Ready` badge) | `Gardens -> + New Garden` and the `Garden Setup` button inside any open Garden |
| **What belongs here** | 1. **Colony Intelligence**: Gemini API Key (`Pro` for Queen + `Flash` for Scouts) or Local Simulation mode.<br>2. **WhatsApp Bridge & Scout QR Fleet**: WAHA URL (`http://localhost:3001`), Standby Pool graduation (`Fast-Track Squad`), and per-Scout WhatsApp QR pairing (`Scout-001`..`Scout-004`) or `Simulated Fleet` mode. | 1. **Garden Identity & Target Channel**: Garden Name + Target WhatsApp Number (E.164) or endpoint.<br>2. **Swarm Mission & Journey Flowers**: Audit objective + live preview of the 5 Journey Flowers.<br>3. **Squad Allocation & Pre-Flight Handshake Probe**: Active Scouts (`3`, `5`, `8`) + live PT-BR opening probe (`Test Target Handshake`). |
| **Persistence** | `.env` (`~/.agents-swarm/.env`) + SQLite `hive_config.settings_json`, `scouts`, `identity_triads` | SQLite `gardens`, `missions`, `turns`, and `work_log` (`POST /api/gardens`) |

---

## 2. Starting the Stack

Start the backend (`:8090`), WhatsApp QR Bridge (`:3000` / `:3001`), and frontend (`:5173`) with:

```bash
./start_all.sh
```

Or promote changes zero-downtime to the 24/7 Stable snapshot via:

```bash
./scripts/promote.sh
```

- **Workspace UI (Stable 24/7)**: `http://localhost:5173`
- **Direct Tool Setup URL**: `http://localhost:5173/?view=settings`
- **Standalone WAHA QR Dashboard**: `http://localhost:3000` (or `http://localhost:3001`)

---

## 3. Part A — Basic Tool Setup (`Settings -> Tool setup`, `X/2 Ready`)

Open **Settings** from the bottom-left corner of the sidebar. The first tab, **`Tool setup`**, displays a 2-step global infrastructure stack with a live `0/2..2/2 Ready` badge:

### Step 1 — Colony Intelligence (`Gemini API key — Queen Pro + Scout Flash`)
Configures the LLM brain shared across the entire Hive:
1. Paste your Google AI Studio `GEMINI_API_KEY` (`AIzaSy...` or `AQ...`).
2. Select the Scout model (`gemini-flash-latest · Always Latest Flash (Recommended)` or `gemini-3.8-flash`). The Queen automatically uses `gemini-pro-latest` (`gemini-3.1-pro-preview`).
3. Click **`Verify & Save Key`** (`POST /api/onboarding/test-gemini`) — validates live round-trip latency, enforces `vertexai=False` for AI Studio keys, invalidates cached `GenAIGateway` clients, and persists to `.env` and SQLite `hive_config.settings_json`.
4. **Zero-Friction Option**: Click **`Use Local Simulation`** (`POST /api/onboarding/config`) to run the entire colony with `DeterministicOfflineLLM` without an external API key.

### Step 2 — WhatsApp Bridge & Scout QR Fleet (`WAHA sessions`)
Configures the outbound WhatsApp Web transport and pairs your Scout fleet (`Scout-001`..`Scout-004`):
1. Verify the **WAHA Bridge URL** (`http://localhost:3001`) and optional `WAHA_API_KEY`, then click **`Save Bridge`**.
2. Confirm at least 3 Scouts are in `STANDBY_READY` or `ACTIVE_EXTERNAL` (or click **`Fast-Track Squad`** via `POST /api/onboarding/fast-track-squad` to graduate incubating Scouts immediately).
3. On any Scout card (**Scout-001** to **Scout-004**), click **`Pair QR Code`** (`POST /api/onboarding/whatsapp/{scout_id}/connect`) and scan the inline QR code with your phone (**WhatsApp → Linked Devices → Link a Device**).
4. **Shortcut from the Incubator**: You can also click **`Pair QR`** directly on any Scout card inside **`Hive -> Incubator`** to jump straight to Step 2.
5. **Zero-Friction Option**: Click **`Enable Simulated Fleet`** (`transport_mode = "SIMULATED"`) to run end-to-end Garden missions without scanning physical phone QR codes.

### Colony State & Demo Ledger (`Reset to Zero State` / `Load Demo Colony`)
To keep the main workspace stage (`Queen's Chamber`, `Swarm`, `Incubator`, `Gardens`) clean and free of intrusive top banners, all colony state reset and demo data controls live **exclusively inside `Settings`** ([`HiveSettingsView.tsx`](frontend/src/components/HiveSettingsView.tsx)):
- **`Settings -> Tool setup` (Header)**: Displays **`Reset to Zero State`** (`POST /api/hive/reset-zero`) when Scouts/Turns are active, or **`Load Demo Colony`** (`POST /api/hive/reset-surgical`) when the colony is in Zero State (`0 Scouts`, `0 Turns`).
- **`Settings -> General` (`Colony state & demo ledger`)**: Provides both **`Load Demo Colony`** and **`Reset to Zero State`** side by side at any time.

---

## 4. Part B — Per-Garden Setup (`Gardens -> + New Garden` & `Garden Setup`)

Every target WhatsApp number, mission prompt, squad size, and pre-flight handshake test lives inside the **Gardens** menu (`HiveWorkspace.tsx`):

### Creating a New Garden (`Gardens -> + New Garden`)
1. **Colony Infrastructure Strip**: At the top of `Garden Setup`, verify your global AI and Scout pool readiness (with quick links to `Global Tool Setup →` and `Scout QR Fleet →`).
2. **Section 1 — Garden Identity & Target Channel**:
   - Enter the **`1. Garden Name`** (e.g., `Storefront Checkout`, `Support Triage`).
   - Enter the **`Target WhatsApp Number / Channel`** (e.g., an E.164 WhatsApp number like `5511999999999` or a sandbox channel). The badge automatically indicates `E.164 WhatsApp Route` vs. `Channel / Sandbox Route`.
3. **Section 2 — Swarm Mission & Journey Flowers Preview**:
   - Describe what the Scouts should map and audit in this Garden (or pick a quick-start chip: `Checkout stages`, `Coupon rules`, `Delivery options`).
   - Inspect the live preview of the **5 Planted Flowers** (`1. Entry`, `2. Rules & Bag`, `3. Identity`, `4. Fulfillment`, `5. Support`) that will be generated on the pixel-art meadow.
4. **Section 3 — Active Scouts & Pre-Flight Target Handshake Probe**:
   - Select **`3 scouts`**, **`5 scouts`**, or **`8 scouts`** for this Garden.
   - **(Optional) Pre-Flight Target Handshake Probe**: Choose a Scout (`Scout-001`..`Scout-004`), customize the PT-BR opening probe message, and click **`Test Target Handshake`** (`POST /api/onboarding/test-lu` / `POST /api/onboarding/test-target`) to verify round-trip latency (`RTT ms`) and inspect the target channel's live reply before launching the squad.
   - Click **`Create & Launch Garden`** (`POST /api/gardens`) to persist the Garden in SQLite and open the interactive meadow canvas immediately.

### Editing an Existing Garden (`Garden Setup` Drawer)
- Inside any open Garden (`Sandbox` or custom Gardens), click the **`Garden Setup`** button in the top-right header to open the inline configuration and handshake drawer.
- Update the Garden's name, target WhatsApp number, mission instructions, or assigned Scout count (`3`, `5`, `8`), re-run **`Test Target Handshake`**, and click **`Save Garden Setup`**.

---

## 5. Setup & Garden API Endpoints Reference

| Endpoint | Method | Scope | Description |
| :--- | :---: | :---: | :--- |
| `/api/onboarding/status` | `GET` | Global Tool Setup | Returns Gemini status, WAHA bridge reachability, per-Scout QR session status (`scouts`), standby/active counts, and `checklist`. |
| `/api/onboarding/config` | `POST` | Global Tool Setup | Updates `gemini_api_key`, `genai_model_flash`, `genai_model_pro`, `transport_mode`, and `waha_base_url`, persisting to `.env` + SQLite `hive_config.settings_json`. |
| `/api/onboarding/test-gemini` | `POST` | Global Tool Setup | Validates `GEMINI_API_KEY`, updates `.env` + SQLite `hive_config.settings_json`, and returns live round-trip latency. |
| `/api/onboarding/whatsapp/{scout_id}/connect` | `POST` | Global Tool Setup | Starts/restarts a dedicated WAHA session for a Scout, returns a base64 QR code (`qr_data_url`) or connected status, and updates `scouts.persona_json` + `identity_triads`. |
| `/api/onboarding/whatsapp/{scout_id}/disconnect` | `POST` | Global Tool Setup | Disconnects a Scout's WAHA session and clears `connectedWaNumber`. |
| `/api/onboarding/fast-track-squad` | `POST` | Global Tool Setup | Alias for `/api/onboarding/fast-track-standby`; promotes Scouts to `STANDBY_READY` so a minimum surgical squad of 3 is ready. |
| `/api/gardens` | `GET` / `POST` | Per-Garden Setup | Lists or creates operational Gardens in SQLite `gardens`, creating the initial `MissionRecord` and logging `GARDEN_CREATED`. |
| `/api/onboarding/test-target` (`/api/onboarding/test-lu`) | `POST` | Per-Garden Handshake | Sends a pre-flight probe message from a chosen Scout to a Garden's target number, records the `MissionRecord` + `TurnRecord` in SQLite, and returns `inbound_reply` (`response_received`) and `rtt_ms` (`raw_rtt_ms`). |
| `/api/onboarding/reset` | `POST` | Global Tool Setup | Recalibrates the surgical hive (`_calibrate_surgical_hive`) and resets tool setup state. |
| `/api/hive/reset-zero` | `POST` | Colony State (`Settings`) | Clears all Scouts, Missions, Turns, and Work Logs so the colony starts from a clean Zero State (`0 Scouts`, `0 Turns`). |
| `/api/hive/reset-surgical` | `POST` | Colony State (`Settings`) | Seeds the 8-Scout surgical demo colony and 5 verified Sandbox turns (`_calibrate_surgical_hive`). |

---

## 6. Operational Guardrails & Anti-Regression Rules

1. **Always Use `-latest` Rolling Model Aliases (Never Pin Legacy `2.x` Models)**:
   - Default Scout model is `gemini-flash-latest` (or `gemini-3.8-flash`), default Queen model is `gemini-pro-latest` (or `gemini-3.1-pro-preview`), and default Warmup model is `gemini-flash-lite-latest` (or `gemini-3.5-flash-lite`).
   - `GenAIGateway.resolve_model()` in [`agents_swarm/genai_client.py`](agents_swarm/genai_client.py) automatically upgrades any `gemini-1.*`, `gemini-2.*`, or `"latest"` identifier to `-latest`.
2. **Google AI Studio (`AQ.*` / `AIzaSy.*`) vs. Vertex AI Routing**:
   - Whenever a `GEMINI_API_KEY` is provided in Tool Setup or Settings, `cfg.genai_use_enterprise = False` (`vertexai=False`) is enforced and `cfg.ai_provider` is promoted from `local_simulation` to `gemini_studio`.
3. **Shared `GenAIGateway` & Client Cache Invalidation**:
   - `QueenController` and `ScoutAgentRuntime` share a unified `GenAIGateway` instance in [`agents_swarm/server/app.py`](agents_swarm/server/app.py), and `_invalidate_genai_clients()` clears `_client` across all runtimes whenever credentials or models change.
4. **Dual-Port WhatsApp QR Dashboard (`:3000` & `:3001`)**:
   - [`whatsapp_bridge/server.mjs`](whatsapp_bridge/server.mjs) listens on both `http://localhost:3001` and `http://localhost:3000` and serves a visual HTML QR Code pairing dashboard at `/`.
