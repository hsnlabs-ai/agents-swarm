"""Storage backend protocol and adapters for Stigmergy Mesh."""

from __future__ import annotations

from stigmergy_mesh.backends.base import StorageBackend
from stigmergy_mesh.backends.redis_lua import RedisBackend
from stigmergy_mesh.backends.sqlite_wal import SQLiteWALBackend

__all__ = ["RedisBackend", "SQLiteWALBackend", "StorageBackend"]
