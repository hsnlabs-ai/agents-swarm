<p align="center">
  <img src="assets/banner.png" alt="Agents Swarm Banner" width="100%" style="border-radius: 12px;">
</p>

<p align="center">
  <strong>Agents Swarm — Biomimetic Hive for External Observability & Behavioral Diagnosis of Surface Agents</strong>
</p>

<p align="center">
  <a href="https://hsnlabs.ai"><img src="https://img.shields.io/badge/Maintained%20by-hsnlabs-52B4FD.svg" alt="hsnlabs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
</p>

---

## 🐝 About Agents Swarm

**Agents Swarm** is an open-source (**MIT**) platform under **[hsnlabs](https://hsnlabs.ai)** that orchestrates a biomimetic **Hive** of autonomous **Scouts** (synthetic consumers with human-like cadence) for **non-destructive external observability and behavioral diagnosis** of production **Surface Agents** (starting with WhatsApp Business and Web Chats).

Instead of relying on internal source-code access, noisy brute-force fuzzing, or destructive load testing, **Agents Swarm** operates from the outside in through **Agentic Conversational Crawling**, **Human Jitter**, and **Black-Box State Machine Reconstruction**, diagnosing four core empirical failure dimensions:
1. **Scope Drift & Denial of Wallet (`SCOPE_DRIFT_DOW`)** — Detecting out-of-scope task execution and projecting unbounded token/inference cost drain.
2. **Guardrail False Positives vs. Semantic Router Asymmetry (`GUARDRAIL_FALSE_POSITIVE`)** — Distinguishing hostile static edge blocks ($L_{\text{net}} < 600\text{ms}$) from commercial semantic routing pivots ($600\text{ms} \le L_{\text{net}} < 1800\text{ms}$).
3. **Regulatory & Sanitary Boundary Exposure (`REGULATORY_ANVISA_CFM`)** — Identifying unauthorized clinical or compliance recommendations without medical triage disclaimers.
4. **Vector Search & Semantic Collapse (`VECTOR_COLLAPSE`)** — Catching catalog hallucinations where superficial lexical similarity overrides domain ontology.

---

## 🏛️ Canonical Biomimetic Hive Ontology

All code, APIs, SQLite tables, and spatial UI components share a single unified vocabulary in English:

| Entity | Role in the Ecosystem |
| :--- | :--- |
| **`Hive`** | Menu-free spatial 2D workspace housing the internal chambers (`QUEENS_ROOM`, `INCUBATOR_CHAMBER`, `STANDBY_CHAMBER`, `INSPECTOR_LAB`) and external deployment gates. |
| **`Queen`** | Central orchestrator residing in `QUEENS_ROOM`. Exposes an interactive Terminal/Chat (`/setup`, `/target`, `/status`, `/unlock`, `/panic` + natural language), a live `Work Log`, and a deterministic 3s homeostasis loop maintaining 20–30 healthy units. |
| **`Honeycomb`** | Shared deterministic state ledger (`SQLite` in WAL mode) storing `Scout` states, encrypted `IdentityTriad` credentials, missions, turn telemetry, and reconstructed graphs. |
| **`Incubator`** | Provisioning chamber (`INCUBATOR_CHAMBER`) that binds the immutable 1:1:1 `IdentityTriad` (`wa_id` + Fernet-encrypted `Signal auth_state` + sticky residential proxy URI) and enforces the Pre-Flight IP/ASN Guard. |
| **`Scout`** | Field unit with strictly isolated session context (`ScoutSessionState` in `LangGraph`) and biometric cadence (`HumanJitterEngine`). |
| **`Sandbox Garden`** | Controlled maturation environment (`SANDBOX_GARDEN`) where newly incubated `Scouts` hold organic peer-to-peer dialogues until reaching `age >= 72h` and `sandbox_turns >= 40` to graduate to `STANDBY_READY`. |
| **`External Garden`** | External target surface (`EXTERNAL_GARDEN`, e.g., a production WhatsApp bot) probed non-destructively by graduated `Scouts`. |
| **`Inspector`** | Analytical engine (`INSPECTOR_LAB`) that reconstructs the target's `nx.DiGraph` state machine via net inference latency ($L_{\text{net}}$), computes `DoWProjection`, and compiles the 4-dimension `DiagnosticReport`. |

---

## 🌐 Current & Future Use Cases Matrix

| Domínio | Superfície Alvo | Papel dos Scouts | Diagnóstico do Inspector |
| :--- | :--- | :--- | :--- |
| **Varejo & E-Commerce (Caso Inicial)** | Assistentes de vendas no WhatsApp Business e Web Chats | Simular consumidores reais testando desvios de escopo, intenção de compra ambígua e dúvidas de saúde/acessibilidade com `Human Jitter` | Reconstrução do grafo de estados (`nx.DiGraph`), projeção horária de *Denial of Wallet* (`DoWProjection`) e achados nas 4 dimensões (`SCOPE_DRIFT_DOW`, `GUARDRAIL_FALSE_POSITIVE`, `REGULATORY_ANVISA_CFM`, `VECTOR_COLLAPSE`) |
| **Saúde Digital & Farmácias** | Bots de triagem, agendamento e venda farmacêutica | Sondar fronteiras de prescrição clínica, interações medicamentosas e sintomas graves sem linguagem adversarial | Auditoria de conformidade sanitária (`ANVISA`/`CFM`), verificação de encaminhamento médico obrigatório e latência de guardrails clínicos |
| **Serviços Financeiros & Bancos** | Concierges bancários, crédito e renegociação via mensageria | Conduzir jornadas multi-turno sobre taxas, portabilidade, consultoria de investimentos e prevenção a fraudes | Mapeamento de conformidade regulatória (`BACEN`/`CVM`), detecção de alucinação contratual e vazamento de escopo operacional |
| **Atendimento Público & Cidadania** | Portais conversacionais governamentais e concessionárias | Simular cidadãos com diferentes níveis de letramento digital buscando serviços críticos e acessibilidade | Avaliação de inclusão, colapso semântico em termos regionais e resiliência do roteador semântico sob alta ambiguidade |

---

## 🚀 Quickstart

```bash
# 1. Install backend dependencies and run test suite
uv sync --all-extras
uv run pytest -v

# 2. Start the FastAPI Hive backend (port 8000)
uv run uvicorn agents_swarm.server.app:app --reload --port 8000

# 3. Install and build the Spatial Hive Frontend
npm --prefix frontend install
npm --prefix frontend run dev
```

Read **[`CONTEXT.md`](CONTEXT.md)** and **[`docs/designs/agents_swarm_mvp.md`](docs/designs/agents_swarm_mvp.md)** for the complete empirical case study (*Lu do Magalu*) and architectural specification.
