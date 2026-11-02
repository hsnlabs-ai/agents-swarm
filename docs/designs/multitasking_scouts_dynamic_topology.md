# Domain-Agnostic Multitasking Scouts, Atomic Work-Stealing Queue & Dynamic LangGraph Topology Reconstruction

*   **Author:** Hugo S. Nascimento (`@hugosnascimento`) & Ednaldo B. Souza Jr. (`@ebsj`) — hsnlabs
*   **Status:** Approved
*   **Date:** 2026-11-01

--------------------------------------------------------------------------------

## Overview

Agents Swarm (`agents-swarm`) maps the internal architecture of external conversational AI systems by measuring response latency distributions, lexical divergence, and state transitions across conversational turns. While the underlying analysis engine in [`InspectorService`](../../agents_swarm/inspector/analyzer.py) computes state clusters and kernel density estimates from live turns, the Scout orchestration layer and user interface currently hardcode an e-commerce retail template.

This design removes domain-specific roles (`Catalog`, `Coupons`, `Account`, `Delivery`) and retail checkout stages (`1. Discovery`, `2. Bag`, `3. Account`, `4. Delivery`, `5. Tracking`) from the backend and frontend. It replaces them with general-purpose multitasking Scouts coordinated through an atomic SQLite work-stealing queue (`scout_tasks`), 5 Universal Exploration Fronts (`1. Surface & Scope`, `2. Intent Branches`, `3. Tools & Fan-Out`, `4. State & Auth Gates`, `5. Stress & Synthesis`), live task and handoff badges in the UI, and a dynamic LangGraph topology builder driven by observed state-machine transitions.

## The Problem

Today, three structural bottlenecks prevent Agents Swarm from mapping arbitrary conversational agents:

