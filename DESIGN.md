# Agents Swarm — Design System & Spatial Pixel Art Architecture (`DESIGN.md`)

This document consolidates the verified visual, architectural, and interactive specification for **Agents Swarm**, combining the warm-paper minimalist desktop shell (inspired by **HyperFrames**) with a live **60fps Pixel Art** spatial ecosystem (inspired by **Stardew Valley**, **Pixel Agents**, and **SimAnt**) backed by a 10-table SQLite WAL ledger (`data/honeycomb.sqlite3`).

---

## 1. Non-Negotiable Product Principles

1. **Official Identity (`Agents Swarm`)**:
   - The product is named exclusively **Agents Swarm** (never use `"Swarm Audit"` in any UI header, title, or metadata).
2. **100% English Interface & Organic Colony Vocabulary**:
   - The entire interface is in English and uses the canonical Hive/Swarm vocabulary: **Hive**, **Queen's Chamber**, **Swarm**, **Incubator**, **Wax Cocoon**, **Warmup**, **Adult Recovery**, **Gardens**, **Sandbox**, **Field Journal**, and **Scout**.
   - Every internal section header is concise (**maximum 2 words**) with **zero trailing periods (`.`)**.
3. **Permanent Zero-Emoji & Strict Pixel Art Agent Rule**:
   - Unicode emojis and smooth/rounded cartoon vector illustrations for agents are strictly prohibited across the entire application.
   - Every **Scout** and **Queen** representation — whether rendered on an HTML5 Canvas 2D habitat ([`PixelHiveCanvas.tsx`](frontend/src/components/PixelHiveCanvas.tsx) via `drawPixelBee` with `ctx.imageSmoothingEnabled = false`) or inside a card/journal badge ([`FrameyCursor.tsx`](frontend/src/components/FrameyCursor.tsx) via `ScoutBeeGlyph` / `QueenBeeGlyph` with `shapeRendering="crispEdges"` and `imageRendering: "pixelated"`) — must use the canonical `12×10` Pixel Art sprite (horizontal dark pixel body `#1d1c1b`, 3 honey stripes, pixelated white wings, pixel eye, reading visor, and state-specific cocoon/recovery frames).
4. **Strict Reality & SQLite Backing**:
   - Every card, toggle, Kanban transition, Garden, and log entry displayed in the UI corresponds to a verified backend mechanism and SQLite record in `data/honeycomb.sqlite3`.
5. **100% Brand-Neutral Platform & User-Configured Targets**:
   - The software contains zero hardcoded target brand names, phone numbers, or promo codes. Operators enter their own target WhatsApp number (`target_whatsapp_number`) and mission instructions (`default_mission_instructions`) in **Settings** (`Channels & Incubator`) or when creating custom **Gardens**.

---

## 2. Information Architecture & Left Sidebar Navigation

Navigation happens **exclusively in the left sidebar (`248px`)**, organized into **2 Macro Menus** (**Hive** and **Gardens**) plus the **Settings** button pinned at the bottom-left corner of the sidebar (`.hf-sidebar-bottom`). The top header (`.hf-titlebar`) contains no `Setup` or `Settings` buttons. Universal Scout Profile Inspection is available from any screen.

```mermaid
flowchart LR
  Sidebar["Left Sidebar (248px)"]
  Sidebar --> MacroHive["1. HIVE (Macro Menu)"]
  Sidebar --> MacroGardens["2. GARDENS (Macro Menu + '+' Button)"]

  MacroHive --> QueenRoom["Queen's Chamber (Queen Supervision + 4-Col Kanban)"]
  MacroHive --> SwarmView["Swarm (Scout Roster + Field Journal)"]
  MacroHive --> IncubatorView["Incubator (3-Phase Kanban + Checklists + Adult Recovery)"]

  MacroGardens --> SandboxGarden["Sandbox (5-Stage Meadow + Conversation + Field Journal)"]
  MacroGardens --> CustomGardens["SQLite-Persisted Gardens"]
  MacroGardens --> NewGardenBtn["+ New Garden (POST /api/gardens)"]

  QueenRoom --> Modal["ScoutProfileModal (GET /api/scouts/{id}/profile)"]
  SwarmView --> Modal
  IncubatorView --> Modal
  SandboxGarden --> Modal
```

