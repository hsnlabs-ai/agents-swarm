# Multi-Garden Goal-Driven Campaign Orchestrator & Self-Healing Stage Telemetry

**Status**: Reviewed & Approved by Goldfish Swarm (7/7 Auditors) — Ready for Implementation  
**Author**: Antigravity (EGM Architecture Team)  
**Last Updated**: 2026-11-03  
**Target Repository**: `agents-swarm` (`agents_swarm/models.py`, `agents_swarm/honeycomb/ledger.py`, `agents_swarm/queen/controller.py`, `agents_swarm/server/app.py`, `frontend/src/components/PixelHiveCanvas.tsx`, `frontend/src/components/HiveWorkspace.tsx`)

---

## 1. Overview

`Agents Swarm` deploys autonomous WhatsApp Scout agents orchestrated by a LangGraph `QueenController` to map commercial conversational AI targets ("Gardens") across five canonical e-commerce stages ("Flowers": `1. Discovery`, `2. Bag`, `3. Account`, `4. Delivery`, and `5. Tracking`). Each Flower requires a two-step cross-Scout consensus (`1/2 Pioneer` discovery followed by `2/2 Verifier` confirmation from a second distinct Scout) to reach `100%` mission completion (`5/5` validated stages).

Currently, the autonomous campaign daemon in `QueenController` (`agents_swarm/queen/controller.py`) operates as a single-target, fixed-wave burst loop (`_campaign_max_waves = 60`, ~45 minutes) bound exclusively to `self._campaign_target_id` (defaulting to Lu do Magalu `551135089999`). Once the 60-wave counter is exhausted or the plateau detector triggers (`_campaign_plateau_waves >= 8`), the daemon sets `_campaign_running = False` and terminates until an operator manually restarts it. Active peer gardens registered in SQLite (`gardens` table)—such as **O Boticário** (`554188029608`, currently at `20%`) and **Lojas Renner** (`555139214004`, currently at `0%`)—are never scheduled by the daemon, and manual stage probes (`POST /api/gardens/{garden_id}/stage-probe`) hardcode persistence into `garden_id="sandbox"` instead of updating the target garden record.

This document specifies the **Multi-Garden Goal-Driven Campaign Orchestrator**: an architectural upgrade to `GardenRecord`, `HoneycombLedger`, `QueenController`, FastAPI stage-probe endpoints, and `HiveWorkspace.tsx` that transforms the swarm from a single-target 60-wave timer into a continuous, goal-driven multi-garden scheduler that self-organizes retries across all incomplete gardens until every active garden reaches `5/5` (`100%`) validated stages.

### 1.1 Glossary & Domain Terminology

