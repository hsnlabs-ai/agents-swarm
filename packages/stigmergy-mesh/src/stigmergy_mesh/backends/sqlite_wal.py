"""Built-in SQLite WAL storage adapter for Stigmergy Mesh."""

from __future__ import annotations

import json
import random
import sqlite3
import threading
import time
from collections.abc import Callable, Sequence
from pathlib import Path

from stigmergy_mesh.engine import (
    apply_signal,
    evaluate_record,
    initial_record,
    select_candidate_index,
)
from stigmergy_mesh.policies import TrailPolicy
from stigmergy_mesh.types import DecisionTrace, TrailRecord

_DDL_STATEMENTS = """
CREATE TABLE IF NOT EXISTS stigmergy_schema_meta (
    schema_version INTEGER PRIMARY KEY,
    applied_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS stigmergy_trails (
    namespace TEXT NOT NULL,
    channel TEXT NOT NULL,
    route_key TEXT NOT NULL,
    attract_value REAL NOT NULL,
    alarm_value REAL NOT NULL,
    footprint_value REAL NOT NULL,
    updated_at REAL NOT NULL,
    origin_ring_json TEXT NOT NULL,
    pattern_preview TEXT,
    schema_version INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (namespace, channel, route_key)
);
CREATE TABLE IF NOT EXISTS stigmergy_idempotency (
    namespace TEXT NOT NULL,
    event_id TEXT NOT NULL,
    expires_at REAL NOT NULL,
    PRIMARY KEY (namespace, event_id)
);
"""