### 2.1. Macro Menu 1: `HIVE`

- **`Queen's Chamber` *(Home / Mission Control)***:
  - **Top Section (`Queen's Chamber` / `Queen Supervision`)**: [`PixelQueenChamberCanvas`](frontend/src/components/PixelHiveCanvas.tsx) showing the Queen Bee on her honeycomb throne with live telemetry links to active field scouts (`Maya`, `Bia`, `Luna`, `Nina`) and standby scout `Flora`. Clicking any scout on the canvas or cards opens [`ScoutProfileModal`](frontend/src/components/ScoutProfileModal.tsx).
  - **Bottom Section (`Hive Orchestration`)**:
    - A **4-Column Kanban Board** orchestrated by the Queen (`POST /api/scouts/{scout_id}/transition`), where every Scout card displays the canonical `12×10` Pixel Art `ScoutBeeGlyph` (`shapeRendering="crispEdges"`, matching `drawPixelBee` state colors, reading visor, and cocoon/recovery frames):
      1. **`Incubator`** (`INCUBATING`, `SANDBOX_MATURING`) — Action: `To Standby →`
      2. **`Standby`** (`STANDBY_READY`) — Action: `To Garden →`
      3. **`In Field`** (`ACTIVE_EXTERNAL`) — Displays live Human Jitter tag (`READING`, `THINKING...`, `COMPOSING▋`) and assigned stage — Action: `To Recovery →`
      4. **`Recovery`** (`QUARANTINED`) — Action: `To Standby →`

- **`Swarm` *(Scout Roster & Field Journal)***:
  - **Top Section (`Scout Roster`)**: Displays all active and standby scouts (`ACTIVE_EXTERNAL` and `STANDBY_READY`). Each card renders a crisp `PixelScoutPreview` (`500×112px` internal resolution matching the Garden sprite), role, age (`Day X`), current stage, a **`Profile`** button, and a **`Recovery →`** button (`POST /api/scouts/{scout_id}/transition`).
  - **Bottom Section (`Field Journal`)**: A chronological field log backed by `snapshot.recent_turns` and `snapshot.work_log` showing each scout's live status badge (`READING`, `THINKING...`, `COMPOSING▋`, `STANDBY`), assigned stage, latest SQLite turn response or log message, and real UTC timestamp (`HH:MM:SS`).

- **`Incubator` *(3-Phase Kanban with Checklists & Adult Recovery)***:
  - Header includes **`+ Incubate`** (`POST /api/scouts/incubate`) to spawn a new scout in a wax cocoon with **`Scout Name`** and **`Temperament`** (`Explorer`, `Direct`, `Auditor`, `Coupons`) and bind its `IdentityTriad` in SQLite.
  - **3-Phase Kanban Board (Left to Right, 2-word headers)**:
    Every card inside the Kanban renders a `PixelScoutPreview` diorama and an interactive **`Checklist`** (`PATCH /api/scouts/{scout_id}/checklist`):
    1. **`1. Wax Cocoon` (`INCUBATING`)**:
       - Checklist: `Credential Assignment`, `Route Binding`, `Profile Calibration`
       - Action: `To Warmup →`
    2. **`2. Warmup` (`SANDBOX_MATURING`)**:
       - Checklist: `Text Warmup`, `Voice Cadence`, `Standby Check`
       - Action: `To Standby →`
    3. **`3. Adult Recovery` (`QUARANTINED`)**:
       - Dedicated to **adult scouts** (`Day X`) returning from missions to cool down thermally and renew credentials before returning to `Standby`:
         - Checklist: `Thermal Cooldown`, `Credential Renewal`, `Route Check`
       - Action: `To Standby →`

### 2.2. Macro Menu 2: `GARDENS` (`GET /api/gardens` & `POST /api/gardens`)

