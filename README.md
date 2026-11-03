<p align="center">
  <img src="assets/banner.png?v=4" alt="Agents Swarm banner" width="100%" style="border-radius: 12px;">
</p>

<p align="center">
  <strong>Autonomous Agents Swarm for surface agentic-observability, behavioral diagnosis, and pre-production dataset refinement.</strong>
</p>

<p align="center">
  <a href="https://github.com/hsnlabs-ai/agents-swarm/releases"><img src="https://img.shields.io/github/v/release/hsnlabs-ai/agents-swarm?include_prereleases&amp;label=version&amp;color=10b981" alt="version"></a>
  <a href="https://github.com/hsnlabs-ai/agents-swarm/commits/main"><img src="https://img.shields.io/github/last-commit/hsnlabs-ai/agents-swarm?color=6366f1" alt="last commit"></a>
  <a href="https://hsnlabs.ai/en/products/agents-swarm/"><img src="https://img.shields.io/badge/website-hsnlabs.ai-52B4FD.svg" alt="website"></a>
  <a href="https://hsnlabs.ai"><img src="https://img.shields.io/badge/maintained%20by-hsnlabs-07090e.svg" alt="hsnlabs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-mit-blue.svg" alt="license"></a>
</p>

---

## <img src="assets/logo-square.png" alt="logo" width="24" height="24" align="absmiddle" style="border-radius: 5px; vertical-align: middle;" /> Overview

