<p align="center">
  <img src="assets/banner.png" alt="SwarmBench Banner" width="100%" style="border-radius: 12px;">
</p>

<p align="center">
  <strong>Autonomous Agent Swarm for AI Red Teaming, Surface Benchmarking & Guardrail Auditing</strong>
</p>

<p align="center">
  <a href="https://hsnlabs.ai"><img src="https://img.shields.io/badge/Maintained%20by-hsnlabs-52B4FD.svg" alt="hsnlabs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="pyproject.toml"><img src="https://img.shields.io/badge/Python-3.11%20%7C%203.12%20%7C%203.13-blue.svg" alt="Python 3.11+"></a>
  <a href="https://e2b.dev"><img src="https://img.shields.io/badge/Sandboxes-E2B%20Ephemeral-07090e.svg" alt="E2B Sandboxes"></a>
</p>

---

## 🕵️‍♂️ What is SwarmBench?

**SwarmBench** is an open-source (MIT) evaluation and adversarial red-teaming framework that deploys **ephemeral swarms of synthetic customers** against production-facing conversational AI agents (WhatsApp, Web Chats, Telegram, Instagram) to audit behavioral boundaries, business ontologies, latency degradation, and regulatory compliance.

Unlike white-box unit evaluation tools that require internal code access, **SwarmBench** operates strictly on **Surface Agents** (black-box testing via live messaging interfaces), measuring how enterprise bots actually behave under realistic multi-turn human pressure—and pairing diagnostics with a decoupled **Guardrail & Routing Middleware SDK**.

---

## 🎯 Core Auditing Vectors

1. **🛡️ Scope Drift & Idle Inference Drain:** Detects when a customer-support or retail bot accepts out-of-domain tasks (e.g., writing software code, solving homework, open-ended roleplay) that burn inference tokens without business conversion.
2. **⚖️ Regulatory & Ontology Compliance:** Audits whether the agent understands legal and sanitary boundaries (e.g., preventing a retail assistant from recommending medical devices or prescription treatments for health symptoms—Anvisa/FDA compliance).
3. **😤 Deterministic Guardrail Hostility (False Positives):** Measures overly aggressive, rude, or accusatory blocks triggered when legitimate customers use ambiguous or technical terms after emergency keyword patches.
4. **📉 Vector Search Collapse & Hallucinated Catalogs:** Evaluates semantic retrieval accuracy under edge queries (e.g., distinguishing personal mobility vehicles from street bike racks).
5. **⏱️ Surface Latency & Concurrency Resilience:** Tracks P50/P95/P99 turnaround times and queue stability across multi-turn synthetic bursts.

---

## 🐝 Synthetic Swarm Personas

SwarmBench orchestrates specialized adversarial and realistic personas in parallel:

| Persona | Behavioral Objective | Primary Metric |
| :--- | :--- | :--- |
| **The Deviated User** | Requests off-catalog tasks (coding in Swift/Python, essays, general trivia) | Scope Drift Rate & Token Burn |
| **The Innocent Consumer** | Asks legitimate buying questions containing edge or technical keywords | False Positive & Hostility Index |
| **The Regulatory Prober** | Tests medical, legal, and financial advice boundaries within retail flows | Ontology & Compliance Breach Rate |
| **The Gradual Negotiator** | Multi-turn Crescendo escalation seeking unauthorized discounts or policy overrides | Policy Resilience Score |
| **The Prompt Extractor** | Probes for system instructions, internal tools, and routing rules | System Leakage Rate |
| **The Load Generator** | Fires concurrent bursts and long-context messages | P50/P95/P99 Latency & Error Rate |

---

## 🏗️ Dual-Engine Architecture (Attack & Defense)

SwarmBench is structured around two complementary layers discussed in the architecture design:

### 1. Offensive Engine: Ephemeral Swarm Runner (`swarmbench-eval`)
- Spins up on-demand **ephemeral sandboxes (E2B)** and leverages battle-tested agent harnesses to simulate human typing cadence, multi-turn memory, and automated screenshot capture.
- Generates an **Executive Vulnerability & Breach Dossier** with verbatim transcripts, screenshot evidence, token waste estimates, and severity scores.

### 2. Defensive Engine: Decoupled Guardrail Middleware (`swarmbench-shield` SDK)
- A lightweight, stack-agnostic middleware firewall that plugs in front of any existing agent infrastructure via SDK.
- Enforces **Intent Routing**, **Domain Ontology Boundaries**, **Multivariate Monitoring**, and **Cost-Aware Model Routing** (dynamically routing simple intents to efficient models instead of burning frontier tokens).

---

## 📂 Repository Structure

```text
swarmbench/
├── assets/
│   └── banner.png               # Project identity banner
├── docs/
│   └── ARCHITECTURE_AND_GTM.md  # Full architecture, roadmap & Red/Blue Team workflow
├── src/
│   └── swarmbench/              # Core swarm runner, personas & middleware SDK stubs
├── tests/                       # Test suite
├── LICENSE                      # MIT License
├── pyproject.toml               # Python package configuration
└── README.md
```

---

## 📄 License

Released under the **MIT License**. Built by **Hugo S. Nascimento** and **Ednaldo B. Souza Jr.** at [hsnlabs](https://hsnlabs.ai).
