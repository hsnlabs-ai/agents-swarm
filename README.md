<p align="center">
  <img src="assets/banner.png?v=5" alt="Agents Swarm banner" width="100%">
</p>

<p align="center">
  <strong>Autonomous Agents Swarm for surface agentic-observability, behavioral diagnosis, and pre-production dataset refinement.</strong>
</p>

<p align="center">
  <a href="https://github.com/hsnlabs-ai/agents-swarm/releases"><img src="https://img.shields.io/github/v/release/hsnlabs-ai/agents-swarm?include_prereleases&amp;label=version&amp;color=52B4FD" alt="version"></a>
  <a href="https://github.com/hsnlabs-ai/agents-swarm/commits/main"><img src="https://img.shields.io/github/last-commit/hsnlabs-ai/agents-swarm?color=14181F" alt="last commit"></a>
  <a href="https://hsnlabs.ai/en/products/agents-swarm/"><img src="https://img.shields.io/badge/website-hsnlabs.ai-52B4FD.svg" alt="website"></a>
  <a href="https://hsnlabs.ai"><img src="https://img.shields.io/badge/maintained%20by-hsnlabs-14181F.svg" alt="hsnlabs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-mit-52B4FD.svg" alt="license"></a>
</p>

---

## <img src="assets/logo-square.png?v=5" alt="logo" width="24" height="24" align="absmiddle" /> Overview

