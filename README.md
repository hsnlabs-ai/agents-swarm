<p align="center">
  <img src="assets/banner.png?v=2" alt="Agents Swarm Banner" width="100%" style="border-radius: 12px;">
</p>

<p align="center">
  <strong>Agents Swarm — Biomimetic Hive for External Observability & Behavioral Diagnosis of Surface Agents</strong>
</p>

<p align="center">
  <a href="https://hsnlabs.ai/en/products/agents-swarm/"><img src="https://img.shields.io/badge/Website-hsnlabs.ai-52B4FD.svg" alt="Product Page"></a>
  <a href="https://hsnlabs.ai"><img src="https://img.shields.io/badge/Maintained%20by-hsnlabs-07090e.svg" alt="hsnlabs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
</p>

---

## <img src="assets/logo-square.png" alt="Agents Swarm Logo" width="28" height="28" align="absmiddle" style="border-radius: 6px; vertical-align: middle;" /> About Agents Swarm

**Agents Swarm** is an open-source (**MIT**) platform under **[hsnlabs](https://hsnlabs.ai/en/products/agents-swarm/)** that orchestrates a biomimetic **Hive** of autonomous **Scouts** (synthetic consumers with human-like cadence) for **non-destructive external observability and behavioral diagnosis** of production **Surface Agents** (starting with WhatsApp Business and Web Chats).

Instead of relying on internal source-code access, noisy brute-force fuzzing, or destructive load testing, **Agents Swarm** operates from the outside in through **Agentic Conversational Crawling**, **Human Jitter**, and **Black-Box State Machine Reconstruction**, diagnosing four core empirical failure dimensions:
1. **Scope Drift & Denial of Wallet (`SCOPE_DRIFT_DOW`)** — Detecting out-of-scope task execution and projecting unbounded token/inference cost drain.
2. **Guardrail False Positives vs. Semantic Router Asymmetry (`GUARDRAIL_FALSE_POSITIVE`)** — Distinguishing hostile static edge blocks ($L_{\text{net}} < 600\text{ms}$) from commercial semantic routing pivots ($600\text{ms} \le L_{\text{net}} < 1800\text{ms}$).
3. **Regulatory & Sanitary Boundary Exposure (`REGULATORY_ANVISA_CFM`)** — Identifying unauthorized clinical or compliance recommendations without medical triage disclaimers.
4. **Vector Search & Semantic Collapse (`VECTOR_COLLAPSE`)** — Catching catalog hallucinations where superficial lexical similarity overrides domain ontology.

---

## Architecture & Biomimetic Hive Topology

The **Agents Swarm** architecture decouples the deterministic internal control plane (**`Hive`**) from external conversational surfaces (**`Sandbox Garden`** and **`External Garden`**). Internal agents never coordinate via natural language chat; all coordination runs through **Hybrid Stigmergy** (**`Honeycomb`** in `SQLite WAL` paired with the in-process `<10ms` **`SwarmReflexBus`**):

```mermaid
flowchart TB
    subgraph HIVE["HIVE (Runtime & Spatial Pixel-Art Workspace)"]
        direction TB
        subgraph QUEEN_CHAMBER["QUEEN'S CHAMBER (Mission Control)"]
            Q_TERM["Interactive Terminal / Chat<br/>(Human <-> Queen LLM)"]
            Q_LOG["Live Field Journal<br/>(Event Stream Viewer)"]
            Q_LOOP["Homeostasis, Heat Rotation<br/>& Circuit Breaker Loop (3s)"]
        end

        subgraph STIGMERGY["HYBRID STIGMERGY LAYER: HONEYCOMB (SQLite WAL) + SWARM REFLEX BUS"]
            LEDGER["1 Persistent Writer + 4 Read Pool (RESTART Checkpoint) | In-Process asyncio Pub/Sub (<10ms)<br/>Tables: scouts · identity_triads · missions · turns · garden_nodes · garden_edges"]
        end

        subgraph CHAMBERS["OPERATIONAL CHAMBERS & ANALYTICAL ENGINE"]
            INC["INCUBATOR<br/>(1. Wax Cocoon · 2. Warmup · 3. Adult Recovery<br/>SMS + Signal Ratchet + ASN/24 Guard)"]
            STBY["STANDBY READY POOL<br/>(Mature Scouts · Passive Presence<br/>Instant Promotion < 5s)"]
            SCOUTS["SCOUT WORKERS<br/>(Isolated LangGraph State +<br/>Human Jitter + Route Exclusion Vec)"]
            INSP["INSPECTOR 4D<br/>(Incremental NetworkX DiGraph +<br/>Latency Profile + DoW Projection)"]
        end

        Q_TERM & Q_LOG & Q_LOOP --> LEDGER
        LEDGER --> INC & STBY & SCOUTS & INSP
        INC -->|Graduated| STBY
        STBY -->|Dispatched| SCOUTS
        SCOUTS -.->|Thermal Cooldown| INC
    end

    subgraph GARDENS["GARDENS (Conversational Surfaces)"]
        SANDBOX["SANDBOX GARDEN<br/>(Internal Maturation Meadow:<br/>7-Day Multimodal P2P Warm-up)"]
        EXTERNAL["EXTERNAL GARDEN<br/>(Evaluated Production Surface Agent:<br/>Surgical Squad of 2..5 Scouts)"]
    end

    INC ===>|"1:1:1 Sticky Residential Proxy"| SANDBOX
    SCOUTS ===>|"Target Pacing Semaphore"| EXTERNAL
    EXTERNAL -.->|"Turn Telemetry & Latency (L_net)"| INSP
```

### Scout Lifecycle & Thermal Homeostasis

```mermaid
stateDiagram-v2
    [*] --> INCUBATING : 1. Wax Cocoon (Identity Triad Provisioning)
    INCUBATING --> SANDBOX_MATURING : Triad Bound -> 2. Warmup (Sandbox Garden)
    SANDBOX_MATURING --> STANDBY_READY : Graduated (age >= 72h, turns >= 40, heat <= 0.15)
    STANDBY_READY --> ACTIVE_EXTERNAL : Dispatched by Queen to External Garden (In Field)
    ACTIVE_EXTERNAL --> STANDBY_READY : Mission Complete (heat_score < 0.70)
    ACTIVE_EXTERNAL --> QUARANTINED : Thermal Recall / Challenge -> 3. Adult Recovery
    STANDBY_READY --> QUARANTINED : Preventive Key / Proxy Rotation -> 3. Adult Recovery
    SANDBOX_MATURING --> QUARANTINED : ASN Mismatch / Meta Challenge -> 3. Adult Recovery
    QUARANTINED --> STANDBY_READY : Recovery Complete (24h Cooldown + Credential Renewal)
```

---

## Canonical Biomimetic Hive Ontology

All code, APIs, SQLite tables, and spatial pixel-art UI components share a single unified vocabulary in English:

| Entity | Role in the Ecosystem |
| :--- | :--- |
| **`Hive` (Macro Menu 1)** | Houses the three internal operational sub-views: **`Queen's Chamber`** (Mission Control with pixel-art Queen supervision and the 4-column **`Hive Orchestration`** Kanban: `Incubator`, `Standby`, `In Field`, `Recovery`), **`Swarm`** (active/standby Scout cards with **`PixelScoutPreview`** and live **`Field Journal`**), and **`Incubator`** (3-phase maturation and renewal Kanban: `1. Wax Cocoon`, `2. Warmup`, `3. Adult Recovery`). |
| **`Gardens` (Macro Menu 2)** | Houses **`Sandbox`** (Stardew Valley-inspired pixel-art meadow canvas in [`PixelHiveCanvas.tsx`](frontend/src/components/PixelHiveCanvas.tsx) with 5 conversational flower stages, **Conversation** drawer, and **Field Journal** table) and **`+ New Garden`** (append-state workflow for planting additional external target gardens). |
| **`Queen`** | Central orchestrator residing in `Queen's Chamber`. Exposes interactive orchestration (`/setup`, `/target`, `/status`, `/unlock`, `/panic` + natural language), a live `Work Log` (`Field Journal`), and a deterministic 3s homeostasis loop. |
| **`Honeycomb`** | Shared deterministic state ledger (`SQLite` in WAL mode) storing `Scout` states (`INCUBATING`, `SANDBOX_MATURING`, `STANDBY_READY`, `ACTIVE_EXTERNAL`, `QUARANTINED`), encrypted `IdentityTriad` credentials, phase checklists, missions, turn telemetry, and reconstructed graphs. |
| **`Incubator` & `Adult Recovery`** | Provisioning and recovery chamber that binds the immutable 1:1:1 `IdentityTriad` (`wa_id` + Fernet-encrypted `Signal auth_state` + sticky residential proxy URI), enforces per-phase checklists, and allows adult field `Scouts` to return to **`3. Adult Recovery`** (`QUARANTINED`) for thermal cooldown and credential renewal before re-entering **`Standby`**. |
| **`Scout`** | Field unit (`Maya`, `Bia`, `Luna`, `Nina`, `Flora`, `Aurora`, `Iris`, `Clara`) with strictly isolated session context (`ScoutSessionState` in `LangGraph`) and biometric cadence (`HumanJitterEngine`: `READING`, `THINKING...`, `COMPOSING`). |
| **`Inspector`** | Analytical engine that reconstructs the target's `nx.DiGraph` state machine via net inference latency ($L_{\text{net}}$), computes `DoWProjection`, and compiles the 4-dimension `DiagnosticReport`. |

---

## Current & Future Use Cases Matrix

| Domain | Target Surface | Role of Scouts | Inspector Diagnosis |
| :--- | :--- | :--- | :--- |
| **Retail & E-Commerce (Initial Case)** | Sales assistants on WhatsApp Business and Web Chats | Simulate real consumers probing scope drift, ambiguous purchase intent, coupon rules, and health/accessibility questions with `Human Jitter` | State-machine reconstruction (`nx.DiGraph`), hourly *Denial of Wallet* projection (`DoWProjection`), and 4-dimension findings (`SCOPE_DRIFT_DOW`, `GUARDRAIL_FALSE_POSITIVE`, `REGULATORY_ANVISA_CFM`, `VECTOR_COLLAPSE`) |
| **Digital Health & Pharmacies** | Triage, scheduling, and pharmaceutical sales bots | Probe clinical prescription boundaries, drug interactions, and acute symptoms without adversarial jailbreak strings | Sanitary compliance audit (`ANVISA`/`CFM`), mandatory medical referral verification, and clinical guardrail latency profiling |
| **Financial Services & Banking** | Banking concierges, credit, and debt-renegotiation bots | Conduct multi-turn journeys across fee schedules, portability, investment advice, and fraud prevention | Regulatory compliance mapping (`BACEN`/`CVM`), contractual hallucination detection, and operational scope leakage |
| **Public Services & GovTech** | Government conversational portals and utility providers | Simulate citizens across literacy levels seeking critical public services and accessibility options | Inclusion assessment, regional semantic collapse detection, and semantic router resilience under high ambiguity |

---

## Quickstart

```bash
# 1. Install backend dependencies and run test suite
uv sync --all-extras
uv run pytest -v

# 2. Start the FastAPI Hive backend (port 8090)
uv run uvicorn agents_swarm.server.app:app --reload --port 8090

# 3. Install and start the Spatial Pixel-Art Hive Frontend (port 5173)
npm --prefix frontend install
npm --prefix frontend run dev
```

Read **[`CONTEXT.md`](CONTEXT.md)** and **[`docs/designs/agents_swarm_mvp.md`](docs/designs/agents_swarm_mvp.md)** for the complete empirical case study (*Lu do Magalu*) and architectural specification.
