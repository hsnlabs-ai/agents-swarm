<p align="center">
  <img src="assets/banner.png" alt="Swarm2Audit Banner" width="100%" style="border-radius: 12px;">
</p>

<p align="center">
  <strong>Headless Agent Swarm Testing Surface Agents in Production</strong>
</p>

<p align="center">
  <a href="https://hsnlabs.ai"><img src="https://img.shields.io/badge/Maintained%20by-hsnlabs-52B4FD.svg" alt="hsnlabs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
</p>

---

## ⚡ About Swarm2Audit

**Swarm2Audit** is an open-source (**MIT**) project under **[hsnlabs](https://hsnlabs.ai)** focused on deploying **headless agent swarms** (synthetic users) to test, benchmark, and audit **Surface Agents in production** (conversational bots on WhatsApp, web chats, and messaging channels).

Instead of relying on internal source-code access, **Swarm2Audit** evaluates production bots from the outside in (black-box surface testing), helping engineering and governance teams identify:
- **Scope Drift & Unnecessary Inference Drain** (accepting tasks outside business scope).
- **Regulatory, Sanitary & Legal Boundary Risks** (e.g., unauthorized clinical or compliance advice).
- **Guardrail False Positives & Hostile Tone** (overly aggressive blocks hurting legitimate buyers).
- **Semantic & Vector Search Collapse** (catalog hallucinations under ambiguous user requests).
- **Surface Latency & Turnaround Resilience** under multi-turn interactions.

---

## 🧭 Context & Empirical Case Study (`CONTEXT.md`)

Read **[`CONTEXT.md`](CONTEXT.md)** for the complete background that inspired this project, including:
1. **The Empirical Case Study (Lu do Magalu on WhatsApp):** The full technical teardown, real test transcripts, OSINT stack analysis, and failure patterns observed in production.
2. **Open Architecture & Available Resources:** Initial ideas and available cloud/tooling resources (such as active GCP credits and agent harnesses) completely open for architectural exploration and co-design.

---

## 👥 Project Governance

- **Organization:** [hsnlabs](https://hsnlabs.ai) (`hsnlabs-ai`)
- **Creator & Project Owner:** **Hugo S. Nascimento** ([@hugosnascimento](https://github.com/hugosnascimento))
- **Core Collaborator:** **Ednaldo B. Souza Jr. — Ed** ([@ebsj](https://github.com/ebsj))
- **License:** [MIT License](LICENSE)