- **`Sandbox` & Custom Gardens *(Operational Meadow + Inline `Garden Setup` Drawer)***:
  - **Header**: Shows the Garden name, access channel, target mission summary, live telemetry pills (`Garden Setup`, `Target`, `Scouts`, `Turns`), and an inline **`Garden Setup`** drawer toggle (`Configure`). Opening **`Garden Setup`** lets the operator edit the Garden's **`Target WhatsApp Number`**, **`Mission Focus`**, **`Squad Size & Human Jitter`**, and run an inline **`Pre-Flight Target Handshake Probe`** (`POST /api/onboarding/test-lu` / `POST /api/onboarding/test-target`) without leaving the Garden view.
  - **Top Left (`Garden Meadow` — `PixelGardenCanvas`)**: The Stardew Valley Pixel Art meadow with the wooden **Hive** on the left, clean green grass tiles, wooden fences, and 5 tilled-soil flower beds (`1. Discovery`, `2. Bag`, `3. Account`, `4. Delivery`, `5. Tracking`). Clicking any flying bee opens [`ScoutProfileModal`](frontend/src/components/ScoutProfileModal.tsx).
  - **Top Right (`Conversation`)**: Interactive stage conversation inspector showing the selected stage's prompt/reply transcript and live input box (`POST /api/queen/terminal`).
  - **Bottom (`Field Journal`)**:
    - Directly below the Pixel Art canvas, a structured field log showing every scout in the garden, their assigned stage (`1. Discovery` .. `5. Tracking`), their **Mission Status Badge** (`MAPPED`, `VERIFYING`, `COLLECTING`, `STANDBY`), and their latest collected response from SQLite (`snapshot.recent_turns`).
- **`+ New Garden` *(3-Section Per-Garden Setup + Pre-Flight Handshake Probe, Persisted in SQLite `gardens` Table)***:
  - **Colony Infrastructure Strip**: Compact readiness bar at the top showing global AI Engine (`Gemini Ready` / `Local Simulation`), WAHA Bridge status, and Standby/Active Scout count, with a quick `Open Tool Setup →` link if infrastructure needs attention.
  - **1. Target & Channel**: Configures `Garden Name` (e.g., `Casas Bahia — WhatsApp Sales`, `Lu do Magalu — Catalog`), `Access Channel` (`WhatsApp Live (WAHA)` / `Sandbox Simulation`), `Target WhatsApp Number (E.164)`, and `Local Dev Route Bypass`.
  - **2. Mission & 5 Flowers**: Configures `Swarm Mission & Scope` and previews the 5 conversational Flower stages (`1. Discovery` .. `5. Tracking`).
  - **3. Squad & Pre-Flight Handshake Probe**: Configures `Active Scouts` (`1–8`), `Human Jitter Scale`, and provides an inline **Pre-Flight Target Handshake Probe** (`Send 1-Turn Handshake Probe`) before clicking **`Create & Launch Garden`** (`POST /api/gardens`).

### 2.3. Universal Scout Profile Modal (`ScoutProfileModal.tsx`)

Clicking any bee across **all 4 views** (`Queen's Chamber`, `Swarm`, `Incubator`, `Gardens`) opens the universal [`ScoutProfileModal.tsx`](frontend/src/components/ScoutProfileModal.tsx) (`780px` width, `ESC` / backdrop close) powered by `GET /api/scouts/{scout_id}/profile`:

