# Stigmergy Mesh — Formal Specification (`v0.1.0`)

**Status:** Stable Release (`v0.1.0`)  
**Laboratory:** [hsnlabs](https://hsnlabs.ai) — Distributed Systems & Protocol Engineering  
**Product Page:** [https://hsnlabs.ai/en/products/stigmergy-mesh/](https://hsnlabs.ai/en/products/stigmergy-mesh/)

---

## 1. Abstract & Architectural Scope

**Stigmergy Mesh** is a zero-daemon, zero-broker Python library (`>=3.11`) that implements **biomimetic indirect coordination** and **adaptive collective immune memory** for multi-agent fleets.

Instead of relying on centralized orchestrators or $O(N^2)$ agent-to-agent message broadcasting, independent agents coordinate exclusively by reading and mutating decaying environmental chemical traces (**pheromone trails** and **antigen markers**) stored in shared low-latency substrates (**SQLite WAL** for local multi-process execution or **Redis Lua** for distributed multi-host clusters).

---

## 2. Mathematical Model

### 2.1 Continuous Lazy Exponential Decay

Every trail record $i$ stores two separate pheromone concentrations evaluated at timestamp $t_0$:
- $\tau_{\text{pos},i}(t_0) \in [\tau_{\min}, \tau_{\max}]$ — **Attractive pheromone** (reward reinforcement).
- $\tau_{\text{neg},i}(t_0) \in [0, \tau_{\max}]$ — **Repulsive / alarm pheromone** (failure & toxicity signaling).

No background sweeper threads or cron jobs are required. Whenever a trail is read or mutated at timestamp $t \ge t_0$, decay is computed inline using half-lives $H_{\text{pos}}, H_{\text{neg}} > 0$:

$$\lambda_{\text{pos}} = \frac{\ln 2}{H_{\text{pos}}}, \qquad \lambda_{\text{neg}} = \frac{\ln 2}{H_{\text{neg}}}$$

$$\tau_{\text{pos},i}(t) = \max\!\left(\tau_{\min},\; \tau_{\text{pos},i}(t_0)\cdot e^{-\lambda_{\text{pos}}(t - t_0)}\right)$$

$$\tau_{\text{neg},i}(t) = \tau_{\text{neg},i}(t_0)\cdot e^{-\lambda_{\text{neg}}(t - t_0)}$$

### 2.2 Effective Pheromone Score

Given repulsion weight $\gamma > 0$, the effective score $\Phi_i(t)$ is:

$$\Phi_i(t) = \max\!\left(\tau_{\min},\; \tau_{\text{pos},i}(t) - \gamma \cdot \tau_{\text{neg},i}(t)\right)$$

### 2.3 Ant Colony Optimization (ACO) Boltzmann Softmax Routing

Given a candidate set $C$, pheromone exponent $\alpha > 0$, heuristic exponent $\beta \ge 0$, exploration floor $\varepsilon \in [0, 1)$, and temperature $T > 0$:

1. Exclude any candidate $c \in C$ whose quarantine state is `HARD_QUARANTINE`.
2. Compute log-weights:
   $$u_c(t) = \frac{\alpha \ln \Phi_c(t) + \beta \ln \max(\eta_c, 10^{-6})}{T}$$
3. Stabilize via log-sum-exp ($u^* = \max_{j \in C'} u_j(t)$):
   $$w_c(t) = \exp\!\left(u_c(t) - u^*\right)$$
4. Mix with uniform exploration floor $\varepsilon$:
   $$P(c \mid t) = (1 - \varepsilon)\frac{w_c(t)}{\sum_{j \in C'} w_j(t)} + \frac{\varepsilon}{|C'|}$$

Even when a candidate enters `SOFT_THROTTLE` ($\tau_{\text{neg}} \gg \tau_{\text{pos}}$), $\Phi_c(t) \ge \tau_{\min} > 0$ and $\varepsilon > 0$ guarantee that a minimal fraction of probe traffic continues to test the route, enabling **autonomous self-healing** as soon as the upstream dependency recovers and $\tau_{\text{neg}}$ evaporates.

---

## 3. Anti-Sybil Quorum Gate & Three-State Immune State Machine

### 3.1 K-Origin Sliding Window

A single compromised, hallucinating, or misconfigured worker ($origin\_id$) must never single-handedly quarantine a shared route or poison positive pheromone. Every `(namespace, target_id, antigen_hash)` record maintains a sliding window of distinct `origin_id` values within $W_{\text{quorum}}$ seconds (bounded to a 2,000-entry circular buffer per trail key):

$$U_i(t) = \left|\left\{\text{origin\_id} \;\middle|\; t - t_{\text{origin}} \le W_{\text{quorum}}\right\}\right|$$

### 3.2 Immune Quarantine Transitions

| State | Entry Condition | Routing Behavior |
| :--- | :--- | :--- |
| **`HEALTHY`** | $\tau_{\text{neg},i}(t) < \Theta_{\text{soft}}$ | Normal ACO Boltzmann selection. |
| **`SOFT_THROTTLE`** | $\tau_{\text{neg},i}(t) \ge \Theta_{\text{soft}}$ (or $\tau_{\text{neg},i}(t) \ge \Theta_{\text{hard}}$ with $U_i(t) < K$) | Route remains eligible with heavily suppressed weight $\Phi_i(t)$ + $\varepsilon$-exploration probes. |
| **`HARD_QUARANTINE`** | $\tau_{\text{neg},i}(t) \ge \Theta_{\text{hard}}$ **AND** $U_i(t) \ge K$ | Deterministically blocked ($P = 0$) until $t + T_{\text{quarantine}}$. |

### 3.3 Per-Origin Deposit Damping

Repeated deposits from the same `origin_id` on the same `(namespace, target_id, antigen_hash)` within $W_{\text{quorum}}$ are damped by:

$$\Delta \tau_{\text{effective}} = \frac{\Delta \tau}{\sqrt{n_{\text{origin}}}}$$

where $n_{\text{origin}} \ge 1$ is the count of deposits by that `origin_id` within the active window.

---

## 4. Antigen Canonicalization & Validation Oracles

### 4.1 Deterministic Structural Fingerprinting (`antigen_hash`)

To isolate payload-specific failures from full-endpoint outages while preventing sensitive data leaks and key-space explosion:
1. Extract structural schema skeleton (sorted dictionary keys up to depth 3, value type tags, string length buckets `0`, `1..64`, `65..1024`, `>1024`, and HTTP/exception class).
2. Strip raw string literals, bearer tokens, emails, and UUIDs.
3. Compute `SHA-256(canonical_json)[:16]` (64-bit hex prefix, 16 ASCII characters).
4. Enforce a per-target cardinality cap (`max_antigen_keys = 1024`) via lazy LRU compaction on write.

### 4.2 Two-Stage Validation Oracles & Signed Trail Receipts

To prevent **Positive Trail Poisoning** (where a fast-failing or hallucinating route returns HTTP 200 with an invalid body):
- **`ValidationOracle`**: Synchronous predicate `(result) -> (is_valid, reward_multiplier, error_class)` executed inline before depositing $\tau_{\text{pos}}$.
- **`confirm_outcome(receipt, ...)`**: Verifies an HMAC-SHA256 signed `TrailReceipt` and enforces single-use idempotency via `event_id` deduplication in the storage backend.
