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

**Swarm2Audit** is an open-source (**MIT**) project under **[hsnlabs](https://hsnlabs.ai)** focused on deploying **headless agent swarms** (synthetic users with human-like cadence) to explore, map, and audit **Surface Agents in production** (conversational bots on WhatsApp, web chats, and messaging channels).

Instead of relying on internal source-code access or noisy brute-force fuzzing, **Swarm2Audit** evaluates production bots from the outside in through **Agentic Conversational Crawling & State Mapping**, helping engineering and governance teams identify:
- **Scope Drift & Unnecessary Inference Drain** (accepting tasks outside business scope or triggering expensive models unnecessarily).
- **Regulatory, Sanitary & Legal Boundary Risks** (e.g., unauthorized clinical or compliance advice).
- **Guardrail False Positives & Hostile Tone** (overly aggressive blocks hurting legitimate buyers).
- **Semantic & Vector Search Collapse** (catalog hallucinations under ambiguous user requests).
- **Inferred State Topology & Unbounded Consumption** (reconstructing the bot's conversation states, latency profiles, and potential *Denial of Wallet* exposure).

---

## 🧭 Discovery, Context & Empirical Case Study (`CONTEXT.md`)

We are currently in the **Discovery Phase** prior to formal Spec-Driven Design (**Elephant-Goldfish Model / EGM**). Read **[`CONTEXT.md`](CONTEXT.md)** for the complete background, including:
1. **Discovery Direction:** Moving from brute-force volume to **Agentic Conversational Crawling**, **Black-Box State Mapping**, and **Human Jitter** cadence, plus takeaways from open-source references (*Microsoft PyRIT*, *DeepMind Concordia*).
2. **The Empirical Case Study (Lu do Magalu on WhatsApp):** The full technical teardown, real test transcripts, OSINT stack analysis, and failure patterns observed in production.
3. **Open Architecture & Available Resources:** Initial ideas and available cloud/tooling resources (such as active GCP credits and agent harnesses) completely open for architectural exploration and co-design.