1. **Header**: Live `PixelScoutPreview` (`128×84px`), scout name & role, state badge (`In Field`, `Standby`, `Warmup`, `Cocoon`, `Recovery`), and runtime isolation pill (`ISOLATED SESSION` or `COCOON POD`).
2. **2×2 Bento Grid (2-word card titles)**:
   - **`Current Mission`**: `Garden Target`, `Assigned Stage`, `Audit Focus`, `Queen Directive`, and `Maturity` / `Thermal Heat` progress bars.
   - **`Session Runtime`**: Real cognitive & cryptographic isolation metrics from `ScoutSessionState` and `IdentityVault`:
     - `State Graph`: `LangGraph · ScoutSessionState`
     - `Session ID`: `session-{scout_id}`
     - `Vault Cipher`: `Fernet AES-128-CBC · HMAC-SHA256`
     - `Transport Mode`: `WAHA LIVE · waha:default` or `SIMULATED · waha:default`
     - `Triad Record`: `sqlite://identity_triads/{scout_id} ({N}B · Ratchet #{step})`
   - **`Identity & Model`**: `Masked WA ID`, `Proxy ASN`, `Masked IP`, `Signal Ratchet`, `LLM Engine`, and `Persona Style`.
   - **`Assigned Tools`**: Live status pills (`ACTIVE`, `WARMUP`, `STANDBY`, `LOCKED`) for `WAHA WhatsApp API`, `Human Jitter`, `Voice PTT`, `Honeycomb Ledger`, and the scout's role-specific probe.
3. **`Scout Log` (Bottom Panel)**:
   - Filter tabs (`All`, `Turns`, `State`, `Vault`) displaying real chronological records from SQLite `turns`, `work_log`, and `identity_triads`.
4. **Footer Quick-Transition Bar**:
   - Context-aware state transition buttons (`Send to Recovery →`, `Return to Standby →`, `Deploy to Field →`) wired to `POST /api/scouts/{scout_id}/transition`.

### 2.4. Settings Screen (`HiveSettingsView.tsx` — Global Colony Infrastructure Only)

Accessible **from the `Settings` button in the bottom-left corner of the left sidebar** (`.hf-sidebar-bottom`), the 5-tab Settings screen manages **only global colony infrastructure** (never per-Garden targets or missions), persisting all changes to `.env` and SQLite `hive_config.settings_json` (`GET /api/settings` & `POST /api/settings`):

1. **`Tool setup` (`0/2` .. `2/2 Ready`)**: Single-page, 2-card Global Infrastructure Checklist (`GET /api/onboarding/status`, `POST /api/onboarding/config`):
   - **Header Colony State Control**: Discreet top-right control (`Reset to Zero State` via `POST /api/hive/reset-zero` when populated, or `Load Demo Colony` via `POST /api/hive/reset-surgical` when in Zero State) to switch between a clean empty colony and the pre-populated demo ledger.
   - **`1. Colony intelligence (Gemini API)`**: Inline API key input, Flash/Pro model selectors (`gemini-flash-latest` / `gemini-pro-latest`), and `Save & Verify Key` (`POST /api/onboarding/test-gemini`) + `Use Local Simulation` fallback.
   - **`2. WhatsApp bridge & Scout QR fleet`**: WAHA endpoint URL (`http://localhost:3001`), optional WAHA API key, transport mode (`HYBRID` / `LIVE_WHATSAPP` / `SIMULATED`), `Fast-Track Squad to Standby` (`POST /api/onboarding/fast-track-squad`), and per-Scout WhatsApp QR code pairing cards (`POST /api/onboarding/whatsapp/{scout_id}/connect`).
   - Footer shortcut: **`+ Set Up a Garden →`** to jump directly to `Gardens -> + New Garden`.
2. **`AI models`**: `Provider` (`Google AI Studio`, `Google Cloud Vertex AI`, `Local Simulation`), `Service key (API Key)`, `Model` selector with live `Test connection` verification (`POST /api/settings/test-connection`), `Queen reasoning` (`genai_thinking_budget_tokens`), and `Voice & image analysis` (`multimodal_voice_image_enabled`).
3. **`WhatsApp & Incubator`**: Global WAHA bridge URL (`whatsapp_bridge_url`), `Residential route guard` (`residential_route_guard`), `Warm-up threshold` (`sandbox_min_turns`), `Operator alert webhook` (`operator_webhook_url`), and per-Scout WhatsApp session status.
4. **`Swarm & cadence`**: `Reply pacing` (`target_pacing_min_gap_s`), `Active scouts target` (`target_active_scouts`), `Max turns per mission` (`max_turns_per_mission`), `Automatic thermal cooldown` (`auto_thermal_cooldown`), and `Homeostasis tick` (`homeostasis_interval_s`).
5. **`General`**: `Scout traces` (`scout_traces`), **`Colony state & demo ledger`** (`Reset to Zero State` / `Load Demo Colony`), and `Open-source software` links.

