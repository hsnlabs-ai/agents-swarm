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

**Agents Swarm** is an open-source platform that orchestrates Scouts to study conversational agents. Alpha supports a simulated transport and WhatsApp via the Baileys bridge on `:3000` and `:3001`. [hsnlabs](https://hsnlabs.ai/en/products/agents-swarm/).

The platform probes conversational agents from the outside in across simulated edge scenarios, uncovering hidden vulnerabilities early so teams can update datasets before edge cases surface in production. It maps internal state transitions and diagnoses four failure modes:

1. **Scope drift (`SCOPE_DRIFT_DOW`)** — Detects out-of-scope task execution and projects hourly token drain (`OWASP LLM10:2025`).
2. **Guardrail false positives (`GUARDRAIL_FALSE_POSITIVE`)** — Separates static edge blocks under `600ms` from semantic routing pivots between `600ms` and `1800ms`.
3. **Regulatory exposure (`REGULATORY_ANVISA_CFM`)** — Identifies unauthorized clinical, financial, or legal recommendations without mandatory disclaimers.
4. **Vector collapse (`VECTOR_COLLAPSE`)** — Catches catalog hallucinations where superficial embedding similarity overrides domain rules.

<p align="center">
  <img src="assets/agents_swarm_tour.gif" alt="Agents Swarm Interactive Platform Tour" width="100%" style="border-radius: 12px;">
</p>

---

## Honeycomb protocol and test data

The Alpha runtime includes the Honeycomb ledger and coordination protocol. The Scout runtime can load the bundled LongBench and WildJailbreak payloads for controlled testing. [Protocol specification](docs/honeycomb/SPECIFICATION.md), [whitepaper](docs/honeycomb/WHITEPAPER.md), [payload loader](scripts/load_payloads.py).

---

## Interface examples

These captures show the project interface across editions, including features specific to Playground.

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

## Technical architecture

The React workspace talks to FastAPI over REST and WebSocket. The Queen dispatches missions to LangGraph Scouts, the Honeycomb ledger records turns in SQLite WAL, and the Inspector reconstructs a graph from observed replies. Scouts use the simulated transport or the Baileys bridge for WhatsApp. The LLM gateway sends generation and token usage telemetry to Langfuse when enabled. [Architecture and Mermaid flows (PT-BR)](docs/ARQUITETURA_E_FLUXOS.md).

## Quickstart and verification

For a local Docker run, use `docker compose up --build -d` from the repository root with ports `8090` and `3001` available. Open the workspace at `http://127.0.0.1:8090/gardens/sandbox` and the bridge dashboard at `http://127.0.0.1:3001/qr`. The image builds the frontend with the npm lockfile and installs the Python runtime from `uv.lock`. Set `TRANSPORT_MODE=SIMULATED` and `AI_PROVIDER=local_simulation` in `.env` for a rehearsal. [Compose](docker-compose.yml), [Dockerfile](Dockerfile).

For native development, use Python 3.11, `uv` and Node.js 22 as in CI. [CI workflow](.github/workflows/ci.yml).

```bash
uv sync --locked --extra dev
npm --prefix frontend ci
npm --prefix whatsapp_bridge ci
npm --prefix frontend run typecheck
npm --prefix frontend run build
AI_PROVIDER=local_simulation TRANSPORT_MODE=SIMULATED LANGFUSE_ENABLED=false uv run pytest -q
```

Use `./scripts/start_dev.sh` to start the development backend on `:8091` and the frontend on `:5174`. The script uses a separate SQLite database and can share the host WhatsApp bridge and vault configuration. For a Stable rehearsal, use a dedicated macOS host or confirm that ports `5173`, `8090`, `3000` and `3001` are free before running `./start_all.sh`. The installer can terminate processes on the Stable ports. [macOS operations guide (PT-BR)](docs/MACOS_24x7_OPERATIONS_GUIDE.md).

In a test workspace, hold **Shift** or **Alt** while clicking **Updates**, then click **Restart** after the simulated progress finishes. The page reloads and opens **What’s New**, which reads the release notes from the changelog. To annotate a Garden, open **New Garden**, choose **Draw with Framey**, draw on the canvas, and click **Anexar ao Chat**. The form shows a local preview and adds a stroke-count note to the Garden description. [Onboarding](SETUP_ONBOARDING_GUIDE.md), [macOS promotion](docs/MACOS_24x7_OPERATIONS_GUIDE.md#4-promoção-e-rollback-do-aplicativo).

## Diagnostics and optional observability

Open **Diagnostics** in the workspace for SQLite, credentials, Docker, Langfuse and WhatsApp bridge checks. The report is available at `GET /api/v1/system/preflight`. With `HIVE_API_KEY` configured, supply it in the `X-Hive-API-Key` header when querying the endpoint directly. [Preflight checks](agents_swarm/preflight.py).

Langfuse has its own Compose file and runs on `:3030`. Use an isolated environment and synthetic data to verify ingestion. The bundled stack uses local bootstrap credentials, and traces marked public by the runtime can include messages. [Langfuse operations (PT-BR)](docs/MACOS_24x7_OPERATIONS_GUIDE.md#8-diagnostics-e-langfuse).

## Documentation

- Current Alpha guides. [Architecture and Mermaid flows (PT-BR)](docs/ARQUITETURA_E_FLUXOS.md), [onboarding](SETUP_ONBOARDING_GUIDE.md), [macOS operations (PT-BR)](docs/MACOS_24x7_OPERATIONS_GUIDE.md).
- Launch criteria for the single-message pilot on macOS Stable. [Pre-production plan (PT-BR)](docs/PLANO_DE_MELHORIAS_EM_PRODUCAO.md).
- Historical references for earlier designs and experiments. [Design records](docs/designs/), [prior production learnings (PT-BR)](docs/PRODUCTION_LEARNINGS_AND_ACTION_PLAN.md).
- Project policies. [Security policy](SECURITY.md), [contribution guide](CONTRIBUTING.md).
