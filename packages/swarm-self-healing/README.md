# Swarm Self-Healing

Deterministic homeostasis, sub-5s hot failover, preventive heat cooldown, 3-tier residential proxy affinity, and resource circuit breakers for autonomous agent swarms in production.

Part of the **hsnlabs** autonomous agent engineering ecosystem.

## Core Capabilities

1. **Deterministic Homeostasis (`HomeostasisController`):**
   Continuous evaluation of active agent populations against targets, executing hot failover promotions from `STANDBY_READY` reserves in under 5 seconds upon failure, quarantine, or preventive rotation.

2. **Preventive Exposure Cooldown (`HeatPolicy`):**
   Calculates real-time agent metabolic stress using discrete deltas (`+0.14` burst, `+0.06` regular, `-0.05` sandbox, `-0.15` rest), mandatory `[0.0, 1.0]` saturation, and thermal hysteresis (`>= 0.70` cooldown rotation, `<= 0.15` standby graduation).

3. **Resource Circuit Breaker (`ResourceCircuitBreaker`):**
   Protective breaker (`CLOSED`, `OPEN_SMS_EXHAUSTED`, `OPEN_PROXY_EXHAUSTED`, `OPEN_LLM_QUOTA`, `OPEN_MANUAL_PANIC`) safeguarding external SMS OTP balances, residential proxy bandwidth, and LLM inference quotas against cascading replenishment storms, with explicit `unlock()`.

4. **Network Continuity Guard (`NetworkAffinityGuard`):**
   Enforces 3-tier ASN consistency and regional `/24` IPv4 subnet pinning (`EXACT_MATCH`, `DHCP_SUBNET_RENEWED`, `AFFINITY_MISMATCH`) across agent lifecycles to accept legitimate residential DHCP renewals while blocking anomalous IP/ASN jumps.

5. **Hexagonal Architecture Ports (`SwarmLedgerPort`, `ScoutProvisionerPort`):**
   Pure, zero-network-coupling domain policies testable completely offline against in-memory or SQLite WAL adapters.

## Installation

```bash
pip install swarm-self-healing
```

Or with `uv`:

```bash
uv add swarm-self-healing
```

## Quick Start

```python
from swarm_self_healing import (
    HeatPolicy,
    HomeostasisController,
    NetworkAffinityGuard,
    ResourceCircuitBreaker,
)

heat_policy = HeatPolicy(cooldown_threshold=0.70, standby_ready_threshold=0.15)
heat = heat_policy.record_external_burst(0.60)  # -> 0.74
if heat_policy.requires_preventive_cooldown(heat):
    print("Agent requires preventive rotation to SANDBOX_MATURING!")
```

## License

MIT © 2026 hsnlabs