---

## 3. Visual Tokens & Typography

### 3.1. Paper Wireframe Shell Palette (`frontend/src/styles/hive.css` & `hsnlabs PRODUCT_DESIGN.md`)

| CSS Token | Value | Usage |
| :--- | :--- | :--- |
| `--paper` | `#F3F4F1` | Matte paper application background |
| `--card` / `--bubble` | `#F8F9F6` | Secondary inset panes and Kanban columns |
| `--raised` / `--field` | `#FFFFFF` | Primary flat cards, inputs, and canvas containers |
| `--ink` | `#14181F` | Primary headings, ink borders (`1.25px`), and active labels |
| `--ink2` | `#475569` | Subtitles, descriptions, and inactive links |
| `--ink3` | `#526071` | Sidebar macro headers (`HIVE`, `GARDENS`) and metadata |
| `--line` / `--line-strong` | `#14181F` | Crisp structural wireframe outlines (`1.25px` / `1.5px` sidebar rail) |
| `--accent-fill` | `#52B4FD` | Primary CTAs (`#07090E` ink with `1.25px solid #14181F` outline) |
| `--cyan-wash` | `#D6EEFD` | Active navigation links, selected stage cards, and active tabs |
| `--honey` | `#F5B82E` / `#D97706` | Hive accents, Queen's honeycomb, and golden pollen |
| `--radius-badge` | `6px` | Status badges, tags, and compact metadata pills |
| `--radius-control` | `8px` | Buttons, segmented tabs, inputs, and sidebar links |
| `--radius-panel` | `10px` | Cards, Kanban columns, modals, drawers, and visual frames |
| Brand Mark / Shadows | `0px` / `none` | Official square brand marks stay `0px`; zero `box-shadow` and zero `backdrop-filter: blur` across all surfaces |

### 3.2. Stardew Valley Pixel Art Meadow Palette (`PixelHiveCanvas.tsx`)

| Spatial Element | Hex Colors | Visual Description |
| :--- | :--- | :--- |
| **Spring Meadow Tiles (`16×16px`)** | `#76B852`, `#6EAT4B`, `#80C25C` | Checkerboard pixel-art grass tiles with organic variation |
| **Grass Tufts & Sprouts** | `#4E8B31`, `#98D86B` | Pixel grass blades with gentle sinusoidal sway |
| **Rustic Wooden Fence** | `#9C6334`, `#5C3414`, `#B87B46` | Top and bottom wooden fence posts and rails |
| **Tilled Soil Plots (`Soil Plot`)** | `#4A2C14`, `#6E4423`, `#59351A` | Dark irrigated soil plots with furrows beneath each flower stage |
| **Wooden Apiary House (`Hive`)** | `#78350F`, `#B45309`, `#F59E0B`, `#FDE68A` | Layered wooden roof apiary on the left with glowing honey entrance |

---

## 4. 60fps Pixel Art Spatial Engine & Continuous Motion

All live agent visualizations are rendered in [`PixelHiveCanvas.tsx`](frontend/src/components/PixelHiveCanvas.tsx) using HTML5 Canvas 2D with `ctx.imageSmoothingEnabled = false`.

### 4.1. Scout State & Human Jitter Mapping