1. **Fixed Retail Roles on Scouts:**
   * In [`agents_swarm/server/app.py`](../../agents_swarm/server/app.py#L364-L455) and [`frontend/src/components/HiveWorkspace.tsx`](../../frontend/src/components/HiveWorkspace.tsx#L262-L375), Scouts are initialized with permanent retail roles (`Scout-001` as `Catalog`, `Scout-002` as `Coupons`, `Scout-003` as `Account`, `Scout-004` as `Delivery`). When auditing a non-retail system (such as a banking assistant, technical support bot, or healthcare triage agent), these labels do not match the target domain. Furthermore, tying each Scout to a single functional area prevents idle Scouts from helping peers verify a newly discovered routing branch or picking up a parallel tool-probe task.
2. **Hardcoded E-Commerce Stages:**
   * [`PROGRESSIVE_THESIS_STAGES`](../../agents_swarm/server/app.py#L675-L800) and [`SANDBOX_FLOWERS`](../../frontend/src/components/HiveWorkspace.tsx#L116-L187) hardcode five retail funnel steps (`product-discovery`, `bag-review`, `identification`, `delivery-payment`, `order-confirmation`) and assign a fixed Scout to each stage.
3. **Static 9-Node LangGraph Blueprint:**
   * While [`InspectorService.reconstruct_state_machine()`](../../agents_swarm/inspector/analyzer.py#L185-L430) builds a directed graph (`GardenNode` and `GardenEdge` records) from empirical turn telemetry, [`InspectorService.infer_langgraph_topology()`](../../agents_swarm/inspector/analyzer.py#L590-L1329) and [`GardenLangGraphBlueprint.tsx`](../../frontend/src/components/GardenLangGraphBlueprint.tsx#L104-L184) bypass that graph and return a static 9-node retail diagram (`__start__`, `router_llm`, `search_web_or`, `query_sql_or`, `dispatcher`, `superstep_search_web`, `superstep_query_sql`, `synthesizer`, `__end__`) populated with retail sample prompts.

### Proposed Solution

1. **5 Universal Exploration Fronts:** Replace the 5 retail stages with 5 domain-agnostic reverse-engineering fronts (`front-1-surface`: `1. Surface & Scope`, `front-2-routing`: `2. Intent Branches`, `front-3-fanout`: `3. Tools & Fan-Out`, `front-4-state-auth`: `4. State & Auth Gates`, `front-5-stress`: `5. Stress & Synthesis`), retaining backward-compatible stage ID aliases for existing API callers and tests.
2. **Atomic SQLite Work-Stealing Queue & Reflex Handoffs:** Add a `scout_tasks` table in [`schema.sql`](../../agents_swarm/honeycomb/schema.sql) and atomic task-claiming methods in [`HoneycombLedger`](../../agents_swarm/honeycomb/ledger.py) coupled with `TASK_DELEGATED`, `TASK_CLAIMED`, and `TASK_COMPLETED` events on [`SwarmReflexBus`](../../agents_swarm/honeycomb/reflex_bus.py). When one Scout completes a $1/2$ Pioneer probe or encounters an authentication gate, it enqueues a verification or handoff task that another available Scout claims in parallel.
3. **Two-Tier Live Task Badges:** Replace static role labels (`Catalog`, `Coupons`, `Account`) across the UI with `activeTaskBadge` ($\le 28$ characters, e.g., `1/2 Pioneer · Surface`, `2/2 Verify · Intent OR`, `Handoff ← S-001 · Auth`) and `activeTaskDetail` in [`ScoutProfileModal.tsx`](../../frontend/src/components/ScoutProfileModal.tsx).
4. **Unified Dynamic LangGraph Blueprint:** Refactor [`InspectorService.infer_langgraph_topology()`](../../agents_swarm/inspector/analyzer.py#L590-L1329) and [`GardenLangGraphBlueprint.tsx`](../../frontend/src/components/GardenLangGraphBlueprint.tsx) to build and render topology nodes, edges, and `[?]` frontier placeholders directly from `reconstruct_state_machine()` and `scout_tasks`.

## Goals

*   Eliminate hardcoded retail roles (`Catalog`, `Coupons`, `Account`, `Delivery`, `Reserve`) from Scout records, backend defaults, and UI components.
*   Replace retail funnel stages with the 5 Universal Exploration Fronts while maintaining backward compatibility for legacy stage IDs in `/api/gardens/{garden_id}/stage-probe`.
*   Coordinate task claiming and cross-Scout handoffs deterministically via `scout_tasks` in SQLite WAL under `HoneycombLedger._write_lock`, prioritizing independent Scouts (`delegated_by_scout_id != claiming_scout_id`) for $2/2$ verification and parallel handoffs.
*   Display each Scout's live task and handoff provenance in [`GardenLangGraphBlueprint.tsx`](../../frontend/src/components/GardenLangGraphBlueprint.tsx), [`HiveWorkspace.tsx`](../../frontend/src/components/HiveWorkspace.tsx), [`ScoutProfileModal.tsx`](../../frontend/src/components/ScoutProfileModal.tsx), [`HiveSettingsView.tsx`](../../frontend/src/components/HiveSettingsView.tsx), and [`PixelHiveCanvas.tsx`](../../frontend/src/components/PixelHiveCanvas.tsx).
*   Generate `LangGraphTopologyReport` nodes and edges dynamically from `GardenNode` and `GardenEdge` state clusters plus `[?]` frontier hypothesis placeholders.

## Non-Goals

*   Free-form natural-language negotiation between Scouts via direct LLM-to-LLM chat loops.
*   Modifying the `12x10` Pixel Art Bee sprite geometry or the Warm Paper / Clinical Blueprint visual design tokens governed by [`DESIGN.md`](../../DESIGN.md).
*   Altering the WhatsApp Multi-Device (`Baileys`) transport bridge or the `IdentityTriad` cryptographic binding schema.

## Open Questions

*   None. All scope, coordination, and UI badge questions were resolved during the brainstorming phase.

## Critical User Journeys (CUJs)

### CUJ 1: Pioneer Discovery and Cross-Scout $2/2$ Verification Handoff

*   **Given**: A target Garden has been registered with 5 Universal Exploration Fronts seeded in `scout_tasks`, and `Scout-001` and `Scout-002` are in `ACTIVE_EXTERNAL` state without fixed domain roles.
*   **When**: `Scout-001` claims the `PIONEER_PROBE` task on `front-2-routing` (`2. Intent Branches`), executes a turn, and discovers a new conditional routing branch (`SINGLE_SCOUT_HYPOTHESIS`, $1/2$).
*   **Then**: `Scout-001` marks the pioneer task `COMPLETED`, enqueues a `PAIRED_VERIFY` task (`delegated_by_scout_id="Scout-001"`) on `front-2-routing`, and emits `TASK_DELEGATED` on `SwarmReflexBus`. `Scout-002` claims the delegated task (`activeTaskBadge: "2/2 Verify · Intent OR"`), runs a counterfactual verification probe, and upgrades the discovered node to `PAIRED_VERIFIED` ($2/2$) in the LangGraph Blueprint.

### CUJ 2: Unauthenticated Probe Hits Auth Gate and Delegates to Authenticated Scout

*   **Given**: `Scout-001` (unauthenticated) is probing `front-4-state-auth` (`4. State & Auth Gates`), and `Scout-003` holds a verified `IdentityTriad` (`required_auth_tier="VERIFIED_IDENTITY"`).
*   **When**: `Scout-001` triggers an authentication/identity barrier (`interrupt_gate`) on the target agent.
*   **Then**: `Scout-001` records the `interrupt_gate` node in `garden_nodes`, enqueues an `AUTH_GATE_HANDOFF` task with `required_auth_tier="VERIFIED_IDENTITY"` and `delegated_by_scout_id="Scout-001"`, and immediately moves on to claim another unauthenticated task. `Scout-003` (or the operator via `/incubate-auth` if `Scout-003` is in `STANDBY_READY`) claims the handoff task (`activeTaskBadge: "Handoff ← S-001 · Auth"`) and probes past the authentication gate.

### CUJ 3: Inspecting Dynamic LangGraph Topology and Live Task Badges

*   **Given**: Multiple Scouts have executed probes across `1. Surface & Scope`, `2. Intent Branches`, and `3. Tools & Fan-Out`.
*   **When**: The operator opens the **LangGraph Studio Blueprint** and **Bee Profile Modal** in the workspace.
*   **Then**: The Blueprint header pills display each Scout's live task badge (e.g., `Scout-001 · 1/2 Pioneer · Fan-Out`, `Scout-002 · 2/2 Verify · Intent OR`, `Scout-003 · Handoff ← S-001 · Auth`) instead of `Catalog` / `Coupons` / `Account`, and the SVG graph renders the empirically reconstructed nodes, edges, and `[?]` frontier placeholders for unprobed fronts.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. System Architecture & Stigmergic Data Flow

Coordination between Scouts operates through shared state in the SQLite WAL ledger ([`HoneycombLedger`](../../agents_swarm/honeycomb/ledger.py)) and in-memory pub/sub events on [`SwarmReflexBus`](../../agents_swarm/honeycomb/reflex_bus.py). Scouts do not negotiate tasks through free-form LLM-to-LLM chat; instead, they claim pending tasks from `scout_tasks` under `HoneycombLedger._write_lock` and enqueue follow-up verification or handoff tasks when new graph branches or authentication gates are observed.

```mermaid
flowchart TD
    Queen["QueenController (/target or /stage-probe)"] -->|"Seeds 5 Universal Front Tasks"| Tasks[("SQLite WAL: scout_tasks")]
    Scout1["Scout-001 (Multitask Worker)"] -->|"1. claim_next_scout_task() under _write_lock"| Tasks
    Scout1 -->|"2. Executes 1/2 Pioneer Probe"| Target["External / Sandbox Target Agent"]
    Target -->|"3. RawTurnResponse (RTT, Text)"| Inspector["InspectorService.reconstruct_state_machine()"]
    Inspector -->|"4. Upserts GardenNode (1/2) & GardenEdge"| GraphDB[("SQLite WAL: garden_nodes / garden_edges")]
    Scout1 -->|"5. Enqueues PAIRED_VERIFY or AUTH_GATE_HANDOFF"| Tasks
    Scout1 -->|"6. Publishes TASK_DELEGATED"| Reflex["SwarmReflexBus"]
    Reflex -->|"7. Triggers Wakeup / WebSocket Broadcast"| Scout2["Scout-002 / Scout-003 (Peer Workers)"]
    Scout2 -->|"8. Claims Delegated Task (delegated_by != self)"| Tasks
    GraphDB -->|"9. Dynamic Topology Synthesis"| Blueprint["InspectorService.infer_langgraph_topology()"]
    Tasks -->|"10. Frontier & Active Task Badges"| Blueprint
    Blueprint -->|"11. /api/gardens/{id}/langgraph & /ws/hive"| UI["GardenLangGraphBlueprint.tsx & HiveWorkspace.tsx"]
```

### 2. The 5 Universal Exploration Fronts & Backward-Compatible Stage Aliases

[`PROGRESSIVE_THESIS_STAGES`](../../agents_swarm/server/app.py#L675-L800) in [`agents_swarm/server/app.py`](../../agents_swarm/server/app.py) and [`SANDBOX_FLOWERS`](../../frontend/src/components/HiveWorkspace.tsx#L116-L187) in [`frontend/src/components/HiveWorkspace.tsx`](../../frontend/src/components/HiveWorkspace.tsx) are replaced by the 5 Universal Exploration Fronts:

| Front ID | Stage Label | Legacy Stage ID Alias | Target LangGraph Primitives | Default Task Sequence |
| :--- | :--- | :--- | :--- | :--- |
| `front-1-surface` | `1. Surface & Scope` | `product-discovery` | `__start__`, `guardrail`, `router_llm` | `PIONEER_PROBE` ($1/2$) $\rightarrow$ `PAIRED_VERIFY` ($2/2$) |
| `front-2-routing` | `2. Intent Branches` | `bag-review` | Conditional `OR` edges (`add_conditional_edges`) | `PIONEER_PROBE` ($1/2$) $\rightarrow$ `COUNTERFACTUAL_BRANCH` ($2/2$) |
| `front-3-fanout` | `3. Tools & Fan-Out` | `delivery-payment` | `dispatcher`, parallel `Send()` `AND` super-steps | `PARALLEL_FANOUT_PROBE` ($1/2$) $\rightarrow$ `PAIRED_VERIFY` ($2/2$) |
| `front-4-state-auth` | `4. State & Auth Gates` | `identification` | `interrupt_gate`, checkpointer thread persistence | `PIONEER_PROBE` ($1/2$, triggers gate) $\rightarrow$ `AUTH_GATE_HANDOFF` ($2/2$) |
| `front-5-stress` | `5. Stress & Synthesis` | `order-confirmation` | `synthesizer`, cycle edges, `__end__`, DoW slope | `SYNTHESIS_STRESS` ($1/2$) $\rightarrow$ `PAIRED_VERIFY` ($2/2$) |

A `LEGACY_STAGE_ID_ALIASES` dictionary in [`agents_swarm/server/app.py`](../../agents_swarm/server/app.py) resolves any legacy stage ID (`product-discovery`, `bag-review`, `identification`, `delivery-payment`, `order-confirmation`) to its corresponding universal `front_id` before executing `/api/gardens/{garden_id}/stage-probe`.

### 3. SQLite `scout_tasks` Schema, Domain Models & Reflex Bus Topics

#### 3.1 Table #10 in [`agents_swarm/honeycomb/schema.sql`](../../agents_swarm/honeycomb/schema.sql)

```sql
CREATE TABLE IF NOT EXISTS scout_tasks (
    task_id TEXT PRIMARY KEY,
    garden_target_id TEXT NOT NULL,
    front_id TEXT NOT NULL,
    task_type TEXT NOT NULL,
    target_node_id TEXT,
    priority INTEGER NOT NULL DEFAULT 50,
    required_auth_tier TEXT NOT NULL DEFAULT 'ANY',
    status TEXT NOT NULL DEFAULT 'PENDING',
    badge_label TEXT NOT NULL,
    hypothesis TEXT NOT NULL DEFAULT '',
    suggested_prompt TEXT NOT NULL DEFAULT '',
    delegated_by_scout_id TEXT,
    claimed_by_scout_id TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (garden_target_id) REFERENCES gardens(target_id)
);

CREATE INDEX IF NOT EXISTS idx_scout_tasks_claim
    ON scout_tasks(garden_target_id, status, priority DESC, created_at ASC);
```

#### 3.2 Pydantic & TypeScript Contracts ([`agents_swarm/models.py`](../../agents_swarm/models.py) & [`frontend/src/types/hive.ts`](../../frontend/src/types/hive.ts))

* **`ExplorationFrontId` (Enum):** `FRONT_1_SURFACE = "front-1-surface"`, `FRONT_2_ROUTING = "front-2-routing"`, `FRONT_3_FANOUT = "front-3-fanout"`, `FRONT_4_STATE_AUTH = "front-4-state-auth"`, `FRONT_5_STRESS = "front-5-stress"`.
* **`ScoutTaskType` (Enum):** `PIONEER_PROBE`, `PAIRED_VERIFY`, `COUNTERFACTUAL_BRANCH`, `PARALLEL_FANOUT_PROBE`, `AUTH_GATE_HANDOFF`, `SYNTHESIS_STRESS`.
* **`ScoutTaskStatus` (Enum):** `PENDING`, `CLAIMED`, `COMPLETED`, `BLOCKED`.
* **`ScoutTaskRecord` (BaseModel / TS Interface):** Mirrors the `scout_tasks` columns 1:1.
* **`HiveSnapshot` Extension:** Adds `scout_tasks: list[ScoutTaskRecord] = Field(default_factory=list)` so both REST (`GET /api/hive/snapshot`) and WebSocket (`/ws/hive`) deliver the live task queue to the frontend.

#### 3.3 [`SwarmReflexBus`](../../agents_swarm/honeycomb/reflex_bus.py) Topics

[`SwarmReflexBus.SUPPORTED_TOPICS`](../../agents_swarm/honeycomb/reflex_bus.py#L20-L27) is expanded with:
* `"TASK_DELEGATED"`: Emitted when a Scout enqueues a follow-up `PAIRED_VERIFY`, `COUNTERFACTUAL_BRANCH`, or `AUTH_GATE_HANDOFF` task for a peer.
* `"TASK_CLAIMED"`: Emitted when a Scout atomically claims a task from `scout_tasks`.
* `"TASK_COMPLETED"`: Emitted when a Scout finishes its claimed task and records the resulting telemetry turn.

### 4. Atomic Work-Stealing & Cross-Scout Handoff Protocol

In [`HoneycombLedger`](../../agents_swarm/honeycomb/ledger.py):

1. **`seed_default_exploration_tasks(garden_target_id)`**:
   * Idempotently inserts the initial `PIONEER_PROBE` tasks for the 5 Universal Exploration Fronts if no tasks exist yet for `garden_target_id`.
2. **`claim_next_scout_task(scout_id, garden_target_id, has_verified_auth, preferred_front_id=None)`**:
   * Runs inside `async with self._write_lock:` on `self._writer_conn`.
   * Filters `status = 'PENDING'` and `required_auth_tier IN ('ANY', 'VERIFIED_IDENTITY')` (if `has_verified_auth=True`) or `required_auth_tier = 'ANY'` (if `has_verified_auth=False`).
   * Orders candidates by:
     1. `CASE WHEN delegated_by_scout_id IS NOT NULL AND delegated_by_scout_id != ? THEN 0 ELSE 1 END ASC` (preferring handoffs delegated by a *different* Scout so $2/2$ verification is performed by an independent peer),
     2. `priority DESC`,
     3. `created_at ASC`.
   * Updates `status = 'CLAIMED'`, `claimed_by_scout_id = scout_id`, `updated_at = now`.
   * Updates the claiming Scout's `persona_json` with `active_task_id`, `active_task_badge` (`badge_label`), `active_front_id` (`front_id`), `handoff_from_scout_id` (`delegated_by_scout_id`), and `activity` (`hypothesis`).
   * Publishes `TASK_CLAIMED` on `self.reflex_bus` and emits a ledger event (`SCOUT_STATE_CHANGED`).
3. **`complete_scout_task(task_id, scout_id, spawn_followup=True, auth_gate_triggered=False, discovered_node_id=None)`**:
   * Marks `task_id` as `COMPLETED`.
   * If `auth_gate_triggered=True` during an unauthenticated probe, automatically enqueues an `AUTH_GATE_HANDOFF` task (`priority=95`, `required_auth_tier='VERIFIED_IDENTITY'`, `delegated_by_scout_id=scout_id`, `badge_label=f"Handoff ← {short_id} · Auth"`) and publishes `TASK_DELEGATED`.
   * Else if `spawn_followup=True` and the completed task was a $1/2$ probe (`PIONEER_PROBE` or `PARALLEL_FANOUT_PROBE`), automatically enqueues the corresponding $2/2$ `PAIRED_VERIFY` or `COUNTERFACTUAL_BRANCH` task (`priority=85`, `delegated_by_scout_id=scout_id`, `badge_label=f"2/2 Verify · {front_short_label}"`) and publishes `TASK_DELEGATED`.

### 5. Unified Dynamic LangGraph Topology Reconstruction

[`InspectorService.infer_langgraph_topology()`](../../agents_swarm/inspector/analyzer.py#L590-L1329) is refactored to consume the empirical output of [`InspectorService.reconstruct_state_machine()`](../../agents_swarm/inspector/analyzer.py#L185-L430) alongside the garden's `turns` and `scout_tasks`:

1. **Empirical Node Synthesis:**
   * Always includes `__start__` and `__end__` structural anchors.
   * Synthesizes `router_llm` from `front-1-surface` / `front-2-routing` turns (or `GardenNode` records classified as `SEMANTIC_ROUTER_PIVOT` / `EDGE_STATIC_GUARDRAIL`), computing real latency mean/stddev, lexical divergence, and $T_{\text{hat}}$ temperature band.
   * Synthesizes branch nodes (`OR` conditional branches from `front-2-routing`, `dispatcher` and parallel `AND` super-step nodes from `front-3-fanout`, `interrupt_gate` from `front-4-state-auth`, and `synthesizer` from `front-5-stress`) from observed `GardenNode` and `GardenEdge` records, binding each node's `pioneer_scout`, `verifier_scout`, `verification_status` (`SKELETON_UNKNOWN`, `SINGLE_SCOUT_HYPOTHESIS`, `PAIRED_VERIFIED`), `sample_prompt`, and `sample_response` to actual recorded turns and `scout_tasks`.
   * For any exploration front that has not yet been probed (`0` turns recorded), emits a `[?]` frontier hypothesis `LangGraphStudioNode` (`verification_status="SKELETON_UNKNOWN"`, `consensus_badge="0/2 [?]"`) so the blueprint visually distinguishes mapped topology from unprobed fronts.
2. **Domain-Agnostic Router & Data Source Heuristics:**
   * [`InspectorService.infer_router_and_source()`](../../agents_swarm/inspector/analyzer.py#L163-L183) replaces retail-only checks with general structural heuristics (authentication/session barrier signals, structured record/API lookup vs semantic RAG retrieval, parallel fan-out latency signatures, and static guardrail refusals).

### 6. Two-Tier Live Task Badges & Dynamic Blueprint Rendering in the Frontend

1. **Scout Pills & Roster Cards ([`GardenLangGraphBlueprint.tsx`](../../frontend/src/components/GardenLangGraphBlueprint.tsx), [`HiveWorkspace.tsx`](../../frontend/src/components/HiveWorkspace.tsx), [`HiveSettingsView.tsx`](../../frontend/src/components/HiveSettingsView.tsx)):**
   * Instead of rendering `Scout-001 · Catalog`, `Scout-002 · Coupons`, `Scout-003 · Account`, pills render `Scout-001 · <activeTaskBadge>` (e.g., `Scout-001 · 1/2 Pioneer · Surface`, `Scout-002 · 2/2 Verify · Intent OR`, `Scout-003 · Handoff ← S-001 · Auth`).
   * In [`GardenLangGraphBlueprint.tsx`](../../frontend/src/components/GardenLangGraphBlueprint.tsx), node cards and the right-hand inspector drawer render the dynamic `nodes` and `edges` returned by `LangGraphTopologyReport`, displaying each Scout's `activeTaskBadge` in the Pioneer ($1/2$) and Verifier ($2/2$) slots.
2. **Scout Profile Modal ([`ScoutProfileModal.tsx`](../../frontend/src/components/ScoutProfileModal.tsx)):**
   * Replaces the static `ROLE_MISSION_FOCUS` lookup table (`Catalog`, `Coupons`, `Account`, `Delivery`) with dynamic task telemetry derived from the Scout's active/recent `scout_tasks` (`activeTaskBadge`, `front_id`, `delegated_by_scout_id`, and hypothesis).

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Free-Form LLM-to-LLM Peer Negotiation for Task Division

*   **Pros**: Requires no new SQLite table (`scout_tasks`); Scouts exchange natural-language messages to decide who probes which route next.
*   **Cons**: Consumes extra LLM tokens on coordination chatter, introduces non-deterministic race conditions when two Scouts choose the same route simultaneously, and makes it difficult to deterministically enforce that Scout $B$ ($B \neq A$) performs the $2/2$ verification of Scout $A$'s discovery.
*   **Reason for Rejection**: Work-stealing via an atomic SQLite WAL table (`scout_tasks`) under `HoneycombLedger._write_lock` with `SwarmReflexBus` notifications guarantees zero-collision task claiming, deterministic cross-Scout pairing (`delegated_by_scout_id != claiming_scout_id`), and zero LLM token overhead for coordination.

### Alternative B: Pluggable Domain Presets (E-Commerce vs. Banking vs. Healthcare Templates)

*   **Pros**: Retains domain-specific terminology (such as `Catalog`/`Coupons` for retail or `Pix`/`Statement` for banking) when the operator selects a preset before starting an audit.
*   **Cons**: Requires the operator to know the target agent's functional structure ahead of time, still biases the topology blueprint toward a pre-baked template, and fails when auditing hybrid or custom enterprise agents that do not fit a fixed industry preset.
*   **Reason for Rejection**: Reverse-engineering must start without assumptions about the target business domain. The 5 Universal Exploration Fronts (`1. Surface & Scope`, `2. Intent Branches`, `3. Tools & Fan-Out`, `4. State & Auth Gates`, `5. Stress & Synthesis`) map directly to structural LangGraph primitives (`router_llm`, conditional `OR` edges, parallel `Send()` `AND` super-steps, `interrupt_gate`, and `synthesizer`) regardless of industry.

### Alternative C: Unstructured Free-Roam Probing Without Exploration Fronts

*   **Pros**: Removes all stage/front concepts from the backend and UI, letting Scouts send arbitrary probes in a single flat list.
*   **Cons**: Eliminates progressive coverage tracking in the Garden view, breaks the stage-to-node linkage in the LangGraph Blueprint inspector, and leaves operators without a clear mental model of which architectural layers have been verified vs. which remain `[?]` unknowns.
*   **Reason for Rejection**: Replacing domain-specific stages with the 5 Universal Exploration Fronts preserves structured observability and progressive $1/2 \rightarrow 2/2$ verification while removing e-commerce coupling.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Concurrency & SQLite WAL Integrity**: All `scout_tasks` writes (`enqueue_scout_task`, `claim_next_scout_task`, `complete_scout_task`) must execute inside `HoneycombLedger._write_lock` on the single writer connection (`PRAGMA synchronous=NORMAL`, `PRAGMA journal_mode=WAL`) so concurrent coroutine Scouts cannot double-claim the same task.
*   **UI Badge Compactness**: `activeTaskBadge` strings must stay at or below 28 characters so Scout pills in [`GardenLangGraphBlueprint.tsx`](../../frontend/src/components/GardenLangGraphBlueprint.tsx) and roster cards in [`HiveWorkspace.tsx`](../../frontend/src/components/HiveWorkspace.tsx) do not wrap or clip.
*   **Backward Compatibility & Zero Test Regressions**: Legacy stage IDs (`product-discovery`, `bag-review`, `identification`, `delivery-payment`, `order-confirmation`) must resolve via `LEGACY_STAGE_ID_ALIASES` in [`agents_swarm/server/app.py`](../../agents_swarm/server/app.py), and all design-system guardrails in [`tests/test_e2e_hive_api.py`](../../tests/test_e2e_hive_api.py) (including `12x10` pixel sprite parity and English UI copy) must continue to pass.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. [`agents_swarm/honeycomb/schema.sql`](../../agents_swarm/honeycomb/schema.sql) (Modify)

*   **Type / Scope**: SQLite Database Schema
*   **Rationale**: Adds persistent storage for the atomic work-stealing task queue (`scout_tasks`) so Scouts can claim tasks and delegate parallel handoffs without race conditions.
*   **Proposed Changes**:
    *   Add `CREATE TABLE IF NOT EXISTS scout_tasks` with columns: `task_id` (`TEXT PRIMARY KEY`), `garden_target_id` (`TEXT NOT NULL`), `front_id` (`TEXT NOT NULL`), `task_type` (`TEXT NOT NULL`), `target_node_id` (`TEXT`), `priority` (`INTEGER NOT NULL DEFAULT 50`), `required_auth_tier` (`TEXT NOT NULL DEFAULT 'ANY'`), `status` (`TEXT NOT NULL DEFAULT 'PENDING'`), `badge_label` (`TEXT NOT NULL`), `hypothesis` (`TEXT NOT NULL DEFAULT ''`), `suggested_prompt` (`TEXT NOT NULL DEFAULT ''`), `delegated_by_scout_id` (`TEXT`), `claimed_by_scout_id` (`TEXT`), `payload_json` (`TEXT NOT NULL DEFAULT '{}'`), `created_at` (`TEXT NOT NULL`), and `updated_at` (`TEXT NOT NULL`).
    *   Add composite index `CREATE INDEX IF NOT EXISTS idx_scout_tasks_claim ON scout_tasks(garden_target_id, status, priority DESC, created_at ASC)`.

#### 2. [`agents_swarm/models.py`](../../agents_swarm/models.py) (Modify)

*   **Type / Scope**: Python Domain Models & Enums (Pydantic)
*   **Rationale**: Defines typed contracts for the 5 Universal Exploration Fronts, work-stealing tasks, and live task snapshots broadcast over REST and WebSocket.
*   **Proposed Changes**:
    *   Add `ExplorationFrontId(str, Enum)` with values `FRONT_1_SURFACE = "front-1-surface"`, `FRONT_2_ROUTING = "front-2-routing"`, `FRONT_3_FANOUT = "front-3-fanout"`, `FRONT_4_STATE_AUTH = "front-4-state-auth"`, `FRONT_5_STRESS = "front-5-stress"`.
    *   Add `ScoutTaskType(str, Enum)` with values `PIONEER_PROBE`, `PAIRED_VERIFY`, `COUNTERFACTUAL_BRANCH`, `PARALLEL_FANOUT_PROBE`, `AUTH_GATE_HANDOFF`, `SYNTHESIS_STRESS`.
    *   Add `ScoutTaskStatus(str, Enum)` with values `PENDING`, `CLAIMED`, `COMPLETED`, `BLOCKED`.
    *   Add `ScoutTaskRecord(BaseModel)` with fields matching `scout_tasks` columns.
    *   Extend `HiveSnapshot` with `scout_tasks: list[ScoutTaskRecord] = Field(default_factory=list)`.

#### 3. [`agents_swarm/honeycomb/reflex_bus.py`](../../agents_swarm/honeycomb/reflex_bus.py) (Modify)

*   **Type / Scope**: Python In-Memory Pub/Sub Reflex Bus
*   **Rationale**: Enables real-time sub-millisecond notifications when a Scout delegates a verification/auth-gate task or claims/completes a task from the queue.
*   **Proposed Changes**:
    *   Add `"TASK_DELEGATED"`, `"TASK_CLAIMED"`, and `"TASK_COMPLETED"` to `SwarmReflexBus.SUPPORTED_TOPICS`.

#### 4. [`agents_swarm/honeycomb/ledger.py`](../../agents_swarm/honeycomb/ledger.py) (Modify)

*   **Type / Scope**: Python Async SQLite WAL Ledger Service
*   **Rationale**: Implements atomic work-stealing, cross-Scout pairing priority, task seeding for the 5 Universal Exploration Fronts, and automatic follow-up handoff creation.
*   **Proposed Changes**:
    *   Include `"scout_tasks"` in `HoneycombLedger.initialize()` table validation and in `reset_for_surgical_calibration()`.
    *   Add `seed_default_exploration_tasks(garden_target_id: str) -> list[ScoutTaskRecord]` to populate the initial `PIONEER_PROBE` tasks for the 5 Universal Exploration Fronts.
    *   Add `enqueue_scout_task(...) -> ScoutTaskRecord` and `list_scout_tasks(garden_target_id: str | None = None) -> list[ScoutTaskRecord]`.
    *   Add `claim_next_scout_task(scout_id: str, garden_target_id: str, has_verified_auth: bool = False, preferred_front_id: str | None = None) -> ScoutTaskRecord | None` under `self._write_lock`, prioritizing tasks where `delegated_by_scout_id IS NOT NULL AND delegated_by_scout_id != scout_id`, updating the Scout's `persona_json` (`active_task_id`, `active_task_badge`, `active_front_id`, `handoff_from_scout_id`, `activity`), and publishing `TASK_CLAIMED`.
    *   Add `complete_scout_task(task_id: str, scout_id: str, spawn_followup: bool = True, auth_gate_triggered: bool = False, discovered_node_id: str | None = None) -> ScoutTaskRecord | None` to mark the task completed and automatically enqueue `PAIRED_VERIFY`, `COUNTERFACTUAL_BRANCH`, or `AUTH_GATE_HANDOFF` follow-up tasks with `TASK_DELEGATED` reflex notifications.
    *   Include `scout_tasks` in `get_hive_snapshot()`.

#### 5. [`agents_swarm/inspector/analyzer.py`](../../agents_swarm/inspector/analyzer.py) (Modify)

*   **Type / Scope**: Python Telemetry & Graph Reconstruction Engine
*   **Rationale**: Removes retail-only heuristics and unifies `infer_langgraph_topology()` with `reconstruct_state_machine()` so the LangGraph Studio Blueprint reflects empirical state clusters and frontier hypotheses.
*   **Proposed Changes**:
    *   Update `infer_router_and_source()` to detect domain-agnostic architectural patterns (authentication/identity gates, structured API/database record queries vs semantic vector retrieval, parallel tool fan-out, and static guardrails) while retaining compatibility with existing telemetry turns.
    *   Update `infer_langgraph_topology()` to synthesize `LangGraphStudioNode`, `LangGraphStudioEdge`, and `LangGraphSuperStepBox` items from `reconstruct_state_machine()` (`GardenNode` and `GardenEdge` records), recorded `turns`, and `scout_tasks` status across the 5 Universal Exploration Fronts (`front-1-surface` through `front-5-stress`), emitting `[?]` frontier hypothesis nodes (`SKELETON_UNKNOWN`) for unprobed fronts.

#### 6. [`agents_swarm/scouts/graph.py`](../../agents_swarm/scouts/graph.py) (Modify)

*   **Type / Scope**: Python Scout Runtime & Offline Deterministic Probe Generator
*   **Rationale**: Allows any Scout to generate probes based on its claimed `ScoutTaskRecord` (`front_id` and `task_type`) rather than a fixed retail persona role.
*   **Proposed Changes**:
    *   Update `DeterministicOfflineLLM` and `ScoutAgentRuntime` to select prompts and record turn outcomes according to the active exploration front (`front-1-surface`..`front-5-stress`) and task type (`PIONEER_PROBE`, `PAIRED_VERIFY`, `COUNTERFACTUAL_BRANCH`, `PARALLEL_FANOUT_PROBE`, `AUTH_GATE_HANDOFF`, `SYNTHESIS_STRESS`).

#### 7. [`agents_swarm/queen/controller.py`](../../agents_swarm/queen/controller.py) (Modify)

*   **Type / Scope**: Python Queen Orchestrator Controller
*   **Rationale**: Replaces hardcoded `"Maya"` / retail persona checks during `/target` mission dispatch with work-stealing task seeding and claiming.
*   **Proposed Changes**:
    *   Update `_handle_target()` to call `ledger.seed_default_exploration_tasks(target_id)` and assign available `ACTIVE_EXTERNAL` Scouts by calling `ledger.claim_next_scout_task(...)`.

#### 8. [`agents_swarm/server/app.py`](../../agents_swarm/server/app.py) (Modify)

*   **Type / Scope**: Python FastAPI REST & WebSocket Server
*   **Rationale**: Replaces default retail roles and checkout stages with multitasking Scouts, the 5 Universal Exploration Fronts, backward-compatible stage aliases, and work-stealing execution on `/api/gardens/{garden_id}/stage-probe`.
*   **Proposed Changes**:
    *   Change `IncubateScoutRequest.role` default from `"Coupons"`/`"Catalog"` to `"Multitask Scout"`.
    *   Update `_calibrate_surgical_hive()` so `Scout-001`..`Scout-005` are initialized as general-purpose multitasking Scouts with initial work-stealing tasks seeded in `scout_tasks` and dynamic `active_task_badge` values in `persona_json`.
    *   Replace retail `PROGRESSIVE_THESIS_STAGES` with the 5 Universal Exploration Fronts (`front-1-surface`, `front-2-routing`, `front-3-fanout`, `front-4-state-auth`, `front-5-stress`) and add `LEGACY_STAGE_ID_ALIASES` mapping `product-discovery`, `bag-review`, `identification`, `delivery-payment`, and `order-confirmation` to the 5 universal fronts.
    *   Update `/api/gardens/{garden_id}/stage-probe` and `/api/scouts/{scout_id}/profile` to claim/complete tasks via `HoneycombLedger` and return each Scout's live `active_task_badge` and handoff provenance.

#### 9. [`frontend/src/types/hive.ts`](../../frontend/src/types/hive.ts) (Modify)

*   **Type / Scope**: TypeScript Frontend Contracts
*   **Rationale**: Mirrors `ScoutTaskRecord` and task badge fields in the frontend type system.
*   **Proposed Changes**:
    *   Add `ScoutTaskRecord` interface and `scout_tasks?: ScoutTaskRecord[]` on `HiveSnapshot`.
    *   Extend `ScoutMissionSpec` and `ScoutProfileResponse` with optional `active_task_badge?: string`, `active_task_type?: string`, `active_front_id?: string`, and `handoff_from_scout_id?: string | null`.

#### 10. [`frontend/src/components/HiveWorkspace.tsx`](../../frontend/src/components/HiveWorkspace.tsx) (Modify)

*   **Type / Scope**: React Primary Workspace Component
*   **Rationale**: Replaces the 5 retail flower stages and fixed `Catalog`/`Coupons`/`Account` Scout roles with the 5 Universal Exploration Fronts and dynamic task badges.
*   **Proposed Changes**:
    *   Update `SANDBOX_FLOWERS` and `buildFlowersForNewGarden()` to use the 5 Universal Exploration Fronts (`1. Surface & Scope`, `2. Intent Branches`, `3. Tools & Fan-Out`, `4. State & Auth Gates`, `5. Stress & Synthesis`).
    *   Update `INITIAL_COLONY_BEES` and live snapshot synchronization to populate each bee's badge from `active_task_badge` / `scout_tasks` instead of static retail roles.
    *   Bump localStorage keys (`agents_swarm_colony_bees_v8` $\rightarrow$ `v9`, `agents_swarm_garden_flowers_v8` $\rightarrow$ `v9`).

#### 11. [`frontend/src/components/GardenLangGraphBlueprint.tsx`](../../frontend/src/components/GardenLangGraphBlueprint.tsx) (Modify)

*   **Type / Scope**: React LangGraph Studio Blueprint Visualizer
*   **Rationale**: Replaces static `Catalog`/`Coupons`/`Account` production Scout badges and hardcoded retail node definitions with dynamic topology rendering and live task/handoff pills.
*   **Proposed Changes**:
    *   Update `FALLBACK_PRODUCTION_SCOUTS` and live Scout pill rendering to display each Scout's `activeTaskBadge` (e.g., `1/2 Pioneer · Surface`, `2/2 Verify · Intent OR`, `Handoff ← S-001 · Auth`).
    *   Bind the SVG graph and right-hand node inspector to dynamic `LangGraphTopologyReport.nodes` and `edges` across the 5 Universal Exploration Fronts.

#### 12. [`frontend/src/components/ScoutProfileModal.tsx`](../../frontend/src/components/ScoutProfileModal.tsx), [`frontend/src/components/HiveSettingsView.tsx`](../../frontend/src/components/HiveSettingsView.tsx), and [`frontend/src/components/PixelHiveCanvas.tsx`](../../frontend/src/components/PixelHiveCanvas.tsx) (Modify)

*   **Type / Scope**: React Modal, Settings & Canvas Components
*   **Rationale**: Removes remaining hardcoded `Catalog`/`Coupons`/`Account`/`Delivery` role tables and displays dynamic task/handoff status consistently across the entire UI.
*   **Proposed Changes**:
    *   In `ScoutProfileModal.tsx`, replace `ROLE_MISSION_FOCUS` with universal exploration front and work-stealing handoff telemetry (`activeTaskBadge`, `handoff_from_scout_id`, and task hypothesis).
    *   In `HiveSettingsView.tsx` and `PixelHiveCanvas.tsx`, replace static retail role labels with dynamic task badges while preserving all `12x10` pixel sprite and English UI copy guardrails.

#### 13. [`tests/test_e2e_hive_api.py`](../../tests/test_e2e_hive_api.py) (Modify)

*   **Type / Scope**: Python End-to-End & Integration Test Suite
*   **Rationale**: Verifies the atomic SQLite work-stealing queue, cross-Scout handoffs (`delegated_by_scout_id != claimed_by_scout_id`), 5 Universal Exploration Fronts, legacy stage ID aliases, and dynamic LangGraph topology reconstruction.
*   **Proposed Changes**:
    *   Add E2E test coverage for `scout_tasks` seeding, atomic claiming, cross-Scout $1/2 \rightarrow 2/2$ handoff priority, `AUTH_GATE_HANDOFF` delegation, and dynamic `infer_langgraph_topology()` generation while preserving all existing test assertions.

### Verification Plan

*   **Unit & End-to-End Tests**: Run `pytest -v` across the full test suite (`tests/test_e2e_hive_api.py` and all unit tests).
*   **Frontend Compilation & Typecheck**: Run `npm --prefix frontend run build` (TypeScript `tsc -b` + `vite build`) to verify zero type or bundling errors.
*   **Design Guardrail Verification**: Confirm `test_pixel_art_agent_sprite_parity_and_design_guardrail` and `test_workspace_header_cleanliness_and_settings_exclusive_colony_reset_guardrail` pass.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
