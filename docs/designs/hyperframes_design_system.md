# Agents Swarm — Design System & Spatial Pixel Art Architecture (`DESIGN.md`)

This document consolidates the visual, architectural, and interactive specification for **Agents Swarm**, combining the warm-paper minimalist desktop shell (inspired by **HyperFrames**) with a live **60fps Pixel Art** spatial ecosystem (inspired by **Stardew Valley**, **Pixel Agents**, and **SimAnt**).

---

## 1. Non-Negotiable Product Principles

1. **Official Identity (`Agents Swarm`)**:
   - The product is named exclusively **Agents Swarm** (never use `"Swarm Audit"` in any UI header, title, or metadata).
2. **100% English Interface & Organic Colony Vocabulary**:
   - The entire interface is in English and uses the canonical Hive/Swarm vocabulary: **Hive**, **Queen's Chamber**, **Swarm**, **Incubator**, **Wax Cocoon**, **Sandbox Warmup**, **Adult Recovery & Renewal**, **Gardens**, **Sandbox**, **Field Journal**, and **Scout**.
   - No raw infrastructure jargon, hashes, or technical IDs (`wa_id`, `ASN /24`, `SQLite WAL`, `PID`) appear on screen.
3. **Permanent Zero-Emoji Rule**:
   - Unicode emojis are strictly prohibited across the entire application.
   - Every icon is either a custom SVG vector glyph ([`FrameyCursor.tsx`](file:///Users/hugosoares/GitHub/swarm2audit/frontend/src/components/FrameyCursor.tsx)) or a native HTML5 Canvas 2D Pixel Art sprite ([`PixelHiveCanvas.tsx`](file:///Users/hugosoares/GitHub/swarm2audit/frontend/src/components/PixelHiveCanvas.tsx)).
4. **Neutral Platform Shell vs. Operational Gardens**:
   - The core platform (**Hive**, **Queen's Chamber**, **Swarm**, **Incubator**) is 100% brand-neutral.
   - Channel-specific operational targets (such as the `@magazineluiza` 5-stage WhatsApp journey inside **Sandbox**) live strictly inside their respective **Garden** entry.

---

## 2. Information Architecture & Left Sidebar Navigation

Navigation happens **exclusively in the left sidebar (`248px`)**, organized into **2 Macro Menus** (**Hive** and **Gardens**).

```mermaid
flowchart LR
  Sidebar["Left Sidebar (248px)"]
  Sidebar --> MacroHive["1. HIVE (Macro Menu)"]
  Sidebar --> MacroGardens["2. GARDENS (Macro Menu + '+' Button)"]

  MacroHive --> QueenRoom["Queen's Chamber (Mission Control + Hive Kanban)"]
  MacroHive --> SwarmView["Swarm (Active & Standby Scouts + Field Journal)"]
  MacroHive --> IncubatorView["Incubator (3-Phase Kanban + Checklists + Adult Renewal)"]

  MacroGardens --> SandboxGarden["Sandbox (WhatsApp Journey + Field Journal)"]
  MacroGardens --> CustomGardens["User-Created Gardens"]
  MacroGardens --> NewGardenBtn["+ New Garden (Append State)"]
```

### 2.1. Macro Menu 1: `HIVE`

- **`Queen's Chamber` *(Home / Mission Control)***:
  - **Top Grid (2 Columns)**:
    - **Left (`Queen's Throne · Field Coordination`)**: [`ComputerUseBanner`](file:///Users/hugosoares/GitHub/swarm2audit/frontend/src/components/FrameyCursor.tsx) + `QueenBannerPixelCanvas` (`360×132px`) showing the Queen Bee on her honeycomb throne coordinating field scouts (`Maya`, `Bia`). *Note: the shortcut buttons to Swarm and Incubator were removed from the bottom of this column so navigation stays exclusively in the sidebar.*
    - **Right (`Active Gardens`)**: Lists active gardens with a **`+ New Garden`** header chip, clickable garden cards, and a **`+ Plant New Garden`** button.
  - **Bottom Full-Width Section (`Hive Orchestration · Queen's Dispatch Board`)**:
    - A **4-Column Kanban Board** orchestrated by the Queen:
      1. **`1. Incubating & Warmup`** (`INCUBATING`, `SANDBOX_MATURING`) — Action: `Promote to Standby →`
      2. **`2. Standby Pool`** (`STANDBY_READY`) — Action: `Dispatch to Garden →`
      3. **`3. Active in Garden`** (`ACTIVE_EXTERNAL`) — Displays live Human Jitter tag (`READING`, `THINKING...`, `COMPOSING▋`) and assigned stage — Action: `Send to Recovery →`
      4. **`4. Recovery & Renewal`** (`QUARANTINED`) — Action: `Restore to Standby →`

- **`Swarm` *(Operational Scouts & Field Journal)***:
  - **Top Section (Scout Cards)**: Displays all active and standby scouts (`ACTIVE_EXTERNAL` and `STANDBY_READY`). Each card preserves its live Pixel Art `BeeHabitatMiniCanvas`, role, age (`Adult · Day X`), current stage, and a **`Send to Incubator Renewal →`** action so adult scouts can return to the Incubator when needed.
  - **Bottom Section (`Field Journal · Live Scout Status Log`)**: A chronological field diary showing each scout's live status badge (`READING`, `THINKING...`, `COMPOSING▋`, `STANDBY`), assigned stage, latest field observation, and timestamp.

- **`Incubator` *(3-Phase Kanban with Checklists & Adult Renewal)***:
  - Header includes **`+ Incubate Scout`** to spawn a new scout in a wax cocoon with name and temperament (`Curious Explorer`, `Direct Buyer`, `Detail Auditor`, `Coupon Hunter`).
  - **3-Phase Kanban Board (Left to Right)**:
    Every card inside the Kanban preserves the existing `BeeHabitatMiniCanvas` Pixel Art diorama and adds an interactive **Phase Checklist** (`[x]` / `[ ]`):
    1. **`Phase 1 · Identity & Cocoon` (`INCUBATING`)**:
       - Checklist:
         - `[x] Credential & Number Assignment`
         - `[x] Isolated Proxy & Route Binding`
         - `[ ] Persona & Temperament Calibration`
       - Action: `Advance to Warmup →`
    2. **`Phase 2 · Sandbox Warmup` (`SANDBOX_MATURING`)**:
       - Checklist:
         - `[x] Natural P2P Text Exchange`
         - `[x] Voice Note & Human Jitter Cadence`
         - `[ ] Standby Readiness Verification`
       - Action: `Graduate to Swarm →`
    3. **`Phase 3 · Adult Recovery & Renewal` (`QUARANTINED`)**:
       - Dedicated to **adult scouts** (`Adult · Day X`) returning from missions to rest, recover thermally, and renew credentials/tokens before returning to the Swarm:
         - `[x] Thermal Cooldown & Cadence Reset`
         - `[x] Adult Credential & Token Renewal`
         - `[ ] Route Health Re-verification`
       - Action: `Return to Swarm →`

### 2.2. Macro Menu 2: `GARDENS` (with `+` Append State)

- **`Sandbox` *(Default Operational Garden)***:
  - **Top**: Mode selector (`In Mission` vs. `Warmup`), stage filter pills (`1. Discovery` .. `5. Tracking`), and the **Stardew Valley Pixel Art `GardenInteractivePixelCanvas`**.
  - **Middle (Selected Flower Stage Card)**: Clicking any flower bed on the Pixel Art canvas or stage pill displays the stage summary and the discovered conversation turns between the **Scout** and `@magazineluiza`.
  - **Bottom (`Field Journal · Mission Status & Collected Findings`)**:
    - A structured field log showing every scout in the garden, their assigned stage (`1. Product Discovery`, `2. Bag Review`, `3. Identification`, `4. Delivery & Payment`, `5. Order & Tracking`), their **Mission Status Badge** (`STAGE MAPPED`, `VERIFYING RULES`, `COLLECTING POLLEN`, `STANDBY BACKUP`), and the concrete intelligence collected in that stage.
- **`+ New Garden` *(Append State Flow)***:
  - Single-card setup form with **Garden Name**, **Access Endpoint**, **Swarm Mission**, and **Scouts in Garden** (`3`, `5`, or `8 scouts`). Submitting appends the new garden to the `Gardens` sidebar list and opens its Pixel Art canvas immediately.