| Internal State | UI Phase / Column | Pixel Art Habitat | Floating Canvas Tags |
| :--- | :--- | :--- | :--- |
| `ACTIVE_EXTERNAL` | **`In Field`** | Flying between the Hive and the 5 flower beds with golden pollen trails | `READING` (`#0284C7`), `THINKING...` (`#D97706`), `COMPOSING▋` (`#007A53`) |
| `SANDBOX_MATURING` | **`2. Warmup`** | Warmup habitat inside the Incubator Kanban | `WARMUP` (`#007A53`) |
| `STANDBY_READY` | **`Standby`** | Perched on a golden hexagonal honeycomb cell inside the Hive | `STANDBY` (`#007A53`) |
| `INCUBATING` | **`1. Wax Cocoon`** | Inside a glowing amber wax cocoon while credentials bind | `COCOON` (`#D97706`) |
| `QUARANTINED` | **`3. Adult Recovery`** | Resting in a cool shaded recovery station while renewing credentials | `RECOVERY` (`#0284C7`) |

### 4.2. Canonical `12×10` Pixel Art Bee Sprite Specification & Anti-Regression Contract

To prevent visual divergence between the spatial canvases (`PixelGardenCanvas`, `PixelQueenChamberCanvas`, `PixelScoutPreview`) and the UI cards/journals (`Hive Orchestration` Kanban, `Field Journal`, `Settings`), **every Scout and Queen icon in the codebase must strictly implement the single canonical `12×10` Pixel Art geometry**:

| Sprite Layer | Canvas (`drawPixelBee` in `PixelHiveCanvas.tsx`) | SVG Badge (`ScoutBeeGlyph` / `QueenBeeGlyph` in `FrameyCursor.tsx`) | Hex / Palette |
| :--- | :--- | :--- | :--- |
| **Pixel Grid & Scaling** | `ctx.imageSmoothingEnabled = false`, integer `fillRect` blocks | `viewBox="0 0 32 32"`, `shapeRendering="crispEdges"`, `imageRendering: "pixelated"`, `<rect>` only | Integer-aligned blocks |
| **Dark Body Block** | `fillRect(-5*s, -2*s, 10*s, 5*s)` | `<rect x="6" y="13" width="20" height="10" />` | `#1d1c1b` |
| **3 Vertical Honey Stripes** | `fillRect(-4*s, ...)`, `fillRect(-1*s, ...)`, `fillRect(2*s, ...)` | `x="8"`, `x="14"`, `x="20"`, `y="14"`, `height="8"` | `#fbbf24` (active/standby), `#fcd34d` (`INCUBATING`), `#e07a5f` (`QUARANTINED`), `#f59e0b` (`Queen`) |
| **Pixelated Top Wings** | Left `(-3*s, -5*s, 3*s, 3*s)` bordered in `#1d1c1b` + Right `(0.5*s, -4.5*s, 2.5*s, 2.5*s)` | `<rect x="9" y="5" width="8" height="8" fill="#1d1c1b" />` + `<rect x="10" y="6" ... />` + `<rect x="17" y="7" ... />` | `#ffffff` (normal) or `#e1dad2` (`QUARANTINED`) |
| **Pixel Eye & Pupil** | Sclera `(3*s, -1*s, 1.5*s, 1.5*s)` + Pupil `(3.7*s, -0.6*s, 0.8*s, 0.8*s)` | `<rect x="22" y="15" width="3" height="3" />` + `<rect x="23" y="16" width="2" height="2" />` | `#ffffff` / `#1d1c1b` |
| **Human Jitter Reading Visor** | `opts.jitter === "reading"` (`fillRect(2.5*s, -1.3*s, 2.3*s, 1.7*s)`) | `jitter === "reading"` (`<rect x="21" y="14" width="5" height="4" />`) | `rgba(14, 165, 233, 0.88)` |
| **Front Pixel Antenna** | Stem `(3.5*s, -3*s)` + Tip `(4.3*s, -3.6*s)` | `<rect x="23" y="11" width="2" height="3" />` + `<rect x="25" y="9" width="2" height="2" />` | `#1d1c1b` |
| **Golden Pollen Basket** | `opts.carryingPollen` (`-2.2*s, 2.6*s`) | `carryingPollen` (`<rect x="12" y="22" width="5" height="4" />` + inner `#fef08a`) | `#fbbf24` / `#fef08a` |
| **State Enclosures** | Wax cocoon (`INCUBATING`) / Terracotta dome (`QUARANTINED`) | Pixelated amber frame (`#d97706`) / Dashed terracotta frame (`#c84b31`) | `rgba(245, 158, 11, 0.22)` / `rgba(200, 75, 49, 0.14)` |

