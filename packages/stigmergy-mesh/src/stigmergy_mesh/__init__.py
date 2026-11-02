"""Stigmergy Mesh: Inter-session pheromone trail library for agent swarms."""

from __future__ import annotations

from stigmergy_mesh.antigen import (
    ANTIGEN_SCHEMA_VERSION,
    AntigenCanonicalizer,
    canonicalize_text_structure,
    compute_antigen_hash,
)
from stigmergy_mesh.backends.base import StorageBackend
from stigmergy_mesh.backends.redis_lua import RedisBackend
from stigmergy_mesh.backends.sqlite_wal import SQLiteWALBackend
from stigmergy_mesh.context import get_current_origin, origin_context, set_current_origin
from stigmergy_mesh.mesh import StigmergyMesh
from stigmergy_mesh.policies import (
    AdaptiveStrategyPolicy,
    RouteHealthPolicy,
    SecurityAntigenPolicy,
    TrailPolicy,
)
from stigmergy_mesh.types import (
    AntigenQuarantinedError,
    DecisionReason,
    DecisionTrace,
    SelectionResult,
    TrailReceipt,
    TrailRecord,
)

__version__ = "0.1.0"

__all__ = [
    "ANTIGEN_SCHEMA_VERSION",
    "AdaptiveStrategyPolicy",
    "AntigenCanonicalizer",
    "AntigenQuarantinedError",
    "DecisionReason",
    "DecisionTrace",
    "RedisBackend",
    "RouteHealthPolicy",
    "SQLiteWALBackend",
    "SecurityAntigenPolicy",
    "SelectionResult",
    "StigmergyMesh",
    "StorageBackend",
    "TrailPolicy",
    "TrailReceipt",
    "TrailRecord",
    "__version__",
    "canonicalize_text_structure",
    "compute_antigen_hash",
    "get_current_origin",
    "origin_context",
    "set_current_origin",
]