class SQLiteWALBackend:
    """Zero-dependency SQLite WAL storage adapter with atomic transactions and lazy compaction."""

    def __init__(
        self,
        db_path: str | Path = ":memory:",
        *,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._db_path = str(db_path)
        self._clock = clock
        self._lock = threading.RLock()
        self._closed = False
        self._conn = sqlite3.connect(
            self._db_path,
            timeout=5.0,
            isolation_level=None,
            check_same_thread=False,
        )
        self._conn.row_factory = sqlite3.Row
        self._init_db()

    def _init_db(self) -> None:
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")
            self._conn.execute("PRAGMA busy_timeout=5000;")
            self._conn.executescript(_DDL_STATEMENTS)
            self._conn.execute(
                "INSERT OR IGNORE INTO stigmergy_schema_meta (schema_version, applied_at) "
                "VALUES (1, ?);",
                (self._clock(),),
            )

    def _ensure_open(self) -> None:
        if self._closed:
            raise RuntimeError("SQLiteWALBackend is closed")

    def now(self) -> float:
        """Return host epoch timestamp."""
        self._ensure_open()
        return self._clock()

    @staticmethod
    def _row_to_record(row: sqlite3.Row) -> TrailRecord:
        raw_ring = json.loads(row["origin_ring_json"])
        origin_ring = (
            tuple((str(item[0]), float(item[1])) for item in raw_ring)
            if isinstance(raw_ring, list)
            else ()
        )
        return TrailRecord(
            namespace=str(row["namespace"]),
            channel=str(row["channel"]),
            route_key=str(row["route_key"]),
            attract_value=float(row["attract_value"]),
            alarm_value=float(row["alarm_value"]),
            footprint_value=float(row["footprint_value"]),
            updated_at=float(row["updated_at"]),
            origin_ring=origin_ring,
            pattern_preview=row["pattern_preview"],
            schema_version=int(row["schema_version"]),
        )

    def _upsert_record(self, record: TrailRecord) -> None:
        ring_json = json.dumps([[oid, ts] for oid, ts in record.origin_ring])
        self._conn.execute(
            """
            INSERT INTO stigmergy_trails (
                namespace, channel, route_key,
                attract_value, alarm_value, footprint_value,
                updated_at, origin_ring_json, pattern_preview, schema_version
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(namespace, channel, route_key) DO UPDATE SET
                attract_value = excluded.attract_value,
                alarm_value = excluded.alarm_value,
                footprint_value = excluded.footprint_value,
                updated_at = excluded.updated_at,
                origin_ring_json = excluded.origin_ring_json,
                pattern_preview = excluded.pattern_preview,
                schema_version = excluded.schema_version;
            """,
            (
                record.namespace,
                record.channel,
                record.route_key,
                record.attract_value,
                record.alarm_value,
                record.footprint_value,
                record.updated_at,
                ring_json,
                record.pattern_preview,
                record.schema_version,
            ),
        )

    def acquire_candidate(
        self,
        namespace: str,
        candidates: Sequence[str],
        policy: TrailPolicy,
        origin_id: str,
        deterministic_seed: float | None = None,
    ) -> tuple[str, DecisionTrace, tuple[DecisionTrace, ...]]:
        """Atomically evaluate candidates, select a winner, and increment its footprint."""
        if not candidates:
            raise ValueError("candidates must be non-empty")
        self._ensure_open()

        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE;")
            try:
                now = self._clock()
                placeholders = ",".join("?" for _ in candidates)
                rows = self._conn.execute(
                    f"SELECT * FROM stigmergy_trails "
                    f"WHERE namespace = ? AND channel = ? AND route_key IN ({placeholders});",
                    (namespace, policy.channel, *candidates),
                ).fetchall()
                by_key = {str(r["route_key"]): self._row_to_record(r) for r in rows}

                records = [
                    by_key.get(key) or initial_record(namespace, policy, key, now)
                    for key in candidates
                ]
                pre_traces = tuple(
                    evaluate_record(rec, policy, now) for rec in records
                )

                rand_u = (
                    random.random()
                    if deterministic_seed is None
                    else (deterministic_seed % 1.0)
                )
                win_idx = select_candidate_index(pre_traces, policy, rand_u)
                win_rec = records[win_idx]
                updated_rec = apply_signal(
                    win_rec,
                    policy,
                    now,
                    outcome_score=0.0,
                    origin_id=origin_id,
                    claim_footprint=True,
                )
                self._upsert_record(updated_rec)
                self._conn.execute("COMMIT;")
                return candidates[win_idx], pre_traces[win_idx], pre_traces
            except BaseException:
                self._conn.execute("ROLLBACK;")
                raise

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
        """Atomically record an outcome signal, enforcing event_id deduplication and compaction."""
        self._ensure_open()

        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE;")
            try:
                now = self._clock()
                self._conn.execute(
                    "DELETE FROM stigmergy_idempotency WHERE expires_at <= ?;",
                    (now,),
                )
                if event_id is not None:
                    existing = self._conn.execute(
                        "SELECT 1 FROM stigmergy_idempotency "
                        "WHERE namespace = ? AND event_id = ? AND expires_at > ?;",
                        (namespace, event_id, now),
                    ).fetchone()
                    if existing is not None:
                        self._conn.execute("COMMIT;")
                        return None
                    self._conn.execute(
                        "INSERT INTO stigmergy_idempotency (namespace, event_id, expires_at) "
                        "VALUES (?, ?, ?);",
                        (namespace, event_id, now + idempotency_ttl),
                    )

                row = self._conn.execute(
                    "SELECT * FROM stigmergy_trails "
                    "WHERE namespace = ? AND channel = ? AND route_key = ?;",
                    (namespace, policy.channel, route_key),
                ).fetchone()
                rec = (
                    self._row_to_record(row)
                    if row is not None
                    else initial_record(namespace, policy, route_key, now)
                )
                updated_rec = apply_signal(
                    rec,
                    policy,
                    now,
                    outcome_score=outcome_score,
                    origin_id=origin_id,
                    claim_footprint=False,
                    pattern_preview=pattern_preview,
                )
                self._upsert_record(updated_rec)
                self._lazy_compact(namespace, policy, now)
                trace = evaluate_record(updated_rec, policy, now)
                self._conn.execute("COMMIT;")
                return trace
            except BaseException:
                self._conn.execute("ROLLBACK;")
                raise

    def _lazy_compact(self, namespace: str, policy: TrailPolicy, now: float) -> None:
        count_row = self._conn.execute(
            "SELECT COUNT(*) AS cnt FROM stigmergy_trails WHERE namespace = ? AND channel = ?;",
            (namespace, policy.channel),
        ).fetchone()
        total_keys = int(count_row["cnt"]) if count_row is not None else 0
        if total_keys <= policy.max_antigen_keys:
            return

        cutoff = now - 3.0 * policy.alarm_half_life_seconds
        self._conn.execute(
            "DELETE FROM stigmergy_trails "
            "WHERE namespace = ? AND channel = ? AND updated_at < ?;",
            (namespace, policy.channel, cutoff),
        )
        count_row = self._conn.execute(
            "SELECT COUNT(*) AS cnt FROM stigmergy_trails WHERE namespace = ? AND channel = ?;",
            (namespace, policy.channel),
        ).fetchone()
        remaining = int(count_row["cnt"]) if count_row is not None else 0
        excess = remaining - policy.max_antigen_keys
        if excess > 0:
            self._conn.execute(
                """
                DELETE FROM stigmergy_trails
                WHERE rowid IN (
                    SELECT rowid FROM stigmergy_trails
                    WHERE namespace = ? AND channel = ?
                    ORDER BY updated_at ASC, route_key ASC
                    LIMIT ?
                );
                """,
                (namespace, policy.channel, excess),
            )

    def get_record(
        self,
        namespace: str,
        channel: str,
        route_key: str,
    ) -> TrailRecord | None:
        """Fetch a single TrailRecord by (namespace, channel, route_key)."""
        self._ensure_open()
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM stigmergy_trails "
                "WHERE namespace = ? AND channel = ? AND route_key = ?;",
                (namespace, channel, route_key),
            ).fetchone()
            return self._row_to_record(row) if row is not None else None

    def list_records(
        self,
        namespace: str,
        channel: str | None = None,
    ) -> list[TrailRecord]:
        """List TrailRecords for a namespace and optional channel."""
        self._ensure_open()
        with self._lock:
            if channel is None:
                rows = self._conn.execute(
                    "SELECT * FROM stigmergy_trails WHERE namespace = ? "
                    "ORDER BY channel ASC, route_key ASC;",
                    (namespace,),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM stigmergy_trails WHERE namespace = ? AND channel = ? "
                    "ORDER BY route_key ASC;",
                    (namespace, channel),
                ).fetchall()
            return [self._row_to_record(r) for r in rows]

    def reset_trails(
        self,
        namespace: str,
        channel: str | None = None,
        route_key: str | None = None,
    ) -> int:
        """Delete matching trail records and return the count of deleted rows."""
        self._ensure_open()
        with self._lock:
            if channel is not None and route_key is not None:
                cur = self._conn.execute(
                    "DELETE FROM stigmergy_trails "
                    "WHERE namespace = ? AND channel = ? AND route_key = ?;",
                    (namespace, channel, route_key),
                )
            elif channel is not None:
                cur = self._conn.execute(
                    "DELETE FROM stigmergy_trails WHERE namespace = ? AND channel = ?;",
                    (namespace, channel),
                )
            elif route_key is not None:
                cur = self._conn.execute(
                    "DELETE FROM stigmergy_trails WHERE namespace = ? AND route_key = ?;",
                    (namespace, route_key),
                )
            else:
                cur = self._conn.execute(
                    "DELETE FROM stigmergy_trails WHERE namespace = ?;",
                    (namespace,),
                )
            return int(cur.rowcount)

    def close(self) -> None:
        """Close the SQLite connection."""
        with self._lock:
            if not self._closed:
                self._closed = True
                self._conn.close()
