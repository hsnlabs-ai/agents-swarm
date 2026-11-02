<div align="center">

# 🐜 Stigmergy Mesh

**Biomimetic Indirect Coordination & Collective Immune Memory for Multi-Agent Systems**

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3b82f6.svg)](https://www.python.org/)
[![Coverage: 96%](https://img.shields.io/badge/Coverage-96%25-10b981.svg)](tests/)
[![hsnlabs](https://img.shields.io/badge/hsnlabs-Distributed%20Systems%20%26%20Protocol%20Engineering-0f172a.svg)](https://hsnlabs.ai/en/products/stigmergy-mesh/)

[Official Product Page (EN)](https://hsnlabs.ai/en/products/stigmergy-mesh/) · [Página Oficial do Produto (PT-BR)](https://hsnlabs.ai/produtos/stigmergy-mesh/) · [Formal Specification](docs/SPECIFICATION.md) · [hsnlabs.ai](https://hsnlabs.ai)

</div>

---

## Overview

**Stigmergy Mesh** (`stigmergy-mesh`) is a zero-daemon, zero-broker Python library created by **[hsnlabs](https://hsnlabs.ai)** that brings **Ant Colony Optimization (ACO) pheromone routing** and **adaptive T-cell immune memory** to multi-agent AI systems.

In distributed multi-agent fleets, independent workers continually discover transient environmental truths: an LLM provider starts rate-limiting, a tool API begins timing out on specific payload shapes, or one model route yields higher validated accuracy on a task class. Without shared environmental memory, **Agent B blindly repeats the exact same failing call that Agent A just made 200ms earlier**.

Instead of introducing a centralized orchestrator or $O(N^2)$ agent-to-agent message bus, **Stigmergy Mesh** coordinates agents indirectly through **decaying environmental traces** stored in **SQLite WAL** (single-host multi-process) or **Redis Lua** (multi-host cluster):

1. **Continuous Lazy Exponential Decay** — Attractive ($\tau_{\text{pos}}$) and repulsive ($\tau_{\text{neg}}$) pheromones evaporate continuously via exact closed-form exponential math at read/write time (`math.exp`). **Zero background threads, zero cron sweepers.**
2. **Probabilistic ACO Boltzmann Routing & Autonomous Self-Healing** — Routes are sampled via numerically stable log-sum-exp Boltzmann softmax with an exploration floor ($\varepsilon$). Throttled routes automatically recover as alarm pheromones evaporate—eliminating synchronized half-open thundering herds.
3. **K-Origin Anti-Sybil Quorum Gate** — A single buggy or compromised worker (`origin_id`) can never trigger a `HARD_QUARANTINE` alone or inflate positive trails; quarantine requires $K$ distinct origins within a sliding time window, and per-origin deposits are damped by $1/\sqrt{n_{\text{origin}}}$.
4. **Structural Antigen Fingerprinting & Validation Oracles** — Failures are isolated to 64-bit structural payload fingerprints (`antigen_hash`) with zero PII leakage, while synchronous `ValidationOracle` hooks and HMAC-SHA256 `TrailReceipt` tokens prevent positive trail poisoning from hallucinated responses.

---

## Architecture

```mermaid
flowchart LR
    subgraph Fleet["Multi-Agent Worker Fleet (Zero Peer-to-Peer Coupling)"]
        A1["Worker Agent 1\n(origin_id = w-01)"]
        A2["Worker Agent 2\n(origin_id = w-02)"]
        A3["Worker Agent K\n(origin_id = w-0K)"]
    end

    subgraph Engine["StigmergyMesh Engine"]
        ACO["ACO Boltzmann Selector\nP(c|t) with ε-Exploration"]
        AG["Antigen Canonicalizer\n64-bit Structural SHA-256"]
        OR["ValidationOracle &\nHMAC-SHA256 TrailReceipt"]
        QM["K-Origin Quorum Gate\n& 1/√n Deposit Damping"]
    end

    subgraph Substrate["Atomic Shared Substrate (Lazy Decay)"]
        SQL["SQLite WAL Backend\n(Zero-Dependency Local)"]
        RED["Redis Lua EVALSHA\n(Distributed Cluster)"]
    end

    A1 & A2 & A3 -->|select / @trail| ACO
    ACO <-->|Read Decayed State| Substrate
    A1 & A2 & A3 -->|Execution Outcome| AG --> OR --> QM
    QM -->|Atomic Cas/Upsert| SQL & RED
```

---

## Empirical Benchmark Results

Reproducible via `python3 benchmarks/run_swarm_simulation.py --episodes 1000 --workers 8 --seed 42`:

| Metric | Target | Stigmergy Mesh (`v0.1.0`) | Baseline Comparison |
| :--- | :--- | :--- | :--- |
| **Overall Episode Success Rate** | `>= 93.0%` | **96.2%** | vs. `67.1%` (Stateless Round-Robin) |
| **Wasted Failed Calls (Severe Outage)** | Minimize | **35 calls** | **89.2% reduction** vs. Stateless (`324` failed calls) |
| **Sybil Attack False-Trip Rate** | `0.0% Hard Quarantine` | **0 Hard Quarantines** (`3.0%` soft-probe) | vs. `100%` false trip on Naive Circuit Breaker |
| **Outage Phase Success Rate** | `>= 90.0%` | **92.0%** | Immediate shift to healthy backup providers |
| **Post-Recovery Re-Adoption** | `< 50 episodes` | **21 episodes** | Zero manual reset or thundering herd |

---

## Installation

```bash
# Core library (Zero runtime dependencies — includes SQLite WAL backend & CLI)
pip install stigmergy-mesh

# With Redis Lua cluster backend and OpenTelemetry metrics
pip install "stigmergy-mesh[redis,otel]"
```

For local development:

```bash
git clone https://github.com/hsnlabs-ai/stigmergy-mesh.git
cd stigmergy-mesh
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev,redis,otel]"
```

---

## Quickstart

### 1. Automatic Decorator Routing & Immune Quarantine (`@mesh.trail`)

```python
from stigmergy_mesh import StigmergyMesh, TrailPolicy, ValidationResult

# Zero-dependency shared SQLite WAL backend (or pass backend=RedisLuaBackend(...))
mesh = StigmergyMesh(
    db_path="/tmp/agent_swarm_stigmergy.db",
    policy=TrailPolicy(
        pos_half_life_s=300.0,
        neg_half_life_s=60.0,
        quorum_origins_k=3,
    ),
)

def check_non_empty_json(result: dict) -> ValidationResult:
    """ValidationOracle: prevents positive reinforcement on empty/hallucinated payloads."""
    if not isinstance(result, dict) or not result.get("answer"):
        return ValidationResult(is_valid=False, reward_multiplier=0.0, error_class="EmptyAnswerError")
    return ValidationResult(is_valid=True, reward_multiplier=1.2)

@mesh.trail(namespace="llm_router", target="openai:gpt-4o", validator=check_non_empty_json)
def invoke_llm(prompt: str, schema_version: str = "v2") -> dict:
    return {"answer": f"Validated response for: {prompt}"}

# Execute with per-worker origin attribution for K-Origin Anti-Sybil quorum tracking
with mesh.origin_context("worker-node-01"):
    response = invoke_llm("Synthesize quarterly risk report")
```

### 2. Probabilistic Multi-Provider Selection & Delayed Confirmation (`TrailReceipt`)

```python
from stigmergy_mesh import StigmergyMesh

mesh = StigmergyMesh(db_path="/tmp/agent_swarm_stigmergy.db")

candidates = ["openai:gpt-4o", "anthropic:claude-3-7-sonnet", "google:gemini-2.5-pro"]
payload = {"task": "sql_generation", "dialect": "postgres"}

# 1. Select optimal candidate via ACO Boltzmann softmax + antigen check
selection = mesh.select(
    namespace="code_agents",
    candidates=candidates,
    payload=payload,
    heuristics={"openai:gpt-4o": 1.0, "anthropic:claude-3-7-sonnet": 1.1, "google:gemini-2.5-pro": 1.0},
    origin_id="worker-node-02",
    return_receipt=True,
)

print(f"Selected route: {selection.target_id} (antigen={selection.antigen_hash})")

# 2. Later (after downstream test execution or human-in-the-loop review), confirm outcome
# Receipt is HMAC-SHA256 verified and single-use deduplicated via event_id
updated_state = mesh.confirm_outcome(
    selection.receipt,
    is_valid=True,
    reward_multiplier=1.5,
)
```

---

## CLI Diagnostics (`stigmergy-mesh`)

Inspect live decayed pheromone concentrations, explain Boltzmann routing probabilities, or reset trails directly from your terminal:

```bash
# Inspect live decayed trails (read-only; applies continuous exponential decay on the fly)
stigmergy-mesh inspect --db /tmp/agent_swarm_stigmergy.db --namespace code_agents

# Explain exact Boltzmann selection probabilities P(c|t) and quarantine states
stigmergy-mesh explain --db /tmp/agent_swarm_stigmergy.db --namespace code_agents \
  --candidates openai:gpt-4o,anthropic:claude-3-7-sonnet,google:gemini-2.5-pro

# Reset trails for a namespace or target
stigmergy-mesh reset --db /tmp/agent_swarm_stigmergy.db --namespace code_agents
```

---

## Verification & Test Suite

```bash
# Run linter
ruff check src/ tests/ benchmarks/

# Run unit & integration suite (SQLite WAL + fakeredis Lua parity + CLI + Oracles)
pytest --cov=stigmergy_mesh --cov-report=term-missing

# Run the 1,000-episode multi-agent swarm benchmark
python3 benchmarks/run_swarm_simulation.py --episodes 1000 --workers 8 --seed 42 --json-out benchmarks/results.json
```

---

## License

Released under the [MIT License](LICENSE).  
Copyright © 2026 [hsnlabs](https://hsnlabs.ai) — Distributed Systems & Protocol Engineering.
