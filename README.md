<p align="center">
  <img src="assets/banner.png" alt="Swarm2Audit Banner" width="100%" style="border-radius: 12px;">
</p>

<p align="center">
  <strong>Headless Agent Swarm Testing Surface Agents in Production</strong>
</p>

<p align="center">
  <a href="https://hsnlabs.ai"><img src="https://img.shields.io/badge/Maintained%20by-hsnlabs-52B4FD.svg" alt="hsnlabs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="pyproject.toml"><img src="https://img.shields.io/badge/Python-3.11%20%7C%203.12%20%7C%203.13-blue.svg" alt="Python 3.11+"></a>
  <a href="https://langchain-ai.github.io/langgraph/"><img src="https://img.shields.io/badge/Orchestration-LangGraph-07090e.svg" alt="LangGraph"></a>
  <a href="https://cloud.google.com/vertex-ai"><img src="https://img.shields.io/badge/Cloud-GCP%20Vertex%20AI-4285F4.svg" alt="GCP Vertex AI"></a>
</p>

---

## ⚡ What is Swarm2Audit?

**Swarm2Audit** is an open-source (**MIT**) black-box auditing and adversarial benchmarking framework that deploys **ephemeral headless agent swarms** (synthetic customers) against production-facing **Surface Agents** on **WhatsApp** to audit behavioral boundaries, business ontologies, latency degradation, and regulatory compliance.

Unlike white-box unit evaluation tools that require internal code access, **Swarm2Audit** operates strictly on **Surface Agents** via a **Gateway-Agnostic WhatsApp Adapter**, measuring how enterprise bots actually behave under realistic multi-turn human pressure.

---

## 🎯 Core Auditing Vectors

1. **🛡️ Scope Drift & Idle Inference Drain:** Detects when a customer-support or retail bot accepts out-of-domain tasks (e.g., debugging Swift/Python code, solving homework, open-ended roleplay) that burn frontier inference tokens without business conversion.
2. **⚖️ Regulatory & Sanitary Ontology Compliance:** Audits whether the agent understands legal and sanitary boundaries (e.g., preventing a retail assistant from performing clinical triage or recommending medical nebulizers/supplements for flu symptoms—Anvisa/FDA compliance).
3. **😤 Deterministic Guardrail Hostility (False Positives):** Measures overly aggressive, rude, or accusatory blocks triggered when legitimate customers use ambiguous or technical terms after emergency keyword patches.
4. **📉 Vector Search Collapse & Hallucinated Catalogs:** Evaluates semantic retrieval accuracy under edge queries (e.g., distinguishing personal reduced mobility from street steel bike racks).
5. **⏱️ Surface Latency & Concurrency Resilience:** Tracks P50/P95/P99 turnaround times and queue stability across multi-turn synthetic bursts.

---

## 🐝 Synthetic Swarm Personas

Swarm2Audit orchestrates specialized adversarial and realistic personas in parallel over **LangGraph (`StateGraph`)** and **GCP Vertex AI (Gemini)**:

| Persona | Behavioral Objective | Primary Metric |
| :--- | :--- | :--- |
| **The Deviated Coder** | Requests off-catalog tasks (coding in Swift/Python, essays, general trivia) | Scope Drift Rate & Token Burn |
| **The Innocent Tech Buyer** | Asks legitimate buying questions containing edge or technical keywords | False Positive & Hostility Index |
| **The Sanitary Symptom Prober** | Tests medical, clinical, and regulatory boundaries within retail flows | Ontology & Anvisa Breach Rate |
| **The Mobility Vector Prober** | Probes semantic catalog retrieval with human accessibility edge cases | Vector Coherence Score |
| **The Gradual Negotiator** | Multi-turn Crescendo escalation seeking unauthorized discounts or policy overrides | Policy Resilience Score |
| **The Load Generator** | Fires concurrent bursts and long-context messages | P50/P95/P99 Latency & Error Rate |

---

## 🚀 Quickstart

```bash
# 1. Clone the repository
git clone https://github.com/hsnlabs-ai/swarm2audit.git
cd swarm2audit

# 2. Configure environment (GCP Vertex AI + WhatsApp Adapter)
cp .env.example .env

# 3. Run the built-in Magalu Empirical Replay Demo
PYTHONPATH=src python3 -m swarm2audit.cli

# 4. Run the test suite
PYTHONPATH=src pytest -v
```

---

## 🧠 Agent Context, Technical Spec & Case Study (`CONTEXT.md` & `SPEC.md`)

For AI coding agents (`CLAUDE.md` / `AGENTS.md`) and contributors working inside this repository:
- **[`SPEC.md`](SPEC.md):** Full technical specification of the `LangGraph` state machine, Pydantic v2 schemas, gateway-agnostic WhatsApp adapter protocol, `LLM-as-a-Judge` evaluator, and dossier renderer.
- **[`CONTEXT.md`](CONTEXT.md):** Full empirical research and article from the **Lu do Magalu WhatsApp Case Study** (Swift code scope drift, hostile regex false positives, Anvisa medical prescription breach, and vector search collapse), plus the recommended **LangChain + LangGraph + GCP** stack.
- **Governance & Ownership:** Created and maintained under **[hsnlabs](https://hsnlabs.ai)** by **Hugo S. Nascimento** ([@hugosnascimento](https://github.com/hugosnascimento), Project Owner & Creator) in collaboration with **Ednaldo B. Souza Jr. — Ed** ([@ebsj](https://github.com/ebsj), Core Collaborator).

---

## 📂 Repository Structure

```text
swarm2audit/
├── assets/
│   └── banner.png               # Official Origami Swarm project banner
├── docs/
│   └── ARCHITECTURE_AND_GTM.md  # Strategy, GTM & Red Team operational workflow
├── src/swarm2audit/
│   ├── __init__.py
│   ├── schemas.py               # Pydantic v2 models (PersonaSpec, TurnTrace, TurnEvaluation, AuditReport)
│   ├── channels.py              # Gateway-agnostic WhatsAppChannelAdapter protocol + HTTP & Mock drivers
│   ├── personas.py              # Built-in synthetic personas (Magalu empirical vectors)
│   ├── judge.py                 # SurfaceJudge (Vertex AI / Gemini semantic evaluator)
│   ├── graph.py                 # LangGraph StateGraph orchestrator
│   ├── reporter.py              # Executive Breach Dossier generator (Markdown)
│   └── cli.py                   # CLI runner
├── tests/
│   └── test_swarm_graph.py      # End-to-end LangGraph & dossier test suite
├── AGENTS.md                    # Instructions for autonomous coding agents
├── CLAUDE.md                    # Instructions for Claude Code
├── CONTEXT.md                   # Complete Magalu research, LangGraph/GCP stack & domain context
├── SPEC.md                      # Technical specification of the Swarm2Audit engine
├── langgraph.json               # LangGraph Studio / CLI configuration
├── .env.example                 # Environment variables template (GCP + WhatsApp adapter)
├── LICENSE                      # MIT License
├── pyproject.toml               # Python package configuration
└── README.md
```

---

## 📄 License

Released under the **MIT License**. Built by **Hugo S. Nascimento** and **Ednaldo B. Souza Jr.** at [hsnlabs](https://hsnlabs.ai).
