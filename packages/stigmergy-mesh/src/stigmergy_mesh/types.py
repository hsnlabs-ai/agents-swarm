"""Domain data structures, exceptions, and enums for Stigmergy Mesh."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class DecisionReason(StrEnum):
    """Reason classification for a trail evaluation decision."""

    NORMAL = "NORMAL"
    QUORUM_SUPPRESSED = "QUORUM_SUPPRESSED"
    MIN_FLOOR_PROBE = "MIN_FLOOR_PROBE"
    MAX_CLAMPED = "MAX_CLAMPED"
    ANTIGEN_QUARANTINED = "ANTIGEN_QUARANTINED"
    FAIL_OPEN_DEFAULT = "FAIL_OPEN_DEFAULT"


@dataclass(frozen=True, slots=True)
class TrailRecord:
    """Stored state of a single pheromone trail in a backing store."""

    namespace: str
    channel: str
    route_key: str
    attract_value: float
    alarm_value: float
    footprint_value: float
    updated_at: float
    origin_ring: tuple[tuple[str, float], ...]
    pattern_preview: str | None = None
    schema_version: int = 1


@dataclass(frozen=True, slots=True)
class DecisionTrace:
    """Diagnostic snapshot explaining how biological factors produced a trail score."""

    namespace: str
    channel: str
    route_key: str
    eval_timestamp: float
    elapsed_seconds: float
    decayed_attract: float
    decayed_alarm: float
    decayed_footprint: float
    active_unique_origins: int
    hill_quorum_factor: float
    composite_score: float
    reason: DecisionReason


class AntigenQuarantinedError(RuntimeError):
    """Raised when @mesh.trail blocks execution due to an active antigen quarantine."""

    def __init__(self, message: str, trace: DecisionTrace) -> None:
        super().__init__(message)
        self.trace = trace


@dataclass(frozen=True, slots=True)
class TrailReceipt:
    """Stateless correlation receipt for delayed outcome reinforcement."""

    namespace: str
    channel: str
    route_key: str
    origin_id: str
    issued_at: float
    schema_version: int = 1
    token: str = ""


@dataclass(frozen=True, slots=True)
class SelectionResult:
    """Result of candidate selection across pheromone trails."""

    selected_key: str
    score: float
    trace: DecisionTrace
    candidate_traces: tuple[DecisionTrace, ...]
    receipt_token: str