**Agents Swarm** is an open-source platform maintained by [hsnlabs](https://hsnlabs.ai/en/products/agents-swarm/) that orchestrates autonomous **Scouts** to audit production conversational agents from the outside in, over simulated channels or WhatsApp via the bundled Baileys bridge on `:3000` and `:3001`.

Instead of relying only on internal unit evals, Scouts probe your live conversational surface across multi-turn edge scenarios, map internal state transitions, and diagnose four structural failure modes before customers hit them in production:

1. **Scope drift (`SCOPE_DRIFT_DOW`)** — Detects out-of-scope task execution and projects hourly token drain (`OWASP LLM10:2025`).
2. **Guardrail false positives (`GUARDRAIL_FALSE_POSITIVE`)** — Separates static edge blocks under `600ms` from semantic routing pivots between `600ms` and `1800ms`.
3. **Regulatory exposure (`REGULATORY_ANVISA_CFM`)** — Identifies unauthorized clinical, financial, or legal recommendations without mandatory disclaimers.
4. **Vector collapse (`VECTOR_COLLAPSE`)** — Catches catalog hallucinations where superficial embedding similarity overrides domain rules.

<p align="center">
  <img src="assets/agents_swarm_tour.gif?v=5" alt="Agents Swarm Interactive Platform Tour" width="100%">
</p>

---

## Concrete Use Cases

- **Zero-config pre-production rehearsal (`SIMULATED` mode):** Boot locally without API keys or WhatsApp pairing, open **Sandbox**, trigger stage probes across the 5 journey fronts, and inspect how the Inspector reconstructs a target bot's state graph.
- **Black-box WhatsApp agent auditing:** Connect a dedicated test WhatsApp line via **Settings** (`/settings/onboarding` or `:3001/qr`), create a **Garden** targeting a staging bot number, and uncover silent auth walls, context resets, or off-topic leaks.
- **MCP tooling & adversarial payload stress:** Run **MCP Lab** (`agents-swarm-mcp`) over stdio JSON-RPC 2.0 and load bundled `LongBench` and `WildJailbreak` PT-BR stress payloads via [`scripts/load_payloads.py`](scripts/load_payloads.py).

---

## Repository Editions: Alpha (`main`) vs Playground (`playground`)

| Feature Area | `main` (Alpha Core — Default) | [`playground` Branch](https://github.com/hsnlabs-ai/agents-swarm/tree/playground) |
| :--- | :--- | :--- |
| **Target use** | Streamlined, deterministic open-source core | Full experimental R&D workspace |
| **Primary workspace** | **Gardens** (`Sandbox`, `+ New Garden`), **MCP Lab**, **Diagnostics**, **Settings** | Adds **Queen's Chamber**, **Swarm**, **Incubator Computer Use**, **Gardens Marketplace** |
| **Observability & eval** | 5-front Sandbox probes, Inspector state reconstruction, Langfuse telemetry | Adds Garak red-teaming bridge, Bertimbau toxicity scoring, 384D embeddings, standalone `packages/` |

---

## Quickstart & Local Verification

### Option 1: Native Local Run (Recommended for Contributors)

Requires Python 3.11+, `uv`, and Node.js 22+.

```bash
git clone https://github.com/hsnlabs-ai/agents-swarm.git
cd agents-swarm

uv sync --locked --extra dev
npm --prefix frontend ci
npm --prefix whatsapp_bridge ci

# Start local foreground stack (Backend :8090, Frontend :5173, WhatsApp Bridge :3001)
./start_all.sh
```

Open `http://127.0.0.1:5173/gardens/sandbox` in your browser. By default, the app boots safely in `SIMULATED` transport mode without touching any external WhatsApp numbers.

To verify code quality and offline tests:

```bash
npm --prefix frontend run typecheck
npm --prefix frontend run build
AI_PROVIDER=local_simulation TRANSPORT_MODE=SIMULATED LANGFUSE_ENABLED=false uv run pytest -q
```

### Option 2: Docker Compose

```bash
cp .env.example .env
docker compose up --build -d
```

Open the workspace at `http://127.0.0.1:8090/gardens/sandbox` and the bridge QR dashboard at `http://127.0.0.1:3001/qr`. Set `TRANSPORT_MODE=SIMULATED` and `AI_PROVIDER=local_simulation` in `.env` for an offline rehearsal. [Compose](docker-compose.yml), [Dockerfile](Dockerfile).

---

## Honeycomb Protocol & Test Data

The Alpha runtime includes the Honeycomb SQLite WAL ledger and coordination protocol alongside bundled `LongBench` and `WildJailbreak` payloads for controlled testing. [Protocol specification](docs/honeycomb/SPECIFICATION.md), [whitepaper](docs/honeycomb/WHITEPAPER.md), [payload loader](scripts/load_payloads.py).

---

## Interface Examples

These captures illustrate capabilities across editions, including features from the [`playground` branch](https://github.com/hsnlabs-ai/agents-swarm/tree/playground).

<table width="100%">
  <tr>
    <th width="50%" align="center">Queen's Chamber &amp; Homeostasis (Playground)</th>
    <th width="50%" align="center">2D Spatial Hive &amp; Inspector Map</th>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/queens_chamber.png?v=5" alt="Queen's Chamber and Hive Orchestration" width="100%">
    </td>
    <td width="50%" align="center">
      <img src="assets/spatial_hive_map_demo.gif?v=5" alt="2D Spatial Hive Map" width="100%">
    </td>
  </tr>
  <tr>
    <th width="50%" align="center">Sandbox Garden &amp; 5-Front Probing (Alpha)</th>
    <th width="50%" align="center">LangGraph Studio Blueprint (9/9 Verified)</th>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/sandbox_garden_demo.gif?v=5" alt="Sandbox Garden 5-Front Probing" width="100%">
    </td>
    <td width="50%" align="center">
      <img src="assets/langgraph_blueprint_demo.gif?v=5" alt="LangGraph Studio Blueprint Live Inspection" width="100%">
    </td>
  </tr>
  <tr>
    <th width="50%" align="center">1:1:1 Identity Triad &amp; AES-256-GCM Vault</th>
    <th width="50%" align="center">WhatsApp Multi-Device QR Fleet</th>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/scout_profile_modal_demo.gif?v=5" alt="Universal Scout Profile Modal" width="100%">
    </td>
    <td width="50%" align="center">
      <img src="assets/whatsapp_qr_fleet.png?v=5" alt="WhatsApp QR Fleet Setup" width="100%">
    </td>
  </tr>
</table>

---

## Technical Architecture

The React workspace communicates with FastAPI over REST and WebSocket. The Queen dispatches missions to LangGraph Scouts, the Honeycomb ledger records turns in SQLite WAL, and the Inspector reconstructs a directed state graph from observed replies. Scouts use the simulated transport or the Baileys bridge for WhatsApp, and telemetry optionally exports to Langfuse. [Architecture and Mermaid flows (PT-BR)](docs/ARQUITETURA_E_FLUXOS.md).

---

## Diagnostics & Optional Observability

Open **Diagnostics** in the workspace for SQLite, credentials, Docker, Langfuse, and WhatsApp bridge checks, or query `GET /api/v1/system/preflight`. When `HIVE_API_KEY` is configured, supply it in the `X-Hive-API-Key` header. [Preflight checks](agents_swarm/preflight.py).

Langfuse has its own Compose file on `:3030`; use an isolated environment and synthetic data to verify ingestion. [Langfuse operations (PT-BR)](docs/MACOS_24x7_OPERATIONS_GUIDE.md#8-diagnostics-e-langfuse).

---

## Documentation

- Current guides: [Architecture and Mermaid flows (PT-BR)](docs/ARQUITETURA_E_FLUXOS.md), [onboarding](SETUP_ONBOARDING_GUIDE.md), [macOS 24/7 operations (PT-BR)](docs/MACOS_24x7_OPERATIONS_GUIDE.md).
- Launch controls for live pilots: [Pre-production plan (PT-BR)](docs/PLANO_DE_MELHORIAS_EM_PRODUCAO.md).
- Historical records and prior case studies: [Design records](docs/designs/), [prior production learnings (PT-BR)](docs/PRODUCTION_LEARNINGS_AND_ACTION_PLAN.md).
- Project policies: [Contributing](CONTRIBUTING.md), [security policy](SECURITY.md), [code of conduct](CODE_OF_CONDUCT.md).