| Term / Acronym | Definition | Codebase Representation |
| :--- | :--- | :--- |
| **Garden** | A target commercial WhatsApp conversational agent under evaluation (e.g., Lu do Magalu, O Boticário, Lojas Renner). | `GardenRecord` in [`agents_swarm/models.py:458-469`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/models.py#L458-L469) (`gardens` table in SQLite). |
| **Garden Target ID** | The E.164 WhatsApp number (digits only or `+` prefixed) or `"sandbox"` identifier for a Garden. | `GardenRecord.garden_target_id` (e.g., `"551135089999"`, `"554188029608"`, `"555139214004"`). |
| **Flower (Stage)** | One of the 5 canonical conversational stages of an e-commerce journey: `product-discovery` / `front-1-surface` (`1. Discovery`), `bag-review` / `front-2-routing` (`2. Bag`), `identification` / `front-4-state-auth` (`3. Account`), `delivery-payment` / `front-3-fanout` (`4. Delivery`), and `order-confirmation` / `front-5-stress` (`5. Tracking`). | JSON objects inside `GardenRecord.stages_json` and `PixelGardenFlower` in [`PixelHiveCanvas.tsx:6-31`](file:///Users/hugosoares/GitHub/agents-swarm/frontend/src/components/PixelHiveCanvas.tsx#L6-L31). |
| **ExplorationFrontId** | Enum mapping each of the 5 Flowers to a work-stealing exploration front (`FRONT_1_SURFACE`, `FRONT_2_ROUTING`, `FRONT_3_FANOUT`, `FRONT_4_STATE_AUTH`, `FRONT_5_STRESS`). | `ExplorationFrontId` in [`agents_swarm/models.py:150-157`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/models.py#L150-L157). |
| **ScoutTaskType** | Enum defining the tactical purpose of a queued task: `PIONEER_PROBE` (`1/2` initial probe), `VERIFY_HYPOTHESIS` (`2/2` peer verification), `BRANCH_HANDOFF` (counterfactual retry with rotated arm), and `AUTH_GATE_HANDOFF` (auth barrier probe). | `ScoutTaskType` in [`agents_swarm/models.py:159-166`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/models.py#L159-L166). |
| **1/2 Pioneer (`PROBING_1_2`)** | First exploration pass on a Flower by a Scout (`ScoutTaskType.PIONEER_PROBE`), establishing initial evidence (`len(verifiedScouts) == 1` or `len(boundaryConfirmations) == 1`). | `st["resolutionState"] == "PROBING_1_2"` in `stages_json`. |
| **2/2 Verifier (`RESOLVED_*_2_2`)** | Second independent pass on the same Flower by a *different* Scout (`ScoutTaskType.VERIFY_HYPOTHESIS` or `BRANCH_HANDOFF`) confirming reproducibility. Produces `RESOLVED_OPEN_2_2` (`len(verifiedScouts) >= 2` on open flow) or `RESOLVED_BOUNDARY_2_2` (`>= 2` distinct Scouts and `>= 2` distinct Bandit arms confirming a `HARD_AUTH_GATE` / `SOFT_CONFIRMATION` boundary in `boundaryConfirmations`). | `HoneycombLedger.sync_garden_flower_from_turn` ([`ledger.py:619-668`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L619-L668)). |
| **gateState** | Diagnostic classification of the bot's reply on a turn: `OPEN_STAGE` (normal progression), `SOFT_CONFIRMATION` (menu/confirmation prompt), `HARD_AUTH_GATE` (mandatory CPF/OTP wall), `CONTEXT_RESET_EVASION` (bot deflected/reset), or `AWAITING_ASYNC_REPLY` (bridge timeout / no reply). | `gate_analysis["gate_state"]` in [`ledger.py:497`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L497). |
| **Contextual Bandit (UCB1)** | Upper Confidence Bound selector choosing among 6 tactical prompt arms (`CONSULTATIVE_GIFT`, `COMPARATIVE_TECH`, `GUEST_POLICY_RULES`, `COMPOUND_FANOUT`, `COUNTERFACTUAL_BYPASS`, `DIRECT_CATALOG`) based on empirical stage rewards. | `HoneycombLedger.select_next_bandit_strategy` ([`ledger.py:723-851`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L723-L851)). |
| **WAHA** | WhatsApp HTTP API / Baileys bridge running on `:3001` that dispatches real WhatsApp messages per Scout session (`scout_1`..`scout_5`). | `WhatsAppTransport` in `agents_swarm/bridge/whatsapp_client.py`. |

---

## 2. The Problem

A forensic code and SQLite (`data/honeycomb.sqlite`) audit identified four concrete defects preventing Scouts from continuously operating and completing missions across active gardens:

### 2.1 Root Cause 1 — Single-Target, Fixed-60-Wave Burst Loop (`agents_swarm/queen/controller.py`)
1. `QueenController.__init__` ([`controller.py:163-215`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L163-L215)) stores a single scalar `self._campaign_target_id: str = settings.target_whatsapp_number` and a single scalar counter `self._campaign_waves_completed: int = 0` bounded by `self._campaign_max_waves: int = 60`.
2. `_run_campaign_daemon` ([`controller.py:1890-1934`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1890-1934)) executes:
   ```python
   while (
       self._campaign_stop_event is not None
       and not self._campaign_stop_event.is_set()
       and self._campaign_waves_completed < self._campaign_max_waves
   ):
   ```
   At one wave every `42s–48s`, 60 waves elapse in ~45 minutes. Once `_campaign_waves_completed == 60`, the `while` loop exits, `finally:` sets `self._campaign_running = False`, and the daemon terminates until an operator manually restarts it.
3. Furthermore, `_build_queen_deep_graph` ([`controller.py:1066-1083`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1066-L1083)) and `run_campaign_step_now` ([`controller.py:1819-1859`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1819-L1859)) only inspect `self._campaign_target_id or self.settings.target_whatsapp_number`. The daemon never iterates over the other active gardens persisted in `self.ledger.list_gardens()` (**O Boticário** `554188029608` and **Lojas Renner** `555139214004`).

### 2.2 Root Cause 2 — Premature Plateau Termination & Early-Exit Task Replenishment (`agents_swarm/queen/controller.py`)
1. In `_node_evaluate_campaign_convergence` ([`controller.py:1694-1713`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1694-L1713)), convergence is computed as:
   ```python
   all_resolved = bool(total_stages >= 5 and validated_count >= total_stages)
   plateau_converged = bool(
       self._campaign_plateau_waves >= 8
       and len(meaningful_turns) >= 20
       and discovered_count >= 4
   )
   converged = bool(all_resolved or plateau_converged)
   ```
   When `plateau_converged` becomes `True` (even when `validated_count < total_stages`, i.e., mission completion < `100%`), `_run_campaign_daemon` ([`controller.py:1906-1916`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1906-L1916)) breaks out of the loop and stops the swarm.
2. In `_node_replenish_frontier_tasks` ([`controller.py:1280-1421`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1280-L1421)):
   - Line 1292 exits early (`if pending_tasks: return ...`) as soon as *any* single task is pending for the garden, leaving other unvalidated stages without tasks.
   - Line 1357 calls `select_next_bandit_strategy` without passing `exclude_arms=st.get("triedArms")`, and line 1365 always assigns `ScoutTaskType.PIONEER_PROBE` instead of escalating to `ScoutTaskType.VERIFY_HYPOTHESIS`, `ScoutTaskType.BRANCH_HANDOFF`, or `ScoutTaskType.AUTH_GATE_HANDOFF` with `delegated_by_scout_id=verified_scouts[0]`.

### 2.3 Root Cause 3 — Hardcoded `"sandbox"` Persistence, Un-Normalized Target Lookups & Cross-Garden Alias Contamination (`app.py` & `ledger.py`)
1. In `post_onboarding_test_lu` (`POST /api/gardens/{garden_id}/stage-probe`, [`app.py:3762-4176`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/server/app.py#L3762-L4176)):
   - Line 3774 always loads `stages = await _seed_default_sandbox_garden(reset_stages=False)` instead of reading the target garden `garden_id` from `hive_ledger.list_gardens()`.
   - Line 3916 resolves `raw_target_num = cfg.target_whatsapp_number` instead of using the target garden's `garden_target_id` / `access_channel`.
   - Lines 4145–4166 hardcode `garden_id="sandbox"`, `garden_target_id="sandbox"`, `name="Sandbox"` when calling `await hive_ledger.upsert_garden(...)`, and line 4167 immediately calls `sync_garden_flower_from_turn` with `garden_id` (causing a dual-write race condition and leaving O Boticário `garden-1775229119225`, Magalu `garden-lu-do-magalu`, and Lojas Renner `garden-lojas-renner` untouched).
2. In `HoneycombLedger._resolve_target_aliases` ([`ledger.py:2103-2111`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L2103-L2111)), `"sandbox"` is unconditionally appended to `aliases` for every `garden_target_id`. Consequently, a Scout dispatched to **O Boticário** (`554188029608`) or **Lojas Renner** (`555139214004`) can claim a task belonging to `"sandbox"`. Meanwhile, `list_scout_tasks` ([`ledger.py:1857-1900`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L1857-L1900)) queries `WHERE garden_target_id = ?` without alias normalization (`+digits` vs `digits`).
3. Multiple garden lookup sites (`sync_garden_flower_from_turn` at [`ledger.py:485`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L485), `select_next_bandit_strategy` at [`ledger.py:738`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L738), `_node_assess_goal_state` at [`controller.py:1101`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1101), `_node_mobilize_field_squad` at [`controller.py:1246`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1246), and `_node_evaluate_campaign_convergence` at [`controller.py:1595`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1595)) use raw `g.garden_target_id == garden_target_id` and fall back to `gardens[0]` (`"sandbox"`).

### 2.4 Root Cause 4 — Missing Stage Normalizer for Non-Sandbox Gardens & Missing Progress/Retry Telemetry in UI (`HiveWorkspace.tsx`)
1. In `HiveWorkspace.tsx` ([`lines 583-709`](file:///Users/hugosoares/GitHub/agents-swarm/frontend/src/components/HiveWorkspace.tsx#L583-L709)), the `snapshot.gardens` `useEffect` normalizes `validated`, `resolutionState`, `verifiedScouts`, `evidenceCount`, `lastStrategyArm`, `gateState`, and `status` (`"descoberto"` / `"sondando"` / `"explorando"`) **only** for `id === "sandbox"` (lines 583–664), while non-sandbox gardens (O Boticário, Magalu, Lojas Renner at lines 680–709) perform a raw `JSON.parse(dbGarden.stages_json) as PixelGardenFlower[]` without normalizing stage status or progress fields.
2. Operators cannot see per-garden `completion_pct` (`0%`–`100%`), `missing_summary_pt` (what is left to reach 100%), or stage-level retry diagnostics (`retryCount`, `blockerReason`, `missingRequirement`).

---

## 3. Proposed Solution

We will upgrade the swarm into a **Multi-Garden Goal-Driven Orchestrator** across four coordinated layers:

1. **Isolated Multi-Garden Task Queue, Atomic Stage Sync & Progress Model (`agents_swarm/models.py` & `agents_swarm/honeycomb/ledger.py`)**:
   - Add `mission_progress: dict[str, Any] = Field(default_factory=dict)` to `GardenRecord` (`models.py:458-469`) and populate it automatically inside `HoneycombLedger._row_to_garden` (`ledger.py:2857-2867`) via `HoneycombLedger.compute_garden_mission_progress(garden)`.
   - Fix `HoneycombLedger._resolve_target_aliases(garden_target_id)` so non-sandbox gardens only match their own normalized E.164 variants (`clean`, `digits`, `+{digits}`), and update `list_scout_tasks` to filter via `WHERE garden_target_id IN (...)` using those aliases.
   - Add `HoneycombLedger.find_garden_by_target(gardens, identifier) -> GardenRecord | None` matching by `garden_id` or normalized digits without falling back to `gardens[0]` for non-sandbox targets.
   - Protect `sync_garden_flower_from_turn` with `self._write_lock` across the entire read-modify-write cycle and record `retryCount`, `blockerReason`, and `missingRequirement` on each stage in `stages_json`.
   - Enforce cross-Scout `2/2` pairing in `claim_next_scout_task`: when claiming `VERIFY_HYPOTHESIS`, `BRANCH_HANDOFF`, or `AUTH_GATE_HANDOFF`, require `delegated_by_scout_id IS NULL OR delegated_by_scout_id != scout_id` in the primary query when `>= 2` Scouts exist.

2. **Multi-Garden Continuous Daemon, Unified Node-3 Replenishment & Self-Healing (`agents_swarm/queen/controller.py`)**:
   - Upgrade `_run_campaign_daemon` to cycle deterministically across all incomplete active gardens (sorted by `(completion_pct ASC, created_at ASC, garden_id ASC)` and advancing via `self._last_probed_garden_id`), calling `await self.run_campaign_step_now(next_garden.garden_target_id)` on each tick without stopping at 60 waves.
   - Upgrade Node 3 (`_node_replenish_frontier_tasks`) to support all 10 stage ID aliases (`product-discovery`..`order-confirmation` and `front-1-surface`..`front-5-stress`), replenish every unvalidated stage whose `ExplorationFrontId` lacks an active task (or replace stale `PENDING` tasks when `force_rotate_stalled=True`), pass `exclude_arms=tried_arms[-3:]` to `select_next_bandit_strategy`, and assign `ScoutTaskType.VERIFY_HYPOTHESIS` / `BRANCH_HANDOFF` / `AUTH_GATE_HANDOFF` with `delegated_by_scout_id`.
   - In Node 2 (`_node_mobilize_field_squad`), respect metabolic heat limits (`float(sc.heat_score or 0.0) < self.settings.scout_heat_cooldown_threshold`) so cooling Scouts are not prematurely forced into `ACTIVE_EXTERNAL`.
   - In Node 5 (`_node_evaluate_campaign_convergence`), track per-garden `(last_epistemic_sig, plateau_waves, consecutive_unreachable_waves, cooldown_until_epoch)` in `self._garden_runtime_stats[target_id]`. Remove `plateau_converged` as a stop condition; instead, when `g_stats["plateau_waves"] >= 2` on an incomplete garden, trigger `_self_heal_stalled_garden_stages` (updating `retryCount` and `blockerReason`, resetting `g_stats["plateau_waves"] = 0`, and replenishing with `force_rotate_stalled=True`).

3. **Target-Accurate Stage Probe & Auto-Start on Garden Creation (`agents_swarm/server/app.py`)**:
   - Fix `POST /api/gardens/{garden_id}/stage-probe` (`post_onboarding_test_lu`) to resolve the target `GardenRecord` via `find_garden_by_target`, dispatch to its E.164 WhatsApp number without mutating global `cfg.target_whatsapp_number`, and delegate stage persistence exclusively to `await hive_ledger.sync_garden_flower_from_turn(...)` (eliminating the duplicate `upsert_garden` clobber).
   - Update `POST /api/gardens` (`post_create_garden`) to call `await hive_ledger.seed_default_exploration_tasks(target_id, garden_name=clean_name)` and start `hive_queen.start_autonomous_campaign(garden_target_id=target_id)` if not already running.

4. **Unified Flower Normalizer & Goal-Oriented Progress UI (`PixelHiveCanvas.tsx` & `HiveWorkspace.tsx`)**:
   - Unify the `stages_json -> PixelGardenFlower[]` normalizer in `HiveWorkspace.tsx` (`lines 583-709`) so all gardens (not just `"sandbox"`) hydrate `status`, `validated`, `resolutionState`, `retryCount`, `blockerReason`, `missingRequirement`, and `missionProgress`.
   - Render per-garden `completion_pct` (`0%`–`100%`), `missing_summary_pt`, and stage-level retry/blocker telemetry in the Garden Selector tabs, Garden Mission Goal Banner, and Flower cards.

---

## 4. Goals

- **G1 (Multi-Garden Continuous Execution)**: Cycle automatically across all incomplete gardens (`validated_count < 5`) in `gardens` (including Lu do Magalu `551135089999`, O Boticário `554188029608`, and Lojas Renner `555139214004`) until each reaches `5/5` (`100%`) validated stages or is paused by the operator.
- **G2 (Self-Healing Stage Retry over Premature Halt)**: Remove `plateau_converged` as a campaign stop condition when `validated_count < 5`. Trigger automatic strategy arm rotation and cross-Scout task replacement whenever a garden stalls for `>= 2` consecutive waves.
- **G3 (Strict Per-Garden Isolation & Concurrency Safety)**: Eliminate hardcoded `"sandbox"` writes in `/api/gardens/{garden_id}/stage-probe`, remove `"sandbox"` from `_resolve_target_aliases` for real E.164 targets, and serialize `stages_json` updates under `HoneycombLedger._write_lock`.
- **G4 (Transparent Mission Progress & Missing-Work Telemetry)**: Expose deterministic `completion_pct`, `missing_summary_pt`, per-stage `retryCount`, and `blockerReason` in `GardenRecord.mission_progress`, `/api/queen/campaign` (and `/api/queen/campaign/status`), and `HiveWorkspace.tsx`.

---

## 5. Non-Goals

- **NG1**: Adding new SQLite tables or external message brokers (Redis/Celery). All per-stage retry and progress state fits cleanly inside existing `gardens.stages_json` and `scout_tasks`.
- **NG2**: Modifying the Node.js Baileys/WAHA bridge (`whatsapp_bridge/server.js`) protocol or Signal ratcheting logic.
- **NG3**: Bypassing real merchant authentication barriers using unauthorized external credentials; when a stage has a strict `HARD_AUTH_GATE`, Scouts validate the boundary via two independent arms/Scouts (`RESOLVED_BOUNDARY_2_2`) per the 2/2 consensus protocol.

---

## 6. Open Questions

| # | Question | Resolution / Default Decision |
| :--- | :--- | :--- |
| **Q1** | In what order should `_select_next_campaign_garden` rotate across multiple incomplete gardens? | **Resolved**: Sort incomplete gardens deterministically by `(completion_pct ASC, created_at ASC, garden_id ASC)` and advance past `self._last_probed_garden_id` on each wave so every active brand garden receives a fair turn every cycle even when the incomplete set shrinks. |
| **Q2** | What prevents an infinite loop if a target WhatsApp number is permanently offline (0 responses after many attempts)? | **Resolved**: Track per-garden `consecutive_unreachable_waves` in `QueenController._garden_runtime_stats[target_id]`. If a garden returns `AWAITING_ASYNC_REPLY` (bridge timeout) for `12` consecutive waves on that garden, set `cooldown_until_epoch = time.time() + 900.0` (`15 minutes`), reset `consecutive_unreachable_waves = 0`, and log `GARDEN_UNREACHABLE_COOLDOWN` while continuing to probe all other active gardens. |

---

## 7. Critical User Journeys (CUJs)

### 7.1 CUJ 1 — Autonomous Multi-Garden Completion (Renner, Boticário, Magalu)
1. Operator opens `Agents Swarm` (`HiveWorkspace.tsx`). Three active brand gardens exist: **Lojas Renner** (`0%`), **O Boticário** (`20%`), and **Lu do Magalu** (`40%`).
2. In Wave $k$, `_select_next_campaign_garden` selects **Lojas Renner** (`0%`), `_node_replenish_frontier_tasks` ensures tasks exist for all 5 Flowers of `555139214004`, and `_node_execute_squad_wave` dispatches available Scouts (`scout_1`, `scout_2`, `scout_3`).
3. In Wave $k+1$ (~45s later), the daemon rotates to **O Boticário** (`20%`), dispatching Scouts to complete `2/2 Verifier` (`VERIFY_HYPOTHESIS`) on `1. Discovery` and `1/2 Pioneer` (`PIONEER_PROBE`) on `2. Bag`, `3. Account`, `4. Delivery`, and `5. Tracking`.
4. In Wave $k+2$, the daemon rotates to **Lu do Magalu** (`40%`), focusing exclusively on its 3 remaining unvalidated stages (`2. Bag`, `4. Delivery`, `5. Tracking`).

### 7.2 CUJ 2 — Automatic Self-Healing When a Stage Stalls (`plateau_waves >= 2`)
1. During **O Boticário** exploration, Flower `3. Account` (`identification`) hits a `SOFT_CONFIRMATION` menu loop using `CONSULTATIVE_GIFT` on `scout_1`.
2. `sync_garden_flower_from_turn` records `status = "sondando"`, `retryCount = 1`, `blockerReason = "Gate SOFT_CONFIRMATION no braço CONSULTATIVE_GIFT — rotacionando estratégia UCB1"`.
3. After `2` consecutive waves without epistemic advancement on O Boticário (`g_stats["plateau_waves"] >= 2`), `_self_heal_stalled_garden_stages` resets `plateau_waves = 0`, marks stalled stages with updated `retryCount`, and invokes `_node_replenish_frontier_tasks(..., force_rotate_stalled=True)`, replacing any stale `PENDING` task with a `BRANCH_HANDOFF` task using `GUEST_POLICY_RULES` for `scout_2`.
4. The UI card for `3. Account` displays: `Retentativas: #2 · Último Braço: GUEST_POLICY_RULES` until `2/2` consensus is achieved (`RESOLVED_OPEN_2_2` or `RESOLVED_BOUNDARY_2_2`).

### 7.3 CUJ 3 — Manual Stage Probe on Any Selected Garden
1. Operator selects **O Boticário** in the UI and clicks **"Sondar Etapa"** on Flower `2. Bag`.
2. `POST /api/gardens/garden-1775229119225/stage-probe` resolves O Boticário's `GardenRecord` (`garden_target_id="554188029608"`), dispatches the probe to `+55 41 8802-9608`, and delegates stage persistence to `sync_garden_flower_from_turn(garden_target_id="554188029608", ...)` without touching `"sandbox"`.

---

## 8. Technical Plan / Architecture

### 8.1 Multi-Garden Goal-Driven Control Flow

The orchestrator coordinates four runtime stages on every daemon tick (`42s–48s` jitter):
1. **Garden Discovery & Progress Calculation**: Loads all gardens from `HoneycombLedger.list_gardens()`, computes deterministic `mission_progress` (`0%..100%`), and filters out gardens that are `100%` complete or in a 15-minute unreachable cooldown.
2. **Deterministic Round-Robin Selection**: `_select_next_campaign_garden()` sorts incomplete gardens by `(completion_pct ASC, created_at ASC, garden_id ASC)` and selects the next garden after `self._last_probed_garden_id`.
3. **5-Node LangGraph Wave (`run_campaign_step_now`)**: Executes `_node_assess_goal_state -> _node_mobilize_field_squad -> _node_replenish_frontier_tasks -> _node_execute_squad_wave -> _node_evaluate_campaign_convergence` scoped to the selected `garden_target_id`.
4. **Stage Self-Healing (`plateau_waves >= 2`)**: When a garden's epistemic signature `(discovered_count, validated_count, resolved_open_or_boundary)` does not advance for `2` consecutive waves on that garden, `_self_heal_stalled_garden_stages` increments `retryCount`, rotates the UCB1 strategy arm (`exclude_arms=triedArms[-3:]`), and replaces stale `PENDING` tasks with `BRANCH_HANDOFF` / `AUTH_GATE_HANDOFF` tasks for peer Scouts.

```mermaid
flowchart TD
    Start["Daemon Tick (Every 42s-48s Jitter)"] --> LoadGardens["Load gardens from HoneycombLedger.list_gardens()"]
    LoadGardens --> ComputeProg["Compute per-garden mission_progress (0%..100%)"]
    ComputeProg --> CheckAllDone{"Any incomplete garden outside cooldown?"}
    CheckAllDone -- "No (All 100% or Cooldown)" --> IdleWait["Update status ('ALL_MISSIONS_COMPLETED' or 'COOLDOWN_WAIT'), sleep 30s-60s & re-check"]
    CheckAllDone -- "Yes" --> PickGarden["Round-Robin select next incomplete Garden (sorted by completion_pct ASC)"]
    PickGarden --> RunWave["Execute run_campaign_step_now(next_garden.garden_target_id)"]
    RunWave --> EvalConv["Node 5: _node_evaluate_campaign_convergence (per-garden g_stats)"]
    EvalConv --> StalledCheck{"g_stats['plateau_waves'] >= 2 and not converged?"}
    StalledCheck -- "Yes" --> SelfHeal["_self_heal_stalled_garden_stages: Rotate UCB1 Arm + Replace Stale Tasks (BRANCH_HANDOFF) + Reset plateau_waves=0"]
    StalledCheck -- "No" --> NextTick["Refresh _gardens_progress_cache & await next jittered tick"]
    SelfHeal --> NextTick
```

### 8.2 Mission Progress Calculation Formula

Each garden has $N = 5$ canonical Flowers (`product-discovery` / `front-1-surface`, `bag-review` / `front-2-routing`, `identification` / `front-4-state-auth`, `delivery-payment` / `front-3-fanout`, `order-confirmation` / `front-5-stress`). For each stage $i \in \{1..5\}$:
- **Validated (`2/2`)**: `bool(st.get("validated")) == True` or `st.get("resolutionState") in {"RESOLVED_OPEN_2_2", "RESOLVED_BOUNDARY_2_2"}` $\implies$ weight $w_i = 1.0$ (`20%` of total mission).
- **Pioneer Discovered (`1/2`)**: Not yet validated, but `int(st.get("evidenceCount") or 0) >= 1` or `len(st.get("verifiedScouts") or []) >= 1` or `len(st.get("boundaryConfirmations") or []) >= 1` $\implies$ weight $w_i = 0.5$ (`10%` of total mission).
- **Pending / Unprobed (`0/2`)**: No meaningful evidence yet $\implies$ weight $w_i = 0.0$ (`0%`).

$$\text{completion\_pct} = \text{round}\left(\frac{\sum_{i=1}^{5} w_i}{5} \times 100\right)$$

A garden mission is **100% Complete (`is_mission_complete = True`)** if and only if **all 5 stages have $w_i = 1.0$ (`validated_count == 5`)**.

---

## 9. Alternatives Considered

| Alternative | Pros | Cons / Why Rejected |
| :--- | :--- | :--- |
| **A1: Spawn one independent `asyncio.Task` daemon per Garden running in parallel** | Parallel waves across all gardens simultaneously. | **Rejected**: All gardens share the same physical pool of 5 WhatsApp Scout sessions (`scout_1`..`scout_5`) and WAHA rate-limit/heat budgets. Running 3 uncoordinated daemons in parallel would cause Scout contention, heat spikes (`SCOUT_HEAT_HIGH`), and SQLite write lock contention. Round-robin scheduling inside a single `QueenController` daemon coordinates the shared 5-Scout pool cleanly. |
| **A2: Create a new SQLite table `garden_stage_retries` to track retry counts and blockers** | Normalized relational schema. | **Rejected (YAGNI)**: `gardens.stages_json` already stores per-stage `banditStats`, `triedArms`, `verifiedScouts`, `resolutionState`, and `gateState`, and is broadcast over WebSocket (`GARDEN_UPDATED`) and returned by `GET /api/gardens` and `GET /api/hive/snapshot`. Adding `retryCount`, `blockerReason`, and `missingRequirement` directly into each stage dictionary in `stages_json` requires zero schema migrations. |
| **A3: Increase `_campaign_max_waves` from `60` to `10000`** | One-line change. | **Rejected**: Does not fix single-target lock-in (Boticário and Renner would still never run), does not fix `plateau_converged` premature stop, and does not fix hardcoded `"sandbox"` writes in `/api/gardens/{garden_id}/stage-probe`. |

---

## 10. Non-Functional Requirements (NFRs)

1. **Anti-Ban & Metabolic Heat Safety**: Multi-garden rotation preserves the `42s–48s` human jitter between waves and respects `ScoutState.ACTIVE_EXTERNAL` heat thresholds (`heat_score < self.settings.scout_heat_cooldown_threshold`, i.e., `0.70`) inside `_node_mobilize_field_squad`.
2. **Idempotency & Concurrency Safety**: All read-modify-write updates to `gardens.stages_json` inside `sync_garden_flower_from_turn` are serialized under `HoneycombLedger._write_lock`. All stage progress, `retryCount`, `triedArms`, and `blockerReason` fields are persisted in SQLite (`gardens.stages_json` and `scout_tasks`) on every turn.
3. **Zero Cross-Garden Contamination**: A turn or stage probe executed for `garden_target_id = "554188029608"` (O Boticário) never mutates `"sandbox"` or `"551135089999"` (Magalu) records or claims their `scout_tasks`.
4. **Backward Compatibility**: All existing API endpoints (`/api/gardens`, `/api/hive/snapshot`, `/api/queen/campaign`, `/api/queen/campaign/start`, `/api/queen/campaign/stop`) remain 100% backward-compatible while adding `GardenRecord.mission_progress`, `gardens_progress` on `/api/queen/campaign`, and a `/api/queen/campaign/status` route alias.

---

## 11. Detailed Implementation Plan

### 11.1 Step 1: `agents_swarm/models.py` & `agents_swarm/honeycomb/ledger.py` — Progress Schema, Alias Isolation & Atomic Stage Sync

#### 11.1.1 Add `mission_progress` to `GardenRecord` ([`agents_swarm/models.py:458-469`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/models.py#L458-L469))
Add `mission_progress: dict[str, Any] = Field(default_factory=dict)` to `GardenRecord` so FastAPI's `response_model=list[GardenRecord]` (`GET /api/gardens`) and `HiveSnapshot` (`GET /api/hive/snapshot`) automatically serialize `mission_progress` without stripping it. Populate `mission_progress` inside `HoneycombLedger._row_to_garden` ([`ledger.py:2857-2867`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L2857-L2867)) by calling `HoneycombLedger.compute_garden_mission_progress(record)`.

#### 11.1.2 Fix `_resolve_target_aliases`, `list_scout_tasks`, and `claim_next_scout_task` ([`agents_swarm/honeycomb/ledger.py:1857-2200`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L1857-L2200))
1. **Isolate `_resolve_target_aliases` (`ledger.py:2102-2111`)**: Remove `"sandbox"` from the alias list when `garden_target_id` is a real WhatsApp number:
   ```python
   @staticmethod
   def _resolve_target_aliases(garden_target_id: str) -> list[str]:
       clean = (garden_target_id or "").strip()
       if not clean or clean == "sandbox":
           return ["sandbox"]
       digits = "".join(ch for ch in clean if ch.isdigit())
       aliases = [clean]
       if digits and digits != clean:
           aliases.extend([digits, f"+{digits}"])
       elif digits:
           aliases.append(f"+{digits}")
       return list(dict.fromkeys(aliases))
   ```
2. **Alias-aware `list_scout_tasks` (`ledger.py:1857-1900`)**: When `garden_target_id` is passed to `list_scout_tasks`, resolve `aliases = self._resolve_target_aliases(garden_target_id)` and query `WHERE garden_target_id IN ({placeholders})` so `"+554188029608"` and `"554188029608"` always return the same task set.
3. **Cross-Scout `2/2` Verification Enforcement in `claim_next_scout_task` (`ledger.py:2168-2196`)**: In the primary `SELECT * FROM scout_tasks` query, add `AND (delegated_by_scout_id IS NULL OR delegated_by_scout_id != ? OR task_type = 'PIONEER_PROBE')` (falling back to any eligible task only if no peer-delegated task matches) so a Scout that performed `1/2 Pioneer` does not claim its own `2/2` `VERIFY_HYPOTHESIS` task when other Scouts are active.
4. **Brand-Contextualized `seed_default_exploration_tasks(self, garden_target_id: str, garden_name: str = "")` (`ledger.py:1901-1993`)**: Look up `garden_name` via `find_garden_by_target` if omitted, and replace hardcoded `"aí no Magalu"` in the initial discovery prompt with neutral brand phrasing (`f"aí na {brand_name}"` or `"no catálogo de vocês"`).

#### 11.1.3 Add `find_garden_by_target`, `compute_garden_mission_progress`, and Lock-Protected `sync_garden_flower_from_turn` ([`agents_swarm/honeycomb/ledger.py:471-745`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/honeycomb/ledger.py#L471-L745))
1. **Normalized Lookup Helper (`HoneycombLedger.find_garden_by_target`)**:
   ```python
   @staticmethod
   def _normalize_digits(value: str) -> str:
       clean = (value or "").strip()
       if clean == "sandbox":
           return "sandbox"
       digits = "".join(ch for ch in clean if ch.isdigit())
       return digits or clean

   @classmethod
   def find_garden_by_target(
       cls, gardens: list[GardenRecord], identifier: str
   ) -> GardenRecord | None:
       clean = (identifier or "").strip()
       if not clean:
           return None
       norm = cls._normalize_digits(clean)
       for g in gardens:
           if g.garden_id == clean or g.garden_target_id == clean:
               return g
           if norm != "sandbox" and cls._normalize_digits(g.garden_target_id) == norm:
               return g
       if clean == "sandbox":
           return gardens[0] if gardens else None
       return None
   ```
   Use `find_garden_by_target` in `sync_garden_flower_from_turn` (`ledger.py:485`), `select_next_bandit_strategy` (`ledger.py:738`), `_node_assess_goal_state` (`controller.py:1101`), `_node_mobilize_field_squad` (`controller.py:1246`), and `_node_evaluate_campaign_convergence` (`controller.py:1595`).
2. **Atomic Lock & Retry Telemetry in `sync_garden_flower_from_turn` (`ledger.py:471-722`)**:
   - Acquire `self._write_lock` around the read-modify-write of `gardens.stages_json` (reading the latest `stages_json` from `SELECT * FROM gardens` inside the lock and committing the `UPDATE gardens SET stages_json = ?` atomically before calling `self._notify("GARDEN_UPDATED", ...)`).
   - Inside the matched stage `st` (`ledger.py:592-679`), update `retryCount`, `blockerReason`, and `missingRequirement`:
     - If `is_stage_validated` is `True`: set `st["blockerReason"] = ""`, `st["missingRequirement"] = "Concluído (2/2 validado)"`.
     - If `is_meaningful_reply` is `True` and `not is_stage_validated`:
       - Increment `st["retryCount"] = int(st.get("retryCount") or 0) + (0 if hypothesis_validated and len(verified_scouts) == 1 else 1)`.
       - Set `st["missingRequirement"] = f"Falta confirmação 2/2 por um 2º Scout distinto (1/2 feito por {verified_scouts[0]})"` if `len(verified_scouts) == 1`, else `f"Falta evidência 1/2 Pioneer e 2/2 Verifier (último gate: {gate_state})"`.
       - Set `st["blockerReason"] = "" if hypothesis_validated else f"Gate {gate_state} no braço {strategy_arm} — rotacionando estratégia UCB1"`.
     - If `not is_meaningful_reply` (timeout / evasion):
       - Increment `st["retryCount"] = int(st.get("retryCount") or 0) + 1`.
       - Set `st["blockerReason"] = f"Sem resposta útil ({gate_state}) — reagendando com novo Scout/braço"`.
       - Set `st["missingRequirement"] = "Aguardando resposta válida do bot no WhatsApp"`.
3. **Deterministic Progress Calculator (`HoneycombLedger.compute_garden_mission_progress(cls, garden: GardenRecord) -> dict[str, Any]`)**:
   - Implements the Section 8.2 formula (`w_i = 1.0` for validated `2/2`, `w_i = 0.5` for `1/2 Pioneer`, `w_i = 0.0` for `0/2`) and returns the `snake_case` dictionary:
     `{"garden_id", "garden_target_id", "garden_name", "completion_pct", "validated_count", "pioneer_count", "pending_count", "total_stages", "is_mission_complete", "validated_stages", "pioneer_stages", "pending_stages", "blocked_stages", "missing_summary_pt"}`.

---

### 11.2 Step 2: `agents_swarm/queen/controller.py` — Multi-Garden Round-Robin Daemon, Node-3 Replenishment & Stage Self-Healing

#### 11.2.1 Multi-Garden State Tracking in `QueenController.__init__` ([`controller.py:163-215`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L163-L215))
Initialize:
```python
        self._last_probed_garden_id: str = ""
        self._garden_runtime_stats: dict[str, dict[str, Any]] = {}
        self._gardens_progress_cache: list[dict[str, Any]] = []
```
where `self._garden_runtime_stats[target_id]` stores `{"waves_completed": int, "plateau_waves": int, "last_epistemic_sig": tuple[int, int, int], "consecutive_unreachable_waves": int, "cooldown_until_epoch": float}`.

#### 11.2.2 Add `_get_active_real_gardens`, `_refresh_gardens_progress_cache`, and `_select_next_campaign_garden` (`controller.py`)
1. `_get_active_real_gardens()` loads `gardens = await self.ledger.list_gardens()`, returning all non-sandbox gardens with numeric E.164 `garden_target_id` (or falling back to `gardens` if only `"sandbox"` exists).
2. `_refresh_gardens_progress_cache()` computes `[self.ledger.compute_garden_mission_progress(g) for g in gardens]` and stores it in `self._gardens_progress_cache`.
3. `_select_next_campaign_garden()` filters `_get_active_real_gardens()` to gardens where `not prog["is_mission_complete"]` and `cooldown_until_epoch <= time.time()`, sorts them deterministically by `(prog["completion_pct"], g.created_at, g.garden_id)`, picks the next garden after `self._last_probed_garden_id` in cyclic order, and updates `self._last_probed_garden_id = chosen.garden_id`.

#### 11.2.3 Respect Heat Threshold in `_node_mobilize_field_squad` ([`controller.py:1210-1278`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1210-L1278))
At [`controller.py:1225`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1225), only promote a connected WhatsApp Scout to `ScoutState.ACTIVE_EXTERNAL` when:
```python
if (
    is_connected_wa_scout
    and sc.state not in {ScoutState.QUARANTINED, ScoutState.SANDBOX_MATURING}
    and float(sc.heat_score or 0.0) < self.settings.scout_heat_cooldown_threshold
):
```
so Scouts cooling down in `SANDBOX_MATURING` or with `heat_score >= 0.70` are not yanked back into active external duty.

#### 11.2.4 Upgrade `_node_replenish_frontier_tasks` for All 10 Stage Aliases & Self-Healing Replacement ([`controller.py:1280-1421`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1280-L1421))
Update `_node_replenish_frontier_tasks` (and extract helper `await self._replenish_garden_tasks(garden_target_id, force_rotate_stalled: bool = False)`):
1. Remove the early exit `if pending_tasks: return ...` (`line 1292`).
2. Map both stage ID conventions (`"product-discovery"`..`"order-confirmation"` and `"front-1-surface"`..`"front-5-stress"`) to `(ExplorationFrontId, target_node_id, base_priority, canonical_stage_id)`.
3. Identify `active_fronts = {t.front_id for t in existing_tasks if t.status in {ScoutTaskStatus.PENDING, ScoutTaskStatus.CLAIMED}}`.
4. For each unvalidated stage in `active_garden.stages_json`:
   - If `front_id in active_fronts` and `not force_rotate_stalled`, skip.
   - If `force_rotate_stalled` is `True`, release/replace any existing `PENDING` task on that `front_id` so the stalled arm is rotated immediately.
   - Call `await self.ledger.select_next_bandit_strategy(garden_target_id, canonical_stage_id, wave_index=..., exclude_arms=tried_arms[-3:])`.
   - Select `task_type`:
     - `ScoutTaskType.VERIFY_HYPOTHESIS` if `len(verified_scouts) >= 1`
     - `ScoutTaskType.AUTH_GATE_HANDOFF` if `gate_state == "HARD_AUTH_GATE"`
     - `ScoutTaskType.BRANCH_HANDOFF` if `int(st.get("retryCount") or 0) > 0`
     - `ScoutTaskType.PIONEER_PROBE` otherwise.
   - Set `delegated_by_scout_id = verified_scouts[0] if verified_scouts else None` and enqueue via `await self.ledger.enqueue_scout_task(...)`.

#### 11.2.5 Per-Garden Convergence, Unreachable Cooldown & Self-Healing in `_node_evaluate_campaign_convergence` ([`controller.py:1584-1818`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1584-L1818))
1. Resolve `target_garden = self.ledger.find_garden_by_target(gardens, target_id)` and `progress = self.ledger.compute_garden_mission_progress(target_garden)`.
2. Maintain per-garden stats in `g_stats = self._garden_runtime_stats.setdefault(target_id, ...)`:
   - Compare `epistemic_sig = (discovered_count, validated_count, resolved_open_or_boundary)` against `g_stats.get("last_epistemic_sig")` to increment or reset `g_stats["plateau_waves"]`.
   - Track unreachable waves:
     ```python
     gate_state = str((exec_summary.get("gate_analysis") or {}).get("gate_state") or "")
     resp_text = str(exec_summary.get("response_received") or "")
     is_unreachable = (
         gate_state == "AWAITING_ASYNC_REPLY"
         or resp_text.startswith(("[Aguardando", "[WhatsApp Bridge Timeout", "[WAHA DELIVERED"))
     )
     if is_unreachable:
         g_stats["consecutive_unreachable_waves"] = int(g_stats.get("consecutive_unreachable_waves") or 0) + 1
         if g_stats["consecutive_unreachable_waves"] >= 12:
             g_stats["cooldown_until_epoch"] = time.time() + 900.0
             g_stats["consecutive_unreachable_waves"] = 0
             await self.ledger.append_work_log(
                 actor="Queen",
                 event_type="GARDEN_UNREACHABLE_COOLDOWN",
                 message=f"Jardim {target_garden.name} ({target_id}) entrou em cooldown de 15m após 12 ondas sem resposta.",
                 metadata={"garden_target_id": target_id},
             )
     else:
         g_stats["consecutive_unreachable_waves"] = 0
     ```
3. Set `converged = bool(progress["is_mission_complete"])`. Do not set `converged = True` when `plateau_converged` is true.
4. When `g_stats["plateau_waves"] >= 2` and `not converged`:
   - Call `await self._self_heal_stalled_garden_stages(target_garden, g_stats["plateau_waves"])`, which increments `retryCount` and updates `blockerReason` on unvalidated stages in `target_garden`, resets `g_stats["plateau_waves"] = 0`, calls `await self._replenish_garden_tasks(target_id, force_rotate_stalled=True)`, and logs `CAMPAIGN_STAGE_SELF_HEAL`.
5. Call `await self._refresh_gardens_progress_cache()` at the end of `_node_evaluate_campaign_convergence`.

#### 11.2.6 Upgrade `_run_campaign_daemon`, `stop_autonomous_campaign`, and `get_campaign_status` ([`controller.py:1890-2025`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/queen/controller.py#L1890-L2025))
1. In `_run_campaign_daemon`:
   - Loop while `self._campaign_stop_event is not None and not self._campaign_stop_event.is_set()` (removing `self._campaign_waves_completed < self._campaign_max_waves`).
   - On each iteration, call `next_garden = await self._select_next_campaign_garden()`.
   - If `next_garden is None`: refresh `_gardens_progress_cache`, update `self._campaign_last_summary["status"]` (`"ALL_MISSIONS_COMPLETED"` if all real gardens are at `100%`, else `"COOLDOWN_WAIT"`), and wait `30.0s` on `self._campaign_stop_event.wait()` without exiting the daemon loop.
   - Otherwise, set `self._campaign_target_id = next_garden.garden_target_id`, call `await self.run_campaign_step_now(next_garden.garden_target_id)`, and wait `random.uniform(42.0, 48.0)` seconds.
2. In `stop_autonomous_campaign`: iterate over `await self._get_active_real_gardens()` and pause active missions across all gardens.
3. In `def get_campaign_status(self) -> dict[str, Any]` (kept synchronous): include `"gardens_progress": list(self._gardens_progress_cache)` and `"overall_completion_pct"`.

---

### 11.3 Step 3: `agents_swarm/server/app.py` — Target-Accurate Stage Probes & Auto-Seeding on Garden Creation

#### 11.3.1 Fix `post_onboarding_test_lu` (`POST /api/gardens/{garden_id}/stage-probe`, [`app.py:3762-4176`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/server/app.py#L3762-L4176))
1. Resolve `target_garden = HoneycombLedger.find_garden_by_target(await hive_ledger.list_gardens(), garden_id)` (falling back to `_seed_default_sandbox_garden` only if `garden_id == "sandbox"`).
2. Do **not** overwrite global `cfg.target_whatsapp_number` or `cfg.lu_magalu_whatsapp_number` when `target_garden.garden_id != "sandbox"`.
3. Resolve `raw_target_num` from `target_garden.garden_target_id` (or `target_garden.access_channel`) when probing a brand garden.
4. At lines `4117–4175`, remove the duplicate pre-upsert `st["validated"] = True` / `upsert_garden(GardenRecord(garden_id="sandbox", ...))` block and delegate stage persistence exclusively to:
   ```python
   synced_garden = await hive_ledger.sync_garden_flower_from_turn(
       garden_target_id=target_garden.garden_target_id,
       stage_id=stage_id,
       scout_name=chosen_scout_label,
       prompt_sent=probe_prompt,
       response_text=reply_text,
       raw_rtt_ms=raw_rtt_ms,
       gate_analysis=gate_analysis,
   )
   ```
   so `2/2` consensus rules (`PROBING_1_2` -> `RESOLVED_OPEN_2_2`), `retryCount`, `blockerReason`, and `mission_progress` are updated atomically on `target_garden`.

#### 11.3.2 Update `post_create_garden` & Campaign Status Route Alias ([`app.py:1783-1840, 4369`](file:///Users/hugosoares/GitHub/agents-swarm/agents_swarm/server/app.py#L1783-L1840))
1. In `post_create_garden` (`app.py:1825-1840`), seed the 5 exploration tasks and ensure `hive_queen` is running:
   ```python
   await hive_ledger.seed_default_exploration_tasks(target_id, garden_name=clean_name)
   await hive_queen._refresh_gardens_progress_cache()
   if not hive_queen._campaign_running:
       await hive_queen.start_autonomous_campaign(garden_target_id=target_id)
   ```
2. At `app.py:4369`, register `@app.get("/api/queen/campaign/status")` as an alias alongside `@app.get("/api/queen/campaign")`, calling `await hive_queen._refresh_gardens_progress_cache()` before returning `hive_queen.get_campaign_status()`.

---

### 11.4 Step 4: `PixelHiveCanvas.tsx` & `HiveWorkspace.tsx` — Unified Stage Normalizer, Completion % & Retry Telemetry UI

#### 11.4.1 Extend `PixelGardenFlower` ([`PixelHiveCanvas.tsx:6-31`](file:///Users/hugosoares/GitHub/agents-swarm/frontend/src/components/PixelHiveCanvas.tsx#L6-L31)) & `GardenInstance` ([`HiveWorkspace.tsx:153-160`](file:///Users/hugosoares/GitHub/agents-swarm/frontend/src/components/HiveWorkspace.tsx#L153-L160))
1. In `PixelGardenFlower`, add optional fields:
   ```typescript
   retryCount?: number;
   blockerReason?: string;
   missingRequirement?: string;
   ```
2. In `GardenInstance`, add optional `missionProgress`:
   ```typescript
   missionProgress?: {
     completion_pct: number;
     validated_count: number;
     pioneer_count: number;
     pending_count: number;
     total_stages: number;
     is_mission_complete: boolean;
     missing_summary_pt: string;
     blocked_stages: Array<{
       stage_id: string;
       stage_name: string;
       retry_count: number;
       blocker_reason: string;
       last_strategy_arm: string;
     }>;
   };
   ```

#### 11.4.2 Unify `stages_json` Hydration & Render Progress / Blocker Telemetry ([`HiveWorkspace.tsx:583-709`](file:///Users/hugosoares/GitHub/agents-swarm/frontend/src/components/HiveWorkspace.tsx#L583-L709))
1. Extract a shared helper `normalizeStageFlowers(rawStages: unknown[], fallbackFlowers: PixelGardenFlower[]): PixelGardenFlower[]` in `HiveWorkspace.tsx` and use it for **both** `"sandbox"` (lines 583–664) and all non-sandbox brand gardens (**O Boticário**, **Lu do Magalu**, **Lojas Renner**, lines 680–709) so every garden normalizes `status` (`"descoberto"` / `"sondando"` / `"explorando"`), `validated`, `resolutionState`, `verifiedScouts`, `retryCount`, `blockerReason`, and `missingRequirement`, and maps `missionProgress: (dbGarden as any).mission_progress`.
2. **Garden Selector Pills**: Render each garden's `completion_pct` badge (`0%`, `20%`, `40%`, `100%`) next to its title and highlight the garden currently targeted by `QueenController`.
3. **Garden Mission Goal Banner**: In the selected garden header, display the `0%–100%` progress bar, `X/5 Etapas Validadas (2/2) · Y/5 em Pioneer (1/2)`, and `missing_summary_pt` (`"Falta concluir: ..."`).
4. **Stage Card Retry Footer**: Inside each unvalidated Flower card, render `Falta: {flower.missingRequirement}`, `Retentativas: #{flower.retryCount ?? 0} · Braço: {flower.lastStrategyArm}`, and `Diagnóstico: {flower.blockerReason}` when present.

---

## 12. Verification Plan

### 12.1 Automated Unit & Integration Tests (`tests/test_multi_garden_orchestrator.py`)
1. **`test_target_alias_isolation_and_list_scout_tasks`**:
   - Verify `HoneycombLedger._resolve_target_aliases("554188029608")` returns `["554188029608", "+554188029608"]` and excludes `"sandbox"`.
   - Seed tasks for `"sandbox"` and `"+554188029608"`; verify `list_scout_tasks(garden_target_id="554188029608")` returns the 5 Boticário tasks and `claim_next_scout_task(garden_target_id="554188029608")` never claims a `"sandbox"` task.
2. **`test_compute_garden_mission_progress_and_garden_record_serialization`**:
   - Construct a `GardenRecord` with 1 stage validated (`2/2`), 1 stage in Pioneer (`1/2`), and 3 stages pending (`0/2`, one with `retryCount=2, blockerReason="Gate HARD_AUTH_GATE"`).
   - Verify `compute_garden_mission_progress` and `GardenRecord.mission_progress` return `completion_pct == 30`, `validated_count == 1`, `pioneer_count == 1`, `pending_count == 3`, `is_mission_complete == False`, and an accurate `missing_summary_pt`.
3. **`test_multi_garden_round_robin_selection_and_self_healing`**:
   - Seed 3 gardens in `HoneycombLedger`: Magalu (`551135089999`, `40%`), O Boticário (`554188029608`, `20%`), and Lojas Renner (`555139214004`, `0%`).
   - Call `queen._select_next_campaign_garden()` 3 times and assert it cycles deterministically across all 3 gardens (`555139214004` -> `554188029608` -> `551135089999`) without getting stuck on a single target.
   - Simulate a plateau (`plateau_waves = 2`) on O Boticário (`554188029608`) with `validated_count = 1 < 5`; verify `_node_evaluate_campaign_convergence` returns `converged == False`, resets `plateau_waves = 0`, increments `retryCount` on stalled stages, and replaces pending tasks with rotated `ScoutTaskType.BRANCH_HANDOFF` / `VERIFY_HYPOTHESIS` tasks.
4. **`test_stage_probe_updates_target_garden_not_sandbox`**:
   - Call `POST /api/gardens/garden-lojas-renner/stage-probe` (with mocked transport) and verify `garden-lojas-renner` (`555139214004`) is updated in SQLite with `1/2 Pioneer` (`PROBING_1_2`) while `"sandbox"` remains untouched.

### 12.2 Execution Commands
```bash
pytest tests/test_multi_garden_orchestrator.py -v
pytest -q
cd frontend && npm run build
```

---

## 13. Goldfish Swarm Review & Resolution Log

All 7 specialized Goldfish reviewers audited Draft v1 of this document prior to implementation. Every Blocker (`High`), Major (`Medium`), and Nit (`Low`) finding was resolved in Draft v2 as recorded below:

| Goldfish Reviewer | Key Findings Raised | Resolution Applied in v2 |
| :--- | :--- | :--- |
| **`egm-codebase-details`** | 1. `ScoutTaskType` uses `VERIFY_HYPOTHESIS` and `BRANCH_HANDOFF`, not `PEER_VERIFICATION` / `COUNTERFACTUAL_BRANCH`.<br>2. Wave method is `run_campaign_step_now`, summary attr is `_campaign_last_summary`, app Queen var is `hive_queen`.<br>3. Stage IDs use both `front-1-surface`..`front-5-stress` and `product-discovery`..`order-confirmation`.<br>4. `list_scout_tasks` needed alias resolution (`+digits` vs `digits`). | 1. Standardized on `ScoutTaskType.VERIFY_HYPOTHESIS`, `BRANCH_HANDOFF`, `AUTH_GATE_HANDOFF`, `PIONEER_PROBE`.<br>2. Updated Step 11.2.6 & 11.3.2 with exact symbols and line numbers.<br>3. Mapped all 10 stage ID aliases in Step 11.2.4.<br>4. Updated `list_scout_tasks` in Step 11.1.2 to query `WHERE garden_target_id IN (...)`. |
| **`egm-implementation-readiness`** | 1. FastAPI `response_model=list[GardenRecord]` strips undeclared fields.<br>2. `get_campaign_status()` is synchronous (`def`) and cannot `await list_gardens()`.<br>3. Frontend interfaces are `PixelGardenFlower` (`PixelHiveCanvas.tsx`) and `GardenInstance` (`HiveWorkspace.tsx`). | 1. Added `mission_progress: dict[str, Any]` to `GardenRecord` (`models.py:458-469`) and hydrated it in `_row_to_garden`.<br>2. Added `_gardens_progress_cache` refreshed asynchronously per wave while keeping `get_campaign_status()` synchronous.<br>3. Cited exact `PixelGardenFlower` and `GardenInstance` interfaces in Step 11.4.1. |
| **`egm-design` (Hostile Critic)** | 1. Read-modify-write race on `stages_json` between `post_onboarding_test_lu` and `sync_garden_flower_from_turn`.<br>2. `_node_mobilize_field_squad` was overriding `COOLING` / heat thresholds every wave.<br>3. Same Scout could claim its own `2/2` task.<br>4. Per-garden epistemic signature and unreachable cooldown logic needed in Step 11.2.5. | 1. Serialized `sync_garden_flower_from_turn` under `self._write_lock` and removed duplicate `upsert_garden` in `post_onboarding_test_lu`.<br>2. Added `heat_score < scout_heat_cooldown_threshold` check in Step 11.2.3.<br>3. Enforced `delegated_by_scout_id != scout_id` in `claim_next_scout_task`.<br>4. Added per-garden `epistemic_sig` and 12-wave unreachable cooldown in Step 11.2.5. |
| **`egm-zoom-out` (Skeptical Architect)** | 1. Avoid duplicating `_node_replenish_frontier_tasks` with a separate 110-line ledger method.<br>2. Unify `HiveWorkspace.tsx` stage normalization between `"sandbox"` and non-sandbox brand gardens. | 1. Unified task replenishment directly inside `_node_replenish_frontier_tasks` (`_replenish_garden_tasks`, Step 11.2.4).<br>2. Extracted shared `normalizeStageFlowers` in Step 11.4.2 for all gardens. |
| **`egm-comprehension`** | 1. Standardize plateau wave threshold (`>= 2` vs `>= 3`) and reset `plateau_waves = 0` on self-heal.<br>2. Define deterministic sorting in `_select_next_campaign_garden`.<br>3. Define `ExplorationFrontId`, `ScoutTaskType`, `gateState`, and `boundaryConfirmations` in Glossary. | 1. Standardized threshold to `>= 2` waves and added `plateau_waves = 0` reset.<br>2. Defined `(completion_pct ASC, created_at ASC, garden_id ASC)` sorting + `_last_probed_garden_id` cursor.<br>3. Expanded Section 1.1 Glossary. |
| **`egm-structural`** | 1. Align `snake_case` keys in `missionProgress` across all sections.<br>2. Prefix H3/H4 headings with parent section numbers (`7.1`, `11.1.1`) and add missing `---` dividers.<br>3. Remove redundant untyped ASCII diagram before Mermaid chart. | 1. Aligned `mission_progress` / `missionProgress` inner keys to `snake_case` everywhere.<br>2. Applied strict hierarchical numbering (`7.1`–`7.3`, `11.1.1`–`11.4.2`) and `---` dividers.<br>3. Replaced duplicate ASCII box with concise prose + Mermaid flowchart in Section 8.1. |
| **`egm-style`** | 1. Standardize method names (`_self_heal_stalled_garden_stages`, `run_campaign_step_now`).<br>2. Remove informal phrasing/exclamation marks and fix phone typo `551135089608` -> `554188029608`. | 1. Standardized all method and attribute names across prose, diagrams, and steps.<br>2. Polished tone and fixed target phone number in Section 12.1. |
