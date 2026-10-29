# AGENTS.md — Operational Instructions for AI Coding Agents

> **Read Order:** Always read `SPEC.md` and `CONTEXT.md` before writing or modifying code.

## 1. Project Identity & Scope (Strict Invariants)
- **Project Name:** `Swarm2Audit` (`hsnlabs-ai/swarm2audit`)
- **License:** 100% Open Source **MIT**
- **Governance:** Created and owned by **Hugo S. Nascimento** (`@hugosnascimento`, Founder & CPTO @ **hsnlabs**), co-built with **Ednaldo B. Souza Jr. — Ed** (`@ebsj`, Core Collaborator).
- **Single Focus (100% Offensive Surface Auditing):**
  - `Swarm2Audit` focuses **strictly** on **Headless Agent Swarms Testing Surface Agents in Production** (black-box adversarial probing, surface benchmarking, and executive breach reporting).
  - **DO NOT** build defensive middleware SDKs or runtime firewalls inside this repository. Keep the codebase 100% focused on the **Swarm Auditing & Red Teaming Engine**.

## 2. Core Technical Stack
- **Orchestration:** `LangChain` + `LangGraph` (`StateGraph` with typed Pydantic/TypedDict state and turn-by-turn checkpointing).
- **Cloud & LLM Runtime:** **Google Cloud Platform (GCP)** using Hugo's active GCP credits:
  - `Vertex AI` (`gemini-2.5-flash` for synthetic customer personas, `gemini-2.5-pro` for `LLM-as-a-Judge` semantic evaluation).
  - Ephemeral execution via **GCP Cloud Run Jobs** or **E2B Sandboxes**.
- **Target Channel (MVP):** **WhatsApp** via a **Gateway-Agnostic Adapter Interface** (`WhatsAppChannelAdapter` protocol in `src/swarm2audit/channels/base.py`). Never hardcode a single WhatsApp gateway provider; all personas must talk through the abstract adapter so any driver (Evolution, Baileys, Meta Cloud API, Playwright Web, or HTTP bridge) can be plugged in via config.

## 3. Coding Conventions
- Python 3.11+, strict type hints, Pydantic v2 models for all schemas and LLM structured outputs.
- Keep it pragmatic, modular, and fast to iterate.
- Run `pytest` after every change to verify the graph and judge pipelines.
