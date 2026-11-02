"""Unified StorageBackend protocol for Stigmergy Mesh adapters."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol, runtime_checkable

from stigmergy_mesh.policies import TrailPolicy
from stigmergy_mesh.types import DecisionTrace, TrailRecord


@runtime_checkable
class StorageBackend(Protocol):
    """Protocol implemented by SQLite WAL and Redis Lua storage backends."""

    def now(self) -> float:
        """Return the storage-authoritative epoch timestamp in seconds."""
        ...

    def acquire_candidate(
        self,
        namespace: str,
        candidates: Sequence[str],
        policy: TrailPolicy,
        origin_id: str,
        deterministic_seed: float | None = None,
    ) -> tuple[str, DecisionTrace, tuple[DecisionTrace, ...]]:
        """Atomically evaluate candidates, select a winner, and claim a foraging footprint."""
        ...

    def record_outcome(
        self,
        namespace: str,
        route_key: str,
        policy: TrailPolicy,
        *,
        outcome_score: float,
        origin_id: str,
        event_id: str | None = None,
        idempotency_ttl: float = 86400.0,
        pattern_preview: str | None = None,
    ) -> DecisionTrace | None:
        """Atomically apply an outcome signal with optional event_id idempotency."""
        ...

    def get_record(
        self,
        namespace: str,
        channel: str,
        route_key: str,
    ) -> TrailRecord | None:
        """Fetch a single raw TrailRecord if present."""
        ...

    def list_records(
        self,
        namespace: str,
        channel: str | None = None,
    ) -> list[TrailRecord]:
        """List stored TrailRecords for a namespace and optional channel."""
        ...

    def reset_trails(
        self,
        namespace: str,
        channel: str | None = None,
        route_key: str | None = None,
    ) -> int:
        """Delete matching trail records so subsequent evaluations start at basal state."""
        ...

    def close(self) -> None:
        """Close underlying storage connections."""
        ...
