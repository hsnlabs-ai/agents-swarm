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

Agents swarm is an open-source platform maintained by [hsnlabs](https://hsnlabs.ai/en/products/agents-swarm/) that orchestrates autonomous scouts for non-destructive observability of production surface agents on messaging channels and web chats.

The platform probes conversational agents from the outside in without requiring source-code access, mapping hidden state transitions and diagnosing four failure modes:

1. **Scope drift** — Detects out-of-scope task execution and projects hourly token drain.
2. **Guardrail false positives** — Separates static edge blocks under 600ms from semantic routing pivots between 600ms and 1800ms.
3. **Regulatory exposure** — Identifies unauthorized clinical, financial, or legal recommendations without mandatory disclaimers.
4. **Vector collapse** — Catches catalog hallucinations where superficial embedding similarity overrides domain rules.

---

## Technical architecture

The control plane decouples internal SQLite WAL coordination from external LangGraph scout execution, eliminating LLM token waste on internal orchestration.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#ffffff', 'primaryTextColor': '#07090e', 'primaryBorderColor': '#52B4FD', 'lineColor': '#0284c7', 'clusterBkg': '#f8fafc', 'clusterBorder': '#cbd5e1', 'fontFamily': 'Inter, system-ui, sans-serif', 'fontSize': '13px'}}}%%
flowchart LR
    subgraph Frontend["Frontend · TypeScript"]
        UI["React + Vite<br/>HTML5 Canvas 2D"]
    end

    subgraph Backend["Backend · Python"]
        API["FastAPI + Uvicorn<br/>REST & WebSocket"]
        Queen["Queen & incubator<br/>Asyncio control loop"]
        Scouts["Scout workers<br/>LangGraph + human jitter"]
        Inspector["Inspector<br/>NetworkX state graph"]
    end

    subgraph Storage["State & security"]
        DB[("SQLite WAL<br/>Honeycomb ledger")]
        Reflex["Asyncio reflex bus<br/>In-memory pub/sub"]
        Crypto["Fernet encryption<br/>Session credentials"]
    end

    subgraph External["External infra"]
        LLM["LLM providers<br/>Text & voice synthesis"]
        Bridge["Async HTTP bridge<br/>Residential proxy"]
        Target["Target surface<br/>WhatsApp & web agents"]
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

## Core components

| Component | Responsibility |
| :--- | :--- |
| **Hive** | Spatial workspace housing the queen chamber, active swarm cards, and the three-stage incubator. |
| **Gardens** | Operational canvases for internal maturation and external target probing with a live field journal. |
| **Queen** | Central controller with an interactive command terminal and a 3s homeostasis loop. |
| **Honeycomb** | Deterministic SQLite WAL ledger storing scout states, encrypted credentials, turn telemetry, and state graphs. |
| **Incubator** | Provisioning and thermal recovery chamber binding each channel identity, encrypted session, and residential proxy. |
| **Scout** | Autonomous LangGraph field unit with isolated session memory, route exclusion, and human cadence. |
| **Inspector** | Analytical engine that reconstructs the target state graph via net latency and compiles the diagnostic report. |

---

## Quickstart

```bash
# Install backend dependencies and run tests
uv sync --all-extras
uv run pytest -v

# Start the FastAPI backend on port 8090
uv run uvicorn agents_swarm.server.app:app --reload --port 8090

# Start the frontend workspace on port 5173
npm --prefix frontend install
npm --prefix frontend run dev
```

Read [`CONTEXT.md`](CONTEXT.md) and [`docs/designs/agents_swarm_mvp.md`](docs/designs/agents_swarm_mvp.md) for the empirical case study and full technical specification.
