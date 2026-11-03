"""Honeycomb shared state ledger and Agent Coordination Protocol package."""

from agents_swarm.honeycomb.idempotency import (
    HoneycombIdempotencyGuard,
    HoneycombIdempotencyStore,
    IdempotencyClaimResult,
    IdempotencyController,
    IdempotencyRecord,
    IdempotencyStatus,
)

try:
    from agents_swarm.honeycomb.ledger import HoneycombLedger
except ImportError:  # Standalone Honeycomb Protocol package distribution
    HoneycombLedger = None  # type: ignore[assignment,misc]
from agents_swarm.honeycomb.protocol import (
    DEFAULT_PROTOCOL_VERSION,
    HoneycombEdge,
    HoneycombEnvelope,
    HoneycombEnvelopeHeader,
    HoneycombPayload,
    compute_target_scope_hash,
    generate_resume_token,
    parse_resume_token,
    utc_now_iso,
)
from agents_swarm.honeycomb.reflex_bus import (
    HONEYCOMB_DOUBLE_ACK,
    HONEYCOMB_HANDSHAKE_ACK,
    HONEYCOMB_SESSION_INIT,
    HONEYCOMB_SESSION_TEARDOWN,
    LIFECYCLE_TOPICS,
    HoneycombHandshake,
    HoneycombHandshakeRecord,
    HoneycombLifecycleEvent,
    ReflexEvent,
    SwarmReflexBus,
)

__all__ = [
    "DEFAULT_PROTOCOL_VERSION",
    "HONEYCOMB_DOUBLE_ACK",
    "HONEYCOMB_HANDSHAKE_ACK",
    "HONEYCOMB_SESSION_INIT",
    "HONEYCOMB_SESSION_TEARDOWN",
    "LIFECYCLE_TOPICS",
    "HoneycombEdge",
    "HoneycombEnvelope",
    "HoneycombEnvelopeHeader",
    "HoneycombHandshake",
    "HoneycombHandshakeRecord",
    "HoneycombIdempotencyGuard",
    "HoneycombIdempotencyStore",
    "HoneycombLedger",
    "HoneycombLifecycleEvent",
    "HoneycombPayload",
    "IdempotencyClaimResult",
    "IdempotencyController",
    "IdempotencyRecord",
    "IdempotencyStatus",
    "ReflexEvent",
    "SwarmReflexBus",
    "compute_target_scope_hash",
    "generate_resume_token",
    "parse_resume_token",
    "utc_now_iso",
]
