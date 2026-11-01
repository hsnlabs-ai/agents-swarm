"""Asynchronous Honeycomb shared state ledger built on SQLite WAL (1 Writer + 4 Readers)."""

import asyncio
import contextlib
import json
import uuid
from collections.abc import AsyncIterator, Callable, Coroutine
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import aiosqlite

from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.reflex_bus import SwarmReflexBus
from agents_swarm.models import (
    CircuitBreakerState,
    DiagnosticDimension,
    GardenEdge,
    GardenNode,
    GardenType,
    HiveEfficiencyTelemetry,
    HiveSnapshot,
    IdentityTriad,
    InferredNodeType,
    MissionRecord,
    RoomId,
    RouteSaturationStatus,
    ScoutRecord,
    ScoutState,
    TurnRecord,
    WalCheckpointResult,
    WorkLogEntry,
)

EventSubscriber = Callable[[dict[str, Any]], Coroutine[Any, Any, None]]


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


class HoneycombLedger:
    """Deterministic shared state ledger (SQLite WAL: 1 serialized writer + 4 query_only readers)."""

    def __init__(
        self,
        db_path: str = "./data/honeycomb.sqlite3",
        read_pool_size: int = 4,
        reflex_bus: SwarmReflexBus | None = None,
    ) -> None:
        self.db_path = Path(db_path)
        self.read_pool_size = max(1, read_pool_size)
        self._write_lock = asyncio.Lock()
        self._read_semaphore = asyncio.Semaphore(self.read_pool_size)
        self._subscribers: list[EventSubscriber] = []
        self.reflex_bus = reflex_bus or SwarmReflexBus()
        self._last_wal_checkpoint: WalCheckpointResult | None = None

    def subscribe(self, callback: EventSubscriber) -> None:
        """Register an async listener for real-time WebSocket broadcasts."""
        if callback not in self._subscribers:
            self._subscribers.append(callback)

    def unsubscribe(self, callback: EventSubscriber) -> None:
        """Unregister an async listener."""
        if callback in self._subscribers:
            self._subscribers.remove(callback)

    async def _notify(self, event_type: str, payload: dict[str, Any]) -> None:
        event = {
            "type": event_type,
            "timestamp": _utc_now_iso(),
            "payload": payload,
        }
        for sub in list(self._subscribers):
            with contextlib.suppress(RuntimeError, OSError, ValueError):
                await sub(event)

    async def _connect(self, query_only: bool = False) -> aiosqlite.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = await aiosqlite.connect(str(self.db_path), timeout=5.0)
        conn.row_factory = aiosqlite.Row
        await conn.execute("PRAGMA journal_mode=WAL;")
        await conn.execute("PRAGMA synchronous=NORMAL;")
        await conn.execute("PRAGMA busy_timeout=5000;")
        await conn.execute("PRAGMA foreign_keys=ON;")
        await conn.execute("PRAGMA wal_autocheckpoint=1000;")
        await conn.execute("PRAGMA journal_size_limit=67108864;")
        if query_only:
            await conn.execute("PRAGMA query_only=ON;")
        return conn

    @asynccontextmanager
    async def _read_conn(self) -> AsyncIterator[aiosqlite.Connection]:
        """Acquire one slot from the 4-reader pool with PRAGMA query_only=ON."""
        async with self._read_semaphore:
            conn = await self._connect(query_only=True)
            try:
                yield conn
            finally:
                await conn.close()

    async def close(self) -> None:
        """No-op compatibility hook; reader connections release immediately after each query."""
        return

    async def initialize(self) -> None:
        """Initialize the SQLite WAL schema and default singleton hive_config row."""
        schema_path = Path(__file__).with_name("schema.sql")
        schema_sql = schema_path.read_text(encoding="utf-8")
        async with self._write_lock:
            conn = await self._connect()
            try:
                for alter_sql in (
                    "ALTER TABLE scouts ADD COLUMN heat_score REAL NOT NULL DEFAULT 0.0;",
                    "ALTER TABLE scouts ADD COLUMN checkpoint_alerts INTEGER NOT NULL DEFAULT 0;",
                    "ALTER TABLE identity_triads ADD COLUMN ratchet_step_count INTEGER NOT NULL DEFAULT 0;",
                    "ALTER TABLE garden_edges ADD COLUMN intent_hash TEXT NOT NULL DEFAULT '';",
                    "ALTER TABLE garden_edges ADD COLUMN saturation_status TEXT NOT NULL DEFAULT 'MAPPED';",
                ):
                    with contextlib.suppress(aiosqlite.Error):
                        await conn.execute(alter_sql)
                await conn.executescript(schema_sql)
                await conn.execute("PRAGMA journal_mode=WAL;")
                await conn.execute("PRAGMA wal_autocheckpoint=1000;")
                await conn.execute("PRAGMA journal_size_limit=67108864;")
                await conn.execute(
                    """
                    INSERT OR IGNORE INTO hive_config (
                        id, target_active_scouts, circuit_breaker_state,
                        max_budget_usd, operator_webhook_url, updated_at
                    ) VALUES (1, 5, 'CLOSED', 50.0, '', ?)
                    """,
                    (_utc_now_iso(),),
                )
                await conn.commit()
            finally:
                await conn.close()

    async def reset_for_surgical_calibration(
        self, target_active_scouts: int = 5
    ) -> None:
        """Clear legacy rows and reset hive_config to the surgical squad target (3-10 scouts)."""
        clamped_target = max(1, min(10, target_active_scouts))
        async with self._write_lock:
            conn = await self._connect()
            try:
                for table in (
                    "turns",
                    "garden_edges",
                    "garden_nodes",
                    "missions",
                    "identity_triads",
                    "scouts",
                    "work_log",
                ):
                    await conn.execute(f"DELETE FROM {table};")
                await conn.execute(
                    """
                    UPDATE hive_config
                    SET target_active_scouts = ?, circuit_breaker_state = 'CLOSED', updated_at = ?
                    WHERE id = 1
                    """,
                    (clamped_target, _utc_now_iso()),
                )
                await conn.commit()
            finally:
                await conn.close()

    async def run_wal_checkpoint(self, mode: str = "RESTART") -> WalCheckpointResult:
        """Run a controlled SQLite WAL checkpoint under the write lock to prevent WAL bloat."""
        normalized_mode = mode.upper().strip()
        if normalized_mode not in {"PASSIVE", "FULL", "RESTART", "TRUNCATE"}:
            normalized_mode = "RESTART"
        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    f"PRAGMA wal_checkpoint({normalized_mode});"
                ) as cur:
                    row = await cur.fetchone()
                busy = int(row[0]) if row else 0
                log_frames = int(row[1]) if row else 0
                checkpointed = int(row[2]) if row else 0
                await conn.commit()
            finally:
                await conn.close()
        result = WalCheckpointResult(
            mode=normalized_mode,
            busy=busy,
            log_frames=log_frames,
            checkpointed_frames=checkpointed,
            timestamp=_utc_now_iso(),
        )
        self._last_wal_checkpoint = result
        return result

    async def get_hive_snapshot(self) -> HiveSnapshot:
        """Return the complete current snapshot of the Hive."""
        async with self._read_conn() as conn:
            async with conn.execute(
                "SELECT target_active_scouts, circuit_breaker_state FROM hive_config WHERE id = 1"
            ) as cur:
                cfg_row = await cur.fetchone()
            target_active = int(cfg_row["target_active_scouts"]) if cfg_row else 5
            cb_state = (
                CircuitBreakerState(cfg_row["circuit_breaker_state"])
                if cfg_row
                else CircuitBreakerState.CLOSED
            )

            async with conn.execute(
                "SELECT * FROM scouts ORDER BY created_at ASC, scout_id ASC"
            ) as cur:
                scout_rows = await cur.fetchall()
            scouts = [self._row_to_scout(r) for r in scout_rows]

            async with conn.execute(
                "SELECT * FROM missions ORDER BY rowid ASC"
            ) as cur:
                mission_rows = await cur.fetchall()
            missions = [self._row_to_mission(r) for r in mission_rows]

            async with conn.execute(
                "SELECT * FROM work_log ORDER BY timestamp DESC, rowid DESC LIMIT 100"
            ) as cur:
                log_rows = await cur.fetchall()
            work_log = [self._row_to_work_log(r) for r in log_rows]

            return HiveSnapshot(
                target_active_scouts=target_active,
                circuit_breaker_state=cb_state,
                scouts=scouts,
                missions=missions,
                work_log=work_log,
            )

    async def upsert_hive_config(
        self, target_active_scouts: int, max_budget_usd: float = 50.0
    ) -> None:
        """Update target_active_scouts and max_budget_usd in hive_config."""
        clamped_target = max(1, min(100, target_active_scouts))
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    UPDATE hive_config
                    SET target_active_scouts = ?, max_budget_usd = ?, updated_at = ?
                    WHERE id = 1
                    """,
                    (clamped_target, max_budget_usd, _utc_now_iso()),
                )
                await conn.commit()
            finally:
                await conn.close()

    async def create_scout_with_triad(
        self, scout: ScoutRecord, triad: IdentityTriad
    ) -> ScoutRecord:
        """Atomically insert a new ScoutRecord and its immutable 1:1:1 IdentityTriad."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT INTO scouts (
                        scout_id, state, room_id, persona_json,
                        maturity_score, sandbox_turns, heat_score, checkpoint_alerts,
                        relationship_summary, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        scout.scout_id,
                        scout.state.value,
                        scout.room_id.value,
                        scout.persona_json,
                        scout.maturity_score,
                        scout.sandbox_turns,
                        scout.heat_score,
                        scout.checkpoint_alerts,
                        scout.relationship_summary,
                        scout.created_at,
                    ),
                )
                await conn.execute(
                    """
                    INSERT INTO identity_triads (
                        scout_id, wa_id, encrypted_signal_auth_blob,
                        proxy_session_uri, last_verified_ip, last_verified_asn,
                        ratchet_step_count
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        triad.scout_id,
                        triad.wa_id,
                        triad.encrypted_signal_auth_blob,
                        triad.proxy_session_uri,
                        triad.last_verified_ip,
                        triad.last_verified_asn,
                        triad.ratchet_step_count,
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        await self._notify("SCOUT_STATE_CHANGED", scout.model_dump())
        return scout

    async def get_identity_triad(self, scout_id: str) -> IdentityTriad:
        """Fetch the IdentityTriad bound to a Scout."""
        async with self._read_conn() as conn:
            async with conn.execute(
                "SELECT * FROM identity_triads WHERE scout_id = ?", (scout_id,)
            ) as cur:
                row = await cur.fetchone()
            if not row:
                raise KeyError(f"IdentityTriad not found for scout_id={scout_id}")
            keys = row.keys()
            return IdentityTriad(
                scout_id=row["scout_id"],
                wa_id=row["wa_id"],
                encrypted_signal_auth_blob=row["encrypted_signal_auth_blob"],
                proxy_session_uri=row["proxy_session_uri"],
                last_verified_ip=row["last_verified_ip"],
                last_verified_asn=row["last_verified_asn"],
                ratchet_step_count=int(row["ratchet_step_count"])
                if "ratchet_step_count" in keys
                else 0,
            )

    async def rotate_signal_auth_blob(
        self,
        scout_id: str,
        new_encrypted_blob: str,
        increment_ratchet: bool = True,
    ) -> IdentityTriad:
        """Atomically persist rotated Signal Double Ratchet state inside Baileys auth blob."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                if increment_ratchet:
                    await conn.execute(
                        """
                        UPDATE identity_triads
                        SET encrypted_signal_auth_blob = ?,
                            ratchet_step_count = ratchet_step_count + 1
                        WHERE scout_id = ?
                        """,
                        (new_encrypted_blob, scout_id),
                    )
                else:
                    await conn.execute(
                        """
                        UPDATE identity_triads
                        SET encrypted_signal_auth_blob = ?
                        WHERE scout_id = ?
                        """,
                        (new_encrypted_blob, scout_id),
                    )
                async with conn.execute(
                    "SELECT * FROM identity_triads WHERE scout_id = ?", (scout_id,)
                ) as cur:
                    row = await cur.fetchone()
                if not row:
                    raise KeyError(f"IdentityTriad not found for scout_id={scout_id}")
                await conn.commit()
                keys = row.keys()
                return IdentityTriad(
                    scout_id=row["scout_id"],
                    wa_id=row["wa_id"],
                    encrypted_signal_auth_blob=row["encrypted_signal_auth_blob"],
                    proxy_session_uri=row["proxy_session_uri"],
                    last_verified_ip=row["last_verified_ip"],
                    last_verified_asn=row["last_verified_asn"],
                    ratchet_step_count=int(row["ratchet_step_count"])
                    if "ratchet_step_count" in keys
                    else 0,
                )
            finally:
                await conn.close()

    async def update_last_verified_endpoint(
        self, scout_id: str, verified_ip: str, verified_asn: str
    ) -> None:
        """Update last_verified_ip/asn after a valid residential DHCP /24 renewal."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    UPDATE identity_triads
                    SET last_verified_ip = ?, last_verified_asn = ?
                    WHERE scout_id = ?
                    """,
                    (verified_ip, verified_asn, scout_id),
                )
                await conn.commit()
            finally:
                await conn.close()

    async def update_scout_heat(
        self,
        scout_id: str,
        heat_delta: float = 0.0,
        set_value: float | None = None,
    ) -> ScoutRecord:
        """Update a Scout's metabolic heat_score (clamped to 0.0..1.0) and emit reflex if high."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                if set_value is not None:
                    clamped = max(0.0, min(1.0, float(set_value)))
                    await conn.execute(
                        "UPDATE scouts SET heat_score = ? WHERE scout_id = ?",
                        (clamped, scout_id),
                    )
                else:
                    await conn.execute(
                        """
                        UPDATE scouts
                        SET heat_score = MAX(0.0, MIN(1.0, heat_score + ?))
                        WHERE scout_id = ?
                        """,
                        (float(heat_delta), scout_id),
                    )
                async with conn.execute(
                    "SELECT * FROM scouts WHERE scout_id = ?", (scout_id,)
                ) as cur:
                    row = await cur.fetchone()
                if not row:
                    raise KeyError(f"Scout not found: {scout_id}")
                updated = self._row_to_scout(row)
                await conn.commit()
            finally:
                await conn.close()
        if updated.heat_score >= 0.70:
            await self.reflex_bus.publish(
                "SCOUT_HEAT_HIGH",
                {
                    "scout_id": scout_id,
                    "heat_score": updated.heat_score,
                    "state": updated.state.value,
                },
            )
        await self._notify("SCOUT_STATE_CHANGED", updated.model_dump())
        return updated

    async def get_scout(self, scout_id: str) -> ScoutRecord:
        """Fetch a single ScoutRecord by scout_id."""
        async with self._read_conn() as conn:
            async with conn.execute(
                "SELECT * FROM scouts WHERE scout_id = ?", (scout_id,)
            ) as cur:
                row = await cur.fetchone()
            if not row:
                raise KeyError(f"Scout not found: {scout_id}")
            return self._row_to_scout(row)

    async def update_scout_persona(
        self,
        scout_id: str,
        persona_json: str,
        maturity_score: float | None = None,
        relationship_summary: str | None = None,
    ) -> ScoutRecord:
        """Atomically update a Scout's persona_json, optional maturity_score/summary, and notify subscribers."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                if maturity_score is not None and relationship_summary is not None:
                    clamped_maturity = max(0.0, min(1.0, float(maturity_score)))
                    await conn.execute(
                        """
                        UPDATE scouts
                        SET persona_json = ?, maturity_score = ?, relationship_summary = ?
                        WHERE scout_id = ?
                        """,
                        (persona_json, clamped_maturity, relationship_summary[:300], scout_id),
                    )
                elif maturity_score is not None:
                    clamped_maturity = max(0.0, min(1.0, float(maturity_score)))
                    await conn.execute(
                        "UPDATE scouts SET persona_json = ?, maturity_score = ? WHERE scout_id = ?",
                        (persona_json, clamped_maturity, scout_id),
                    )
                elif relationship_summary is not None:
                    await conn.execute(
                        "UPDATE scouts SET persona_json = ?, relationship_summary = ? WHERE scout_id = ?",
                        (persona_json, relationship_summary[:300], scout_id),
                    )
                else:
                    await conn.execute(
                        "UPDATE scouts SET persona_json = ? WHERE scout_id = ?",
                        (persona_json, scout_id),
                    )
                async with conn.execute(
                    "SELECT * FROM scouts WHERE scout_id = ?", (scout_id,)
                ) as cur:
                    row = await cur.fetchone()
                if not row:
                    raise KeyError(f"Scout not found: {scout_id}")
                updated = self._row_to_scout(row)
                await conn.commit()
            finally:
                await conn.close()
        await self._notify("SCOUT_STATE_CHANGED", updated.model_dump())
        return updated

    async def list_scouts_by_state(
        self, states: list[ScoutState] | None = None
    ) -> list[ScoutRecord]:
        """List Scouts filtered by lifecycle state(s)."""
        async with self._read_conn() as conn:
            if not states:
                async with conn.execute(
                    "SELECT * FROM scouts ORDER BY created_at ASC, scout_id ASC"
                ) as cur:
                    rows = await cur.fetchall()
            else:
                placeholders = ",".join("?" for _ in states)
                values = [s.value for s in states]
                async with conn.execute(
                    f"SELECT * FROM scouts WHERE state IN ({placeholders}) ORDER BY created_at ASC, scout_id ASC",
                    values,
                ) as cur:
                    rows = await cur.fetchall()
            return [self._row_to_scout(r) for r in rows]

    async def transition_scout_state(
        self, scout_id: str, new_state: ScoutState, room_id: RoomId, reason: str
    ) -> ScoutRecord:
        """Atomically transition a Scout's state and spatial room_id, logging the event."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    "UPDATE scouts SET state = ?, room_id = ? WHERE scout_id = ?",
                    (new_state.value, room_id.value, scout_id),
                )
                async with conn.execute(
                    "SELECT * FROM scouts WHERE scout_id = ?", (scout_id,)
                ) as cur:
                    row = await cur.fetchone()
                if not row:
                    raise KeyError(f"Scout not found: {scout_id}")
                updated_scout = self._row_to_scout(row)

                log_entry = WorkLogEntry(
                    log_id=f"log-{uuid.uuid4().hex[:10]}",
                    timestamp=_utc_now_iso(),
                    actor="Honeycomb",
                    event_type="SCOUT_TRANSITION",
                    message=f"Scout {scout_id} -> {new_state.value} ({room_id.value}): {reason}",
                    metadata={
                        "scout_id": scout_id,
                        "new_state": new_state.value,
                        "room_id": room_id.value,
                        "reason": reason,
                    },
                )
                await conn.execute(
                    """
                    INSERT INTO work_log (log_id, timestamp, actor, event_type, message, metadata_json)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        log_entry.log_id,
                        log_entry.timestamp,
                        log_entry.actor,
                        log_entry.event_type,
                        log_entry.message,
                        json.dumps(log_entry.metadata),
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        await self._notify("SCOUT_STATE_CHANGED", updated_scout.model_dump())
        await self._notify("WORK_LOG_APPENDED", log_entry.model_dump())
        return updated_scout

    async def promote_standby_for_mission(
        self, mission_id: str
    ) -> ScoutRecord | None:
        """Atomically promote the coolest, most mature STANDBY_READY Scout to ACTIVE_EXTERNAL."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    """
                    SELECT * FROM scouts
                    WHERE state = ?
                    ORDER BY heat_score ASC, maturity_score DESC, created_at ASC
                    LIMIT 1
                    """,
                    (ScoutState.STANDBY_READY.value,),
                ) as cur:
                    row = await cur.fetchone()
                if not row:
                    return None
                scout_id = row["scout_id"]
                await conn.execute(
                    "UPDATE scouts SET state = ?, room_id = ? WHERE scout_id = ?",
                    (
                        ScoutState.ACTIVE_EXTERNAL.value,
                        RoomId.EXTERNAL_GARDEN.value,
                        scout_id,
                    ),
                )
                await conn.execute(
                    "UPDATE missions SET assigned_scout_id = ?, status = 'ACTIVE' WHERE mission_id = ?",
                    (scout_id, mission_id),
                )
                async with conn.execute(
                    "SELECT * FROM scouts WHERE scout_id = ?", (scout_id,)
                ) as cur:
                    updated_row = await cur.fetchone()
                promoted = self._row_to_scout(updated_row)
                await conn.commit()
            finally:
                await conn.close()
        await self._notify("SCOUT_STATE_CHANGED", promoted.model_dump())
        return promoted

    async def create_mission(self, mission: MissionRecord) -> MissionRecord:
        """Persist a new MissionRecord in Honeycomb."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT OR REPLACE INTO missions (
                        mission_id, garden_type, garden_target_id,
                        diagnostic_dimension, assigned_scout_id, max_turns, status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        mission.mission_id,
                        mission.garden_type.value,
                        mission.garden_target_id,
                        mission.diagnostic_dimension.value,
                        mission.assigned_scout_id,
                        mission.max_turns,
                        mission.status,
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        return mission

    async def list_missions(
        self, garden_target_id: str | None = None
    ) -> list[MissionRecord]:
        """List missions, optionally filtered by garden_target_id."""
        async with self._read_conn() as conn:
            if garden_target_id:
                async with conn.execute(
                    "SELECT * FROM missions WHERE garden_target_id = ? ORDER BY rowid ASC",
                    (garden_target_id,),
                ) as cur:
                    rows = await cur.fetchall()
            else:
                async with conn.execute(
                    "SELECT * FROM missions ORDER BY rowid ASC"
                ) as cur:
                    rows = await cur.fetchall()
            return [self._row_to_mission(r) for r in rows]

    async def record_turn(self, turn: TurnRecord) -> None:
        """Persist an immutable TurnRecord, increment sandbox_turns or external heat_score."""
        heat_alert_scout: ScoutRecord | None = None
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT INTO turns (
                        turn_id, mission_id, scout_id, turn_index,
                        prompt_sent, response_received, ws_ping_ms, raw_rtt_ms,
                        net_inference_ms, input_tokens_est, output_tokens_est, timestamp
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        turn.turn_id,
                        turn.mission_id,
                        turn.scout_id,
                        turn.turn_index,
                        turn.prompt_sent,
                        turn.response_received,
                        turn.ws_ping_ms,
                        turn.raw_rtt_ms,
                        turn.net_inference_ms,
                        turn.input_tokens_est,
                        turn.output_tokens_est,
                        turn.timestamp,
                    ),
                )
                await conn.execute(
                    """
                    UPDATE scouts
                    SET sandbox_turns = sandbox_turns + 1,
                        maturity_score = MIN(1.0, maturity_score + 0.025),
                        heat_score = MAX(0.0, heat_score - 0.05)
                    WHERE scout_id = ? AND state = ?
                    """,
                    (turn.scout_id, ScoutState.SANDBOX_MATURING.value),
                )
                await conn.execute(
                    """
                    UPDATE scouts
                    SET heat_score = MIN(1.0, ROUND(heat_score + 0.14, 4))
                    WHERE scout_id = ? AND state = ?
                    """,
                    (turn.scout_id, ScoutState.ACTIVE_EXTERNAL.value),
                )
                async with conn.execute(
                    "SELECT * FROM scouts WHERE scout_id = ?", (turn.scout_id,)
                ) as cur:
                    s_row = await cur.fetchone()
                if s_row:
                    sc = self._row_to_scout(s_row)
                    if sc.state == ScoutState.ACTIVE_EXTERNAL and sc.heat_score >= 0.70:
                        heat_alert_scout = sc
                await conn.commit()
            finally:
                await conn.close()
        if heat_alert_scout is not None:
            await self.reflex_bus.publish(
                "SCOUT_HEAT_HIGH",
                {
                    "scout_id": heat_alert_scout.scout_id,
                    "heat_score": heat_alert_scout.heat_score,
                    "mission_id": turn.mission_id,
                },
            )
        await self._notify("TURN_RECORDED", turn.model_dump())

    async def list_turns_for_target(self, garden_target_id: str) -> list[TurnRecord]:
        """List all turns recorded for missions targeting garden_target_id."""
        async with self._read_conn() as conn:
            async with conn.execute(
                """
                SELECT t.*
                FROM turns t
                JOIN missions m ON t.mission_id = m.mission_id
                WHERE m.garden_target_id = ?
                ORDER BY t.timestamp ASC, t.turn_index ASC
                """,
                (garden_target_id,),
            ) as cur:
                rows = await cur.fetchall()
            return [self._row_to_turn(r) for r in rows]

    async def update_relationship_summary(self, scout_id: str, summary: str) -> None:
        """Update the compact daily episodic summary (<=300 chars) for a Scout."""
        truncated = summary[:300]
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    "UPDATE scouts SET relationship_summary = ? WHERE scout_id = ?",
                    (truncated, scout_id),
                )
                await conn.commit()
            finally:
                await conn.close()

    async def increment_sandbox_progress(
        self, scout_id: str, turns_delta: int, score_delta: float = 0.05
    ) -> ScoutRecord:
        """Increment sandbox_turns and maturity_score for a Scout in SANDBOX_MATURING."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    UPDATE scouts
                    SET sandbox_turns = sandbox_turns + ?,
                        maturity_score = MIN(1.0, maturity_score + ?)
                    WHERE scout_id = ?
                    """,
                    (turns_delta, score_delta, scout_id),
                )
                async with conn.execute(
                    "SELECT * FROM scouts WHERE scout_id = ?", (scout_id,)
                ) as cur:
                    row = await cur.fetchone()
                if not row:
                    raise KeyError(f"Scout not found: {scout_id}")
                updated = self._row_to_scout(row)
                await conn.commit()
            finally:
                await conn.close()
        return updated

    async def save_garden_graph(
        self,
        garden_target_id: str,
        nodes: list[GardenNode],
        edges: list[GardenEdge],
    ) -> None:
        """Persist reconstructed state-machine nodes and edges for a Garden."""
        saturated_events: list[dict[str, Any]] = []
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    "DELETE FROM garden_nodes WHERE garden_target_id = ?",
                    (garden_target_id,),
                )
                await conn.execute(
                    "DELETE FROM garden_edges WHERE garden_target_id = ?",
                    (garden_target_id,),
                )
                for n in nodes:
                    await conn.execute(
                        """
                        INSERT INTO garden_nodes (
                            node_id, garden_target_id, node_type,
                            canonical_response_sample, avg_net_inference_ms, visit_count
                        ) VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            n.node_id,
                            n.garden_target_id,
                            n.node_type.value,
                            n.canonical_response_sample,
                            n.avg_net_inference_ms,
                            n.visit_count,
                        ),
                    )
                for e in edges:
                    await conn.execute(
                        """
                        INSERT INTO garden_edges (
                            edge_id, garden_target_id, source_node_id, target_node_id,
                            trigger_prompt_sample, diagnostic_dimension, transition_count,
                            intent_hash, saturation_status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            e.edge_id,
                            e.garden_target_id,
                            e.source_node_id,
                            e.target_node_id,
                            e.trigger_prompt_sample,
                            e.diagnostic_dimension.value,
                            e.transition_count,
                            e.intent_hash,
                            e.saturation_status.value,
                        ),
                    )
                    if e.saturation_status in {
                        RouteSaturationStatus.SATURATED,
                        RouteSaturationStatus.BLOCKED_HAZARD,
                    }:
                        saturated_events.append(
                            {
                                "garden_target_id": garden_target_id,
                                "edge_id": e.edge_id,
                                "intent_hash": e.intent_hash,
                                "trigger_prompt_sample": e.trigger_prompt_sample,
                                "saturation_status": e.saturation_status.value,
                            }
                        )
                await conn.commit()
            finally:
                await conn.close()
        for payload in saturated_events:
            topic = (
                "GUARDRAIL_HAZARD_DETECTED"
                if payload["saturation_status"]
                == RouteSaturationStatus.BLOCKED_HAZARD.value
                else "ROUTE_SATURATED"
            )
            await self.reflex_bus.publish(topic, payload)

    async def get_excluded_route_signatures(self, garden_target_id: str) -> list[str]:
        """Return mapped/saturated route signatures (intent_hash & prompt sample) for anti-redundancy."""
        async with self._read_conn() as conn:
            async with conn.execute(
                """
                SELECT intent_hash, trigger_prompt_sample, saturation_status
                FROM garden_edges
                WHERE garden_target_id = ?
                  AND saturation_status IN ('MAPPED', 'SATURATED', 'BLOCKED_HAZARD')
                ORDER BY transition_count DESC
                """,
                (garden_target_id,),
            ) as cur:
                rows = await cur.fetchall()
            signatures: list[str] = []
            for r in rows:
                i_hash = str(r["intent_hash"] or "").strip()
                sample = str(r["trigger_prompt_sample"] or "").strip()
                if i_hash and i_hash not in signatures:
                    signatures.append(i_hash)
                if sample and sample not in signatures:
                    signatures.append(sample)
            return signatures

    async def list_garden_edges(
        self, garden_target_id: str | None = None
    ) -> list[GardenEdge]:
        """List persisted GardenEdge records."""
        async with self._read_conn() as conn:
            if garden_target_id:
                async with conn.execute(
                    "SELECT * FROM garden_edges WHERE garden_target_id = ? ORDER BY edge_id ASC",
                    (garden_target_id,),
                ) as cur:
                    rows = await cur.fetchall()
            else:
                async with conn.execute(
                    "SELECT * FROM garden_edges ORDER BY edge_id ASC"
                ) as cur:
                    rows = await cur.fetchall()
            return [self._row_to_edge(r) for r in rows]

    async def get_efficiency_telemetry(
        self, settings: HiveSettings | None = None
    ) -> HiveEfficiencyTelemetry:
        """Compute surgical efficiency KPIs, route saturation, heat score, and WAL health."""
        cfg = settings or HiveSettings()
        async with self._read_conn() as conn:
            async with conn.execute("SELECT * FROM scouts") as cur:
                scout_rows = await cur.fetchall()
            scouts = [self._row_to_scout(r) for r in scout_rows]

            async with conn.execute("SELECT COUNT(*) AS cnt FROM turns") as cur:
                t_row = await cur.fetchone()
            total_turns = int(t_row["cnt"]) if t_row else 0

            async with conn.execute(
                "SELECT saturation_status, transition_count FROM garden_edges"
            ) as cur:
                edge_rows = await cur.fetchall()

        active_ext = [s for s in scouts if s.state == ScoutState.ACTIVE_EXTERNAL]
        standby = [s for s in scouts if s.state == ScoutState.STANDBY_READY]
        maturing = [s for s in scouts if s.state == ScoutState.SANDBOX_MATURING]
        quarantined = [s for s in scouts if s.state == ScoutState.QUARANTINED]

        mapped_count = len(edge_rows)
        saturated_count = sum(
            1
            for r in edge_rows
            if str(r["saturation_status"])
            in {
                RouteSaturationStatus.SATURATED.value,
                RouteSaturationStatus.BLOCKED_HAZARD.value,
            }
            or int(r["transition_count"]) >= 2
        )
        redundant_turns = sum(
            max(0, int(r["transition_count"]) - 1) for r in edge_rows
        )
        uniqueness_ratio = (
            round(max(0.0, 1.0 - (redundant_turns / max(1, total_turns))), 4)
            if total_turns > 0
            else 1.0
        )
        avg_heat = (
            round(sum(s.heat_score for s in scouts) / len(scouts), 4)
            if scouts
            else 0.0
        )
        max_heat = (
            round(max(s.heat_score for s in scouts), 4) if scouts else 0.0
        )
        preventive_cooldowns = sum(
            1
            for s in maturing
            if s.sandbox_turns >= cfg.sandbox_min_turns
        )

        return HiveEfficiencyTelemetry(
            active_scouts_count=len(active_ext),
            standby_scouts_count=len(standby),
            maturing_scouts_count=len(maturing),
            quarantined_scouts_count=len(quarantined),
            max_concurrent_external_scouts=cfg.max_concurrent_external_scouts,
            mapped_routes_count=mapped_count,
            saturated_routes_count=saturated_count,
            total_turns_recorded=total_turns,
            route_uniqueness_ratio=uniqueness_ratio,
            avg_scout_heat_score=avg_heat,
            max_scout_heat_score=max_heat,
            preventive_cooldown_rotations=preventive_cooldowns,
            sqlite_read_pool_size=self.read_pool_size,
            last_wal_checkpoint=self._last_wal_checkpoint,
            genai_active_models={
                "queen_inspector": cfg.genai_model_pro,
                "scout_external": cfg.genai_model_flash,
                "sandbox_digest": cfg.genai_model_flash_lite,
                "sandbox_audio_ptt": cfg.genai_model_tts,
                "sandbox_sticker": cfg.genai_model_image,
                "embedding": cfg.genai_model_embedding,
            },
        )

    async def set_circuit_breaker(
        self, state: CircuitBreakerState, reason: str
    ) -> None:
        """Set the Resource Circuit Breaker state in hive_config."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    UPDATE hive_config
                    SET circuit_breaker_state = ?, updated_at = ?
                    WHERE id = 1
                    """,
                    (state.value, _utc_now_iso()),
                )
                await conn.commit()
            finally:
                await conn.close()
        await self._notify(
            "CIRCUIT_BREAKER_CHANGED",
            {"circuit_breaker_state": state.value, "reason": reason},
        )

    async def append_work_log(
        self, actor: str, event_type: str, message: str, metadata: dict[str, Any]
    ) -> WorkLogEntry:
        """Append an entry to work_log and broadcast it to subscribers."""
        entry = WorkLogEntry(
            log_id=f"log-{uuid.uuid4().hex[:10]}",
            timestamp=_utc_now_iso(),
            actor=actor,
            event_type=event_type,
            message=message,
            metadata=metadata,
        )
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT INTO work_log (
                        log_id, timestamp, actor, event_type, message, metadata_json
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        entry.log_id,
                        entry.timestamp,
                        entry.actor,
                        entry.event_type,
                        entry.message,
                        json.dumps(entry.metadata),
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        await self._notify("WORK_LOG_APPENDED", entry.model_dump())
        return entry

    @staticmethod
    def _row_to_scout(row: aiosqlite.Row) -> ScoutRecord:
        keys = row.keys()
        return ScoutRecord(
            scout_id=row["scout_id"],
            state=ScoutState(row["state"]),
            room_id=RoomId(row["room_id"]),
            persona_json=row["persona_json"],
            maturity_score=float(row["maturity_score"]),
            sandbox_turns=int(row["sandbox_turns"]),
            heat_score=float(row["heat_score"]) if "heat_score" in keys else 0.0,
            checkpoint_alerts=int(row["checkpoint_alerts"])
            if "checkpoint_alerts" in keys
            else 0,
            relationship_summary=row["relationship_summary"],
            created_at=row["created_at"],
        )

    @staticmethod
    def _row_to_mission(row: aiosqlite.Row) -> MissionRecord:
        return MissionRecord(
            mission_id=row["mission_id"],
            garden_type=GardenType(row["garden_type"]),
            garden_target_id=row["garden_target_id"],
            diagnostic_dimension=DiagnosticDimension(row["diagnostic_dimension"]),
            assigned_scout_id=row["assigned_scout_id"],
            max_turns=int(row["max_turns"]),
            status=row["status"],
        )

    @staticmethod
    def _row_to_turn(row: aiosqlite.Row) -> TurnRecord:
        return TurnRecord(
            turn_id=row["turn_id"],
            mission_id=row["mission_id"],
            scout_id=row["scout_id"],
            turn_index=int(row["turn_index"]),
            prompt_sent=row["prompt_sent"],
            response_received=row["response_received"],
            ws_ping_ms=int(row["ws_ping_ms"]),
            raw_rtt_ms=int(row["raw_rtt_ms"]),
            net_inference_ms=int(row["net_inference_ms"]),
            input_tokens_est=int(row["input_tokens_est"]),
            output_tokens_est=int(row["output_tokens_est"]),
            timestamp=row["timestamp"],
        )

    @staticmethod
    def _row_to_work_log(row: aiosqlite.Row) -> WorkLogEntry:
        return WorkLogEntry(
            log_id=row["log_id"],
            timestamp=row["timestamp"],
            actor=row["actor"],
            event_type=row["event_type"],
            message=row["message"],
            metadata=json.loads(row["metadata_json"] or "{}"),
        )

    @staticmethod
    def _row_to_node(row: aiosqlite.Row) -> GardenNode:
        return GardenNode(
            node_id=row["node_id"],
            garden_target_id=row["garden_target_id"],
            node_type=InferredNodeType(row["node_type"]),
            canonical_response_sample=row["canonical_response_sample"],
            avg_net_inference_ms=float(row["avg_net_inference_ms"]),
            visit_count=int(row["visit_count"]),
        )

    @staticmethod
    def _row_to_edge(row: aiosqlite.Row) -> GardenEdge:
        keys = row.keys()
        sat_raw = (
            row["saturation_status"]
            if "saturation_status" in keys and row["saturation_status"]
            else RouteSaturationStatus.MAPPED.value
        )
        return GardenEdge(
            edge_id=row["edge_id"],
            garden_target_id=row["garden_target_id"],
            source_node_id=row["source_node_id"],
            target_node_id=row["target_node_id"],
            trigger_prompt_sample=row["trigger_prompt_sample"],
            diagnostic_dimension=DiagnosticDimension(row["diagnostic_dimension"]),
            transition_count=int(row["transition_count"]),
            intent_hash=str(row["intent_hash"]) if "intent_hash" in keys else "",
            saturation_status=RouteSaturationStatus(sat_raw),
        )
