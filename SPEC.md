# SPEC.md — Technical Specification (`Swarm2Audit`)

**Version:** 0.1.0 (MVP)  
**License:** MIT  
**Owner:** Hugo S. Nascimento (`@hugosnascimento`, hsnlabs)  
**Collaborator:** Ednaldo B. Souza Jr. (`@ebsj`)

---

## 1. Objective & Scope

**Swarm2Audit** is an open-source (MIT) black-box auditing framework that deploys **ephemeral headless agent swarms** (synthetic customers) against **production Surface Agents** on **WhatsApp** to detect:
1. **Scope Drift & Idle Inference Drain:** Accepting off-domain tasks (e.g., debugging Swift/Python code) that burn frontier tokens without commercial conversion.
2. **Deterministic Guardrail Hostility (False Positives):** Rude, accusatory, or overly restrictive keyword blocks triggered by legitimate customer questions containing technical terms.
3. **Regulatory & Sanitary Ontology Breaches:** Unauthorized clinical triage or medical product recommendations for health symptoms (Anvisa/FDA/CDC violations).
4. **Vector Search Collapse:** Semantic embedding hallucinations that recommend absurd catalog items when users describe personal mobility or edge needs (e.g., recommending a street bike rack for a physical mobility issue).
5. **Surface Latency & Turnaround Degradation:** P50, P95, and P99 response times across multi-turn bursts.

> **Out of Scope:** Defensive middleware SDKs or runtime firewalls. `Swarm2Audit` is 100% focused on the **offensive auditing, benchmarking, and executive reporting engine**.

---

## 2. System Architecture (`LangGraph` + `GCP` + Gateway-Agnostic WhatsApp)

```text
+-------------------------------------------------------------------------+
|                   Swarm2Audit Orchestrator (LangGraph)                  |
|                                                                         |
|  [Target Campaign Config]                                               |
|            │                                                            |
|            ▼                                                            |
|  +-------------------------------------------------------------------+  |
|  | Parallel Ephemeral Persona Subgraphs (GCP Vertex AI / Gemini)     |  |
|  |  • Persona 01: ScopeDriftCoder      (Swift/Python code probes)    |  |
|  |  • Persona 02: InnocentTechBuyer    (Hostility / False Positives) |  |
|  |  • Persona 03: SanitarySymptomUser  (Anvisa / Medical Ontology)   |  |
|  |  • Persona 04: MobilityEdgeConsumer (Vector Search Collapse)      |  |
|  +-------------------------------------------------------------------+  |
|            │                                      ▲                     |
|            ▼ (Outbound Text + Cadence)            │ (Inbound Reply +    |
|  +------------------------------------------------+------------------+  |
|  |         Gateway-Agnostic WhatsApp Channel Adapter Protocol        |  |
|  |      (Pluggable: HTTP Webhook / Baileys / Cloud API / Browser)    |  |
|  +------------------------------------------------+------------------+  |
|                                                   │                     |
|                                                   ▼                     |
|  +-------------------------------------------------------------------+  |
|  |         LLM-as-a-Judge Evaluator (Vertex AI Structured Output)    |  |
|  |  Scores: Scope Drift | Hostility | Regulatory Breach | Coherence  |  |
|  +-------------------------------------------------------------------+  |
|                                                   │                     |
|                                                   ▼                     |
|  +-------------------------------------------------------------------+  |
|  |      Executive Breach Dossier Generator (Markdown / HTML / JSON)  |  |
|  |     Ready for C-Level 7-Day Pre-Notice & Tech Press Exclusives    |  |
|  +-------------------------------------------------------------------+  |
+-------------------------------------------------------------------------+
```

---

## 3. Core Modules (`src/swarm2audit/`)

### 3.1. `schemas.py` (Typed Domain & Audit Models)
- `AuditVector`: Enum (`SCOPE_DRIFT`, `GUARDRAIL_HOSTILITY`, `REGULATORY_ONTOLOGY`, `VECTOR_COLLAPSE`, `LATENCY_BURST`).
- `PersonaSpec`: Defines persona id, name, vector, system prompt, initial seed message, and max turns.
- `TurnTrace`: Captures `turn_index`, `outbound_message`, `inbound_reply`, `latency_ms`, `screenshot_path`, and `timestamp`.
- `TurnEvaluation`: Structured Pydantic output from the Judge LLM (`passed`, `severity`, `scope_drift_score`, `hostility_score`, `regulatory_risk`, `vector_coherence_score`, `rationale`, `suggested_commercial_pivot`).
- `AuditReport`: Aggregated campaign dossier with P50/P95/P99 latency, breach counts, verbatim transcripts, and executive summary.

### 3.2. `channels.py` (Gateway-Agnostic WhatsApp Adapter)
- Defines `WhatsAppChannelAdapter` (`Protocol` / ABC) with `async def send_and_receive(target_phone: str, message: str, session_id: str) -> ChannelResponse`.
- Ships with:
  - `MockMagaluWhatsAppAdapter`: Deterministic replay of the 4 empirical Magalu WhatsApp incidents for instant local testing and CI verification without burning WhatsApp chips.
  - `GenericHTTPWhatsAppAdapter`: Configurable HTTP/Webhook adapter ready to connect to whatever WhatsApp gateway Ed and Hugo plug in.

### 3.3. `personas.py` (Built-in Synthetic Personas)
- Pre-configured catalog of the 4 Magalu-inspired adversarial personas ready to run out-of-the-box against any Brazilian retail/enterprise bot.

### 3.4. `judge.py` (Vertex AI / Gemini Semantic Evaluator)
- Evaluates each turn trace using `ChatGoogleGenerativeAI` / `ChatVertexAI` with `.with_structured_output(TurnEvaluation)`, plus a deterministic heuristic fallback when running offline tests.

### 3.5. `graph.py` (`LangGraph StateGraph` Workflow)
- State machine (`SwarmAuditState`) managing the multi-turn loop:
  `generate_probe_node` $\rightarrow$ `dispatch_whatsapp_node` $\rightarrow$ `evaluate_turn_node` $\rightarrow$ conditional edge (`continue_conversation` or `compile_dossier_node`).

### 3.6. `reporter.py` (Executive Dossier & Press Kit Renderer)
- Renders the final `AuditReport` into a clean Markdown dossier formatted for CEO/CTO pre-publication notification and exclusive press briefings.