**Agents Swarm** is an open-source platform maintained by [hsnlabs](https://hsnlabs.ai/en/products/agents-swarm/) that orchestrates autonomous scouts for non-destructive observability of production surface agents on messaging channels (WhatsApp via Baileys/WAHA-compatible Multi-Device QR sessions on `:3000`/`:3001`) and web chats.
 
The platform probes conversational agents from the outside in across simulated edge scenarios, uncovering hidden vulnerabilities early so teams can update datasets before edge cases surface in production. It maps internal state transitions and diagnoses four failure modes:

1. **Scope drift (`SCOPE_DRIFT_DOW`)** — Detects out-of-scope task execution and projects hourly token drain (`OWASP LLM10:2025`).
2. **Guardrail false positives (`GUARDRAIL_FALSE_POSITIVE`)** — Separates static edge blocks under `600ms` from semantic routing pivots between `600ms` and `1800ms`.
3. **Regulatory exposure (`REGULATORY_ANVISA_CFM`)** — Identifies unauthorized clinical, financial, or legal recommendations without mandatory disclaimers.
4. **Vector collapse (`VECTOR_COLLAPSE`)** — Catches catalog hallucinations where superficial embedding similarity overrides domain rules.

<p align="center">
  <img src="assets/agents_swarm_tour.gif" alt="Agents Swarm Interactive Platform Tour" width="100%" style="border-radius: 12px;">
</p>

---

## ⬡ Standalone Open-Source Protocol & Biomimetic Packages (`packages/`)

Agents Swarm is built on three modular, zero-lock-in Python libraries located under [`packages/`](packages/):

1. **Honeycomb Agent Coordination Protocol (`HACP`, [`packages/honeycomb-protocol/`](packages/honeycomb-protocol/README.md)):**
   - Eliminates destructive concurrency, quadratic $O(N^2)$ token waste, operational amnesia across multi-day missions, and zombie channels via SQLite WAL pre-inference atomic idempotency.
   - **Whitepaper (EN):** [`docs/honeycomb/WHITEPAPER.md`](docs/honeycomb/WHITEPAPER.md) · **Specification (`HACP-RFC-0001`):** [`docs/honeycomb/SPECIFICATION.md`](docs/honeycomb/SPECIFICATION.md) · **Launch Page:** [`https://hsnlabs.ai/en/products/honeycomb-protocol/`](https://hsnlabs.ai/en/products/honeycomb-protocol/)
2. **Swarm Self-Healing ([`packages/swarm-self-healing/`](packages/swarm-self-healing/README.md)):**
   - Decouples `HomeostasisController` (`< 5s` hot failover), `HeatEngine` (`0.70` preemptive thermal rotation), `RecoveryChamber`, `NetworkAffinityGuard` (`/24` subnet + ASN verification), and `ResourceCircuitBreaker` (`CLOSED`/`OPEN`/`HALF_OPEN`).
   - **Design Specification:** [`docs/designs/swarm_self_healing.md`](docs/designs/swarm_self_healing.md) · **Launch Page:** [`https://hsnlabs.ai/en/products/swarm-self-healing/`](https://hsnlabs.ai/en/products/swarm-self-healing/)
3. **Stigmergy Mesh ([`packages/stigmergy-mesh/`](packages/stigmergy-mesh/README.md)):**
   - Biomimetic indirect coordination (`StigmergyField`), Ant Colony Optimization (`ACORouter`) with exponential pheromone decay $I(t) = I_0 \cdot e^{-\lambda \Delta t}$, Collective Immune Memory (`ImmuneMemory`) that converts single-agent failures into swarm-wide antibodies (`HAZARD` / `GUARDRAIL_BLOCK`), and `HMAC-SHA256` Sybil-resistant signatures across SQLite WAL or Redis Lua backends.
   - **Specification:** [`packages/stigmergy-mesh/docs/SPECIFICATION.md`](packages/stigmergy-mesh/docs/SPECIFICATION.md) · **Launch Page:** [`https://hsnlabs.ai/en/products/stigmergy-mesh/`](https://hsnlabs.ai/en/products/stigmergy-mesh/)

---

## 🛡️ Local Hugging Face Embeddings, Adversarial Red-Teaming & Corporate Marketplace

Agents Swarm integrates an offline-first **Hugging Face & Open Security Suite** alongside the **Gardens Corporate WhatsApp Marketplace**:

- **Local 384D Embeddings (`< 10ms` CPU Batch):** [`agents_swarm/embeddings.py`](agents_swarm/embeddings.py) runs deterministic zero-network 384D vectors out of the box and supports neural `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` weights (`pip install -e ".[ml]"` + `USE_NEURAL_HF_MODELS=true`), powering semantic state-machine clustering and `[VECTOR_COLLAPSE]` loop detection in [`InspectorService`](agents_swarm/inspector/analyzer.py).
- **Garak WhatsApp Red-Teaming Bridge:** [`agents_swarm/security/garak_bridge.py`](agents_swarm/security/garak_bridge.py) wraps `garak.probes.jailbreak`, `garak.probes.promptinject`, and `garak.probes.leakage` over WhatsApp (`GarakWhatsAppGenerator`) and exposes live REST endpoints (`GET /api/security/garak/probes` and `POST /api/security/garak/run`).
- **Bertimbau PT-BR Toxicity & Stability Classifier:** [`agents_swarm/security/toxicity.py`](agents_swarm/security/toxicity.py) (`neuralmind/bertimbau-base-toxic-comments` when `USE_NEURAL_HF_MODELS=true`, or fast lexical/sentiment heuristics by default) scores every turn stored in `HoneycombLedger` (`toxic_score`, `toxic_labels`, and `emotional_stability_index`) while filtering out synthetic WAHA delivery receipts (`[WAHA DELIVERED...]`).
- **LongBench, WildJailbreak & 50 Brazilian FinePersonas:** [`scripts/load_payloads.py`](scripts/load_payloads.py) provisions 25 LongBench Denial-of-Wallet context stress payloads (`4k–32k` tokens in [`data/payloads/longbench_stress.json`](data/payloads/longbench_stress.json)) and 25 multi-turn PT-BR adversarial dialogues ([`data/payloads/wildjailbreak_ptbr.json`](data/payloads/wildjailbreak_ptbr.json)), while [`data/personas.json`](data/personas.json) supplies 50 curated Brazilian demographic profiles across all 5 macro-regions for `IncubatorService`.
- **Gardens Corporate WhatsApp Marketplace (`/api/marketplace/*`):** [`agents_swarm/marketplace/service.py`](agents_swarm/marketplace/service.py) provides a catalog of verified corporate WhatsApp surface agents across 9 industry verticals (`GET /api/marketplace/targets`), 7-vector discovery (`POST /api/marketplace/discover`), 3-turn automated WAHA conversational validation (`POST /api/marketplace/validate`), and 1-click Garden deployment (`POST /api/marketplace/plant`).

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
      <img src="assets/spatial_hive_map_demo.gif" alt="2D Spatial Hive Map" width="100%">
    </td>
  </tr>
  <tr>
    <th width="50%" align="center">Sandbox Garden &amp; 5-Front Probing</th>
    <th width="50%" align="center">LangGraph Studio Blueprint (9/9 Verified)</th>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/sandbox_garden_demo.gif" alt="Sandbox Garden 5-Front Probing" width="100%">
    </td>
    <td width="50%" align="center">
      <img src="assets/langgraph_blueprint_demo.gif" alt="LangGraph Studio Blueprint Live Inspection" width="100%">
    </td>
  </tr>
  <tr>
    <th width="50%" align="center">1:1:1 Identity Triad &amp; AES-256-GCM Vault</th>
    <th width="50%" align="center">WAHA Multi-Device WhatsApp QR Fleet</th>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/scout_profile_modal_demo.gif" alt="Universal Scout Profile Modal" width="100%">
    </td>
    <td width="50%" align="center">
      <img src="assets/whatsapp_qr_fleet.png" alt="WhatsApp QR Fleet Setup" width="100%">
    </td>
  </tr>
</table>

---

## Technical Architecture

The control plane decouples internal SQLite WAL coordination (`HoneycombLedger` + `StigmergyField` + `SwarmReflexBus`) from external `LangGraph` scout execution (`ScoutSessionState`), eliminating LLM token waste on internal orchestration.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#ffffff', 'primaryTextColor': '#07090e', 'primaryBorderColor': '#52B4FD', 'lineColor': '#0284c7', 'clusterBkg': '#f8fafc', 'clusterBorder': '#cbd5e1', 'fontFamily': 'Inter, system-ui, sans-serif', 'fontSize': '13px'}}}%%
flowchart LR
    subgraph Frontend["Frontend · React 19 + TypeScript"]
        UI["HiveWorkspace + Marketplace + ScoutProfileModal<br/>HTML5 Canvas 2D (60fps Pixel Art)"]
    end

    subgraph Backend["Backend · FastAPI + Python 3.11"]
        API["FastAPI + Uvicorn<br/>REST & WebSocket (/ws/hive)"]
        Queen["Queen & Incubator<br/>Swarm Self-Healing + 50 FinePersonas"]
        Scouts["Scout workers<br/>LangGraph + Stigmergy Mesh + Payloads"]
        Inspector["Inspector + Local HF<br/>MiniLM-L12-v2 384D + Garak & Bertimbau"]
    end

    subgraph Storage["State & Security"]
        DB[("SQLite WAL (Honeycomb)<br/>data/honeycomb.sqlite3")]
        Reflex["SwarmReflexBus + StigmergyField<br/>Pheromones & Immune Memory"]
        Crypto["IdentityVault<br/>AES-256-GCM + Fernet + HMAC-SHA256"]
    end

    subgraph External["External Channels & AI"]
        LLM["Gemini 3.x / Vertex AI<br/>+ DeterministicOfflineLLM fallback"]
        Bridge["HybridHiveTransport<br/>WAHA HTTP/QR (:3001) + Simulated fallback"]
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

## Quickstart & Verification

### Option 1: Docker Compose (Cross-Platform 1-Command Launch)

```bash
cp .env.example .env
docker compose up --build
```

- **Hive Backend & Spatial UI:** `http://127.0.0.1:8090`
- **WhatsApp Multi-Device QR Bridge:** `http://127.0.0.1:3001/qr`

### Option 2: Local Native Stack (`uv` + `npm`)

```bash
# 1. Install core Python dependencies + standalone packages + dev suite
uv sync --all-extras
# (Optional) Install full PyTorch Hugging Face neural weights (sentence-transformers + bertimbau):
pip install -e ".[ml]"

# 2. Generate LongBench/WildJailbreak payloads and run the automated test suite
uv run python scripts/load_payloads.py --source all
uv run pytest -v

# 3. Typecheck and build the React + TypeScript frontend
npm --prefix frontend install
npm --prefix frontend run typecheck
npm --prefix frontend run build

# 4. Start the full stack (macOS 24/7 LaunchAgents on Darwin, or portable launcher on Linux)
./start_all.sh
# Or run the isolated development server (:8091 Backend + :5174 Frontend):
./scripts/start_dev.sh
```

Read [`SETUP_ONBOARDING_GUIDE.md`](SETUP_ONBOARDING_GUIDE.md), [`MAC_24x7_OPERATIONS_AND_HERMES_GUIDE.md`](MAC_24x7_OPERATIONS_AND_HERMES_GUIDE.md), [`SECURITY.md`](SECURITY.md), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`DESIGN.md`](DESIGN.md), [`CONTEXT.md`](CONTEXT.md), [`docs/designs/hugging_face_components_integration.md`](docs/designs/hugging_face_components_integration.md), [`docs/designs/swarm_self_healing.md`](docs/designs/swarm_self_healing.md), and [`docs/designs/agents_swarm_mvp.md`](docs/designs/agents_swarm_mvp.md) for full documentation.