#### Strict Forbidden Patterns (Zero-Tolerance Anti-Regression Rules)
1. **No Smooth Cartoon Vectors for Agents**: Never use `<ellipse>`, `<circle>`, or curved `<path>` elements inside `ScoutBeeGlyph`, `QueenBeeGlyph`, or `FrameyGlyph`. All agent sprites must be built exclusively from axis-aligned `<rect>` pixel blocks.
2. **No Anti-Aliased Blurring**: Every SVG agent sprite must declare `shapeRendering="crispEdges"` and `style={{ imageRendering: "pixelated" }}`. Every `<canvas>` agent renderer must set `ctx.imageSmoothingEnabled = false`.
3. **No Disconnected State Badges**: Whenever `<ScoutBeeGlyph />` is rendered for a specific `bee` instance (e.g., in `Hive Orchestration` Kanban cards or `Field Journal` rows), it **must** receive `state={bee.state}`, `jitter={bee.jitter}`, and `carryingPollen={bee.carryingPollen}` so its visual state matches the canvas sprite in real time.
4. **No Global Colony Status / Reset Banner in Workspace Stage**: Never render a full-width global colony status strip (`Operational Colony Active` / `Colony in Zero State`) or inline `Reset to Zero State` / `Load Demo Colony` buttons inside the main workspace views (`HiveWorkspace.tsx`). Each screen starts directly at its clean `.hf-page-header`, and all colony reset/demo ledger actions live **exclusively** inside `Settings` (`HiveSettingsView.tsx`).
5. **Automated CI Guardrail**: The tests `test_pixel_art_agent_sprite_parity_and_design_guardrail` and `test_workspace_header_cleanliness_and_settings_exclusive_colony_reset_guardrail` in [`tests/test_e2e_hive_api.py`](tests/test_e2e_hive_api.py) statically and dynamically verify these rules on every test run.

---

## 5. Reference Files in the Repository

- [`frontend/src/components/HiveWorkspace.tsx`](frontend/src/components/HiveWorkspace.tsx) — Main workspace shell with the 2 Macro Menus (`Hive` and `Gardens`), Queen's Orchestration Kanban, Swarm Field Journal, 3-Phase Incubator Kanban with Checklists, and Garden Field Journal.
- [`frontend/src/components/ScoutProfileModal.tsx`](frontend/src/components/ScoutProfileModal.tsx) — Universal Scout Profile Modal displaying live `Current Mission`, `Session Runtime`, `Identity & Model`, `Assigned Tools`, and `Scout Log`.
- [`frontend/src/components/HiveSettingsView.tsx`](frontend/src/components/HiveSettingsView.tsx) — 5-tab Settings screen (`Tool setup`, `AI models`, `WhatsApp & Incubator`, `Swarm & cadence`, `General`) wired to `/api/onboarding/*`, `/api/settings`, `/api/settings/test-connection`, and `/api/whatsapp/session`.
- [`frontend/src/components/PixelHiveCanvas.tsx`](frontend/src/components/PixelHiveCanvas.tsx) — HTML5 Canvas 2D Pixel Art engine (`PixelGardenCanvas`, `PixelQueenChamberCanvas`, `PixelScoutPreview`).
- [`frontend/src/components/FrameyCursor.tsx`](frontend/src/components/FrameyCursor.tsx) — Crisp `12×10` Pixel Art agent badges (`ScoutBeeGlyph` with `shapeRendering="crispEdges"` matching `drawPixelBee`) and custom structural glyphs (`HoneycombHiveGlyph`, `BotanicalFlowerGlyph`).
- [`frontend/src/styles/hive.css`](frontend/src/styles/hive.css) — CSS tokens, `@font-face` declarations, and layout styles.
