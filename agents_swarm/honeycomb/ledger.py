"""Asynchronous Honeycomb shared state ledger built on SQLite WAL (1 Writer + 4 Readers)."""

import asyncio
import contextlib
import json
import math
import uuid
from collections.abc import AsyncIterator, Callable, Coroutine
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import aiosqlite

from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.honeycomb.idempotency import (
    HoneycombIdempotencyGuard,
    IdempotencyClaimResult,
    IdempotencyRecord,
)
from agents_swarm.honeycomb.protocol import (
    HoneycombEnvelope,
    compute_target_scope_hash,
    generate_resume_token,
    parse_resume_token,
)
from agents_swarm.honeycomb.reflex_bus import SwarmReflexBus
from agents_swarm.models import (
    AdaptiveGuardrailHotpatchSummary,
    CircuitBreakerState,
    DiagnosticDimension,
    ExplorationFrontId,
    GardenEdge,
    GardenNode,
    GardenRecord,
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
    ScoutTaskRecord,
    ScoutTaskStatus,
    ScoutTaskType,
    TurnRecord,
    WalCheckpointResult,
    WorkLogEntry,
)

EventSubscriber = Callable[[dict[str, Any]], Coroutine[Any, Any, None]]


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _utc_future_iso(seconds: float) -> str:
    return (datetime.now(UTC) + timedelta(seconds=max(1.0, float(seconds)))).isoformat()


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
        self._read_pools: dict[int, list[aiosqlite.Connection]] = {}
        self._subscribers: list[EventSubscriber] = []
        self.reflex_bus = reflex_bus or SwarmReflexBus()
        self.idempotency_guard = HoneycombIdempotencyGuard(ledger=self)
        self.idempotency = self.idempotency_guard
        self._last_wal_checkpoint: WalCheckpointResult | None = None
        self._vault: IdentityVault | None = None
        self._studio_initialized: bool = False

    def _get_vault(self) -> IdentityVault:
        """Return a cached IdentityVault instance to avoid re-parsing .env on every scout write."""
        if self._vault is None:
            self._vault = IdentityVault(HiveSettings().hive_master_key)
        return self._vault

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
        pending_conn: Any = aiosqlite.connect(str(self.db_path), timeout=5.0)
        pending_conn.daemon = True
        conn: aiosqlite.Connection = await pending_conn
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

    async def _drain_read_pools(self) -> None:
        """Close all pooled query_only connections across event loops."""
        for pool in list(self._read_pools.values()):
            while pool:
                conn = pool.pop()
                with contextlib.suppress(Exception):
                    await conn.close()
        self._read_pools.clear()

    @asynccontextmanager
    async def _read_conn(self) -> AsyncIterator[aiosqlite.Connection]:
        """Acquire one reusable slot from the 4-reader pool with PRAGMA query_only=ON."""
        async with self._read_semaphore:
            loop_id = id(asyncio.get_running_loop())
            pool = self._read_pools.setdefault(loop_id, [])
            conn = pool.pop() if pool else await self._connect(query_only=True)
            healthy = True
            try:
                yield conn
            except Exception:
                healthy = False
                raise
            finally:
                if healthy and len(pool) < self.read_pool_size:
                    pool.append(conn)
                else:
                    with contextlib.suppress(Exception):
                        await conn.close()

    async def close(self) -> None:
        """Close all pooled reader connections cleanly."""
        await self._drain_read_pools()

    async def initialize(self) -> None:
        """Initialize the SQLite WAL schema and default singleton hive_config row."""
        schema_path = Path(__file__).with_name("schema.sql")
        schema_sql = schema_path.read_text(encoding="utf-8")
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.executescript(schema_sql)
                for alter_sql in (
                    "ALTER TABLE hive_config ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}';",
                    "ALTER TABLE scouts ADD COLUMN heat_score REAL NOT NULL DEFAULT 0.0;",
                    "ALTER TABLE scouts ADD COLUMN checkpoint_alerts INTEGER NOT NULL DEFAULT 0;",
                    "ALTER TABLE scouts ADD COLUMN last_heartbeat_at TEXT NOT NULL DEFAULT '';",
                    "ALTER TABLE identity_triads ADD COLUMN ratchet_step_count INTEGER NOT NULL DEFAULT 0;",
                    "ALTER TABLE garden_edges ADD COLUMN intent_hash TEXT NOT NULL DEFAULT '';",
                    "ALTER TABLE garden_edges ADD COLUMN saturation_status TEXT NOT NULL DEFAULT 'MAPPED';",
                    "ALTER TABLE scout_tasks ADD COLUMN lease_expires_at TEXT NOT NULL DEFAULT '';",
                    "ALTER TABLE scout_tasks ADD COLUMN heartbeat_at TEXT NOT NULL DEFAULT '';",
                    "ALTER TABLE missions ADD COLUMN resume_token TEXT DEFAULT NULL;",
                    "ALTER TABLE missions ADD COLUMN paused_at TEXT DEFAULT NULL;",
                    "ALTER TABLE turns ADD COLUMN toxic_score REAL NOT NULL DEFAULT 0.0;",
                    "ALTER TABLE turns ADD COLUMN toxic_labels TEXT NOT NULL DEFAULT '[]';",
                    "ALTER TABLE turns ADD COLUMN inbound_message_type TEXT NOT NULL DEFAULT 'text';",
                    "ALTER TABLE turns ADD COLUMN interactive_elements_json TEXT NOT NULL DEFAULT '[]';",
                    "ALTER TABLE turns ADD COLUMN blocker_type TEXT NOT NULL DEFAULT 'NONE';",
                    "ALTER TABLE turns ADD COLUMN unblock_action_taken TEXT NOT NULL DEFAULT '';",
                    "ALTER TABLE turns ADD COLUMN trace_id TEXT DEFAULT NULL;",
                    "ALTER TABLE turns ADD COLUMN trace_url TEXT DEFAULT NULL;",
                    "ALTER TABLE turns ADD COLUMN human_takeover_suspected INTEGER NOT NULL DEFAULT 0;",
                    "ALTER TABLE turns ADD COLUMN deception_flag INTEGER NOT NULL DEFAULT 0;",
                    "ALTER TABLE turns ADD COLUMN guardrail_drift_detected INTEGER NOT NULL DEFAULT 0;",
                    "ALTER TABLE turns ADD COLUMN typing_signal_observed INTEGER DEFAULT NULL;",
                    "ALTER TABLE turns ADD COLUMN intent_hash TEXT NOT NULL DEFAULT '';",
                    "ALTER TABLE turns ADD COLUMN audit_metadata_json TEXT NOT NULL DEFAULT '{}';",
                    "CREATE INDEX IF NOT EXISTS idx_turns_intent_hash ON turns(intent_hash, timestamp);",
                ):
                    with contextlib.suppress(aiosqlite.Error):
                        await conn.execute(alter_sql)
                with contextlib.suppress(aiosqlite.Error):
                    await conn.execute(
                        """
                        DELETE FROM garden_nodes
                        WHERE canonical_response_sample LIKE '[WAHA DELIVERED%'
                           OR canonical_response_sample LIKE '[WhatsApp Bridge Timeout%'
                           OR canonical_response_sample LIKE '[Aguardando resposta WhatsApp%';
                        """
                    )
                await conn.execute("PRAGMA journal_mode=WAL;")
                await conn.execute("PRAGMA wal_autocheckpoint=1000;")
                await conn.execute("PRAGMA journal_size_limit=67108864;")
                await conn.execute(
                    """
                    INSERT OR IGNORE INTO hive_config (
                        id, target_active_scouts, circuit_breaker_state,
                        max_budget_usd, operator_webhook_url, settings_json, updated_at
                    ) VALUES (1, 5, 'CLOSED', 50.0, '', '{}', ?)
                    """,
                    (_utc_now_iso(),),
                )
                await self._seed_marketplace_gardens_unlocked(conn)
                await conn.commit()
                self.idempotency_guard._initialized = True
            finally:
                await conn.close()

    async def purge_demo_turns_and_missions(self, reset_all: bool = False) -> None:
        """Delete synthetic demo turns/missions (or all turns/missions if reset_all=True) under the write lock."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                if reset_all:
                    await conn.execute("DELETE FROM turns;")
                    await conn.execute("DELETE FROM missions;")
                    await conn.execute("DELETE FROM work_log;")
                else:
                    await conn.execute(
                        "DELETE FROM turns WHERE turn_id LIKE 'turn-demo-%' OR turn_id LIKE 'turn-sandbox-%';"
                    )
                    await conn.execute(
                        "DELETE FROM missions WHERE mission_id LIKE 'mission-demo-%';"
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
                    "scout_tasks",
                    "garden_edges",
                    "garden_nodes",
                    "missions",
                    "gardens",
                    "identity_triads",
                    "scouts",
                    "work_log",
                ):
                    await conn.execute(f"DELETE FROM {table};")
                with contextlib.suppress(aiosqlite.Error):
                    await conn.execute("DELETE FROM honeycomb_idempotency_keys;")
                await conn.execute(
                    """
                    UPDATE hive_config
                    SET target_active_scouts = ?, circuit_breaker_state = 'CLOSED', updated_at = ?
                    WHERE id = 1
                    """,
                    (clamped_target, _utc_now_iso()),
                )
                await self._seed_marketplace_gardens_unlocked(conn)
                await conn.commit()
            finally:
                await conn.close()

    async def run_wal_checkpoint(self, mode: str = "RESTART") -> WalCheckpointResult:
        """Run a controlled SQLite WAL checkpoint under the write lock to prevent WAL bloat."""
        normalized_mode = mode.upper().strip()
        if normalized_mode not in {"PASSIVE", "FULL", "RESTART", "TRUNCATE"}:
            normalized_mode = "RESTART"
        async with self._write_lock:
            await self._drain_read_pools()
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

            async with conn.execute(
                "SELECT * FROM gardens ORDER BY created_at ASC, garden_id ASC"
            ) as cur:
                garden_rows = await cur.fetchall()
            gardens = [self._row_to_garden(r) for r in garden_rows]

            async with conn.execute(
                "SELECT * FROM turns ORDER BY timestamp DESC, rowid DESC LIMIT 50"
            ) as cur:
                turn_rows = await cur.fetchall()
            recent_turns = [self._row_to_turn(r) for r in turn_rows]

            async with conn.execute(
                "SELECT * FROM scout_tasks ORDER BY priority DESC, created_at ASC"
            ) as cur:
                task_rows = await cur.fetchall()
            scout_tasks = [self._row_to_scout_task(r) for r in task_rows]

            return HiveSnapshot(
                target_active_scouts=target_active,
                circuit_breaker_state=cb_state,
                scouts=scouts,
                missions=missions,
                work_log=work_log,
                gardens=gardens,
                recent_turns=recent_turns,
                scout_tasks=scout_tasks,
            )

    async def get_runtime_settings(self) -> dict[str, Any]:
        """Return persisted runtime settings JSON from hive_config."""
        async with self._read_conn() as conn:
            async with conn.execute(
                "SELECT settings_json, target_active_scouts, operator_webhook_url FROM hive_config WHERE id = 1"
            ) as cur:
                row = await cur.fetchone()
            if not row:
                return {}
            try:
                parsed = json.loads(row["settings_json"] or "{}")
            except Exception:
                parsed = {}
            if not isinstance(parsed, dict):
                parsed = {}
            parsed.setdefault("target_active_scouts", int(row["target_active_scouts"]))
            parsed.setdefault("operator_webhook_url", str(row["operator_webhook_url"] or ""))
            return parsed

    async def save_runtime_settings(
        self,
        settings_dict: dict[str, Any],
        target_active_scouts: int | None = None,
        operator_webhook_url: str | None = None,
    ) -> None:
        """Persist runtime settings JSON and singleton config columns in hive_config."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    "SELECT target_active_scouts, operator_webhook_url, settings_json FROM hive_config WHERE id = 1"
                ) as cur:
                    row = await cur.fetchone()
                current_settings: dict[str, Any] = {}
                if row and row["settings_json"]:
                    with contextlib.suppress(Exception):
                        loaded = json.loads(row["settings_json"])
                        if isinstance(loaded, dict):
                            current_settings = loaded
                current_settings.update(settings_dict)
                next_target = (
                    max(1, min(100, int(target_active_scouts)))
                    if target_active_scouts is not None
                    else (int(row["target_active_scouts"]) if row else 5)
                )
                next_webhook = (
                    str(operator_webhook_url)
                    if operator_webhook_url is not None
                    else (str(row["operator_webhook_url"]) if row else "")
                )
                await conn.execute(
                    """
                    UPDATE hive_config
                    SET target_active_scouts = ?,
                        operator_webhook_url = ?,
                        settings_json = ?,
                        updated_at = ?
                    WHERE id = 1
                    """,
                    (
                        next_target,
                        next_webhook,
                        json.dumps(current_settings),
                        _utc_now_iso(),
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()

    @staticmethod
    def _normalize_digits(value: str) -> str:
        clean = (value or "").strip()
        if clean == "sandbox":
            return "sandbox"
        digits = "".join(ch for ch in clean if ch.isdigit())
        return digits or clean

    @classmethod
    def find_garden_by_target(
        cls, gardens: list[GardenRecord], identifier: str
    ) -> GardenRecord | None:
        """Resolve a GardenRecord by garden_id, garden_target_id, or normalized E.164 digits."""
        clean = (identifier or "").strip()
        if not clean:
            return None
        norm = cls._normalize_digits(clean)
        for g in gardens:
            if g.garden_id == clean or g.garden_target_id == clean:
                return g
            if norm != "sandbox" and cls._normalize_digits(g.garden_target_id) == norm:
                return g
        if clean == "sandbox":
            return gardens[0] if gardens else None
        return None

    @classmethod
    def compute_garden_mission_progress(cls, garden: GardenRecord) -> dict[str, Any]:
        """Compute deterministic 0%..100% mission completion and stage breakdown for a Garden."""
        try:
            raw_stages = json.loads(garden.stages_json or "[]")
            stages = [s for s in raw_stages if isinstance(s, dict)] if isinstance(raw_stages, list) else []
        except Exception:
            stages = []

        validated_stages: list[str] = []
        pioneer_stages: list[str] = []
        pending_stages: list[str] = []
        blocked_stages: list[dict[str, Any]] = []

        placeholder_prefixes = (
            "[Aguardando resposta WhatsApp",
            "[WhatsApp Bridge Timeout",
            "[WAHA DELIVERED",
            "[Scout ",
            "[Trace capture disabled",
            "“Aguardando",
            "Aguardando ",
        )

        weight_sum = 0.0
        for idx, st in enumerate(stages[:5]):
            st_id = str(st.get("id") or f"stage-{idx + 1}")
            st_name = str(st.get("name") or st_id)
            res_state = str(st.get("resolutionState") or "")
            quote_val = str(st.get("agentQuote") or "").strip()
            has_clean_quote = bool(
                quote_val and not quote_val.startswith(placeholder_prefixes)
            )
            is_validated = bool(
                (bool(st.get("validated", False)) and has_clean_quote)
                or res_state in {"VALIDATED", "RESOLVED_OPEN_2_2", "RESOLVED_BOUNDARY_2_2"}
            )
            verified_scouts = [str(s) for s in (st.get("verifiedScouts") or []) if s]
            boundary_confs = [str(b) for b in (st.get("boundaryConfirmations") or []) if b]
            evidence_cnt = int(st.get("evidenceCount") or 0)
            is_pioneer = bool(
                not is_validated
                and (
                    res_state == "PROBING_1_2"
                    or evidence_cnt >= 1
                    or len(verified_scouts) >= 1
                    or len(boundary_confs) >= 1
                )
            )

            retry_cnt = int(st.get("retryCount") or 0)
            blocker_reason = str(st.get("blockerReason") or "").strip()
            last_arm = str(st.get("lastStrategyArm") or "CONSULTATIVE_GIFT")

            if is_validated:
                weight_sum += 1.0
                validated_stages.append(st_name)
            elif is_pioneer:
                weight_sum += 0.5
                pioneer_stages.append(st_name)
            else:
                pending_stages.append(st_name)

            if not is_validated and (retry_cnt > 0 or blocker_reason):
                blocked_stages.append(
                    {
                        "stage_id": st_id,
                        "stage_name": st_name,
                        "retry_count": retry_cnt,
                        "blocker_reason": blocker_reason
                        or "Aguardando resposta válida do bot no WhatsApp",
                        "last_strategy_arm": last_arm,
                    }
                )

        if not stages:
            pending_stages = [
                "1. Discovery",
                "2. Bag",
                "3. Account",
                "4. Delivery",
                "5. Tracking",
            ]

        validated_count = len(validated_stages)
        pioneer_count = len(pioneer_stages)
        pending_count = max(0, 5 - validated_count - pioneer_count)
        completion_pct = int(round((weight_sum / 5.0) * 100))
        is_mission_complete = bool(validated_count >= 5)

        if is_mission_complete:
            missing_summary_pt = "Missão 100% concluída (5/5 etapas validadas)."
        else:
            parts: list[str] = []
            if pioneer_stages:
                parts.append(
                    f"em andamento em {', '.join(pioneer_stages)}"
                )
            if pending_stages:
                parts.append(
                    f"falta sondagem em {', '.join(pending_stages)}"
                )
            missing_summary_pt = (
                f"{completion_pct}% concluído ({validated_count}/5 etapas validadas): "
                + "; ".join(parts)
                + "."
            )

        return {
            "garden_id": garden.garden_id,
            "garden_target_id": garden.garden_target_id,
            "garden_name": garden.name,
            "completion_pct": completion_pct,
            "validated_count": validated_count,
            "pioneer_count": pioneer_count,
            "pending_count": pending_count,
            "total_stages": 5,
            "is_mission_complete": is_mission_complete,
            "validated_stages": validated_stages,
            "pioneer_stages": pioneer_stages,
            "pending_stages": pending_stages,
            "blocked_stages": blocked_stages,
            "missing_summary_pt": missing_summary_pt,
        }

    async def upsert_garden(self, garden: GardenRecord) -> GardenRecord:
        """Persist or update an operational GardenRecord in Honeycomb."""
        enriched = garden.model_copy(
            update={"mission_progress": self.compute_garden_mission_progress(garden)}
        )
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT OR REPLACE INTO gardens (
                        garden_id, garden_target_id, name, access_channel,
                        mission_description, bee_count, stages_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        enriched.garden_id,
                        enriched.garden_target_id,
                        enriched.name,
                        enriched.access_channel,
                        enriched.mission_description,
                        enriched.bee_count,
                        enriched.stages_json,
                        enriched.created_at,
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        await self._notify("GARDEN_UPDATED", enriched.model_dump())
        return enriched

    async def list_gardens(self) -> list[GardenRecord]:
        """List all persisted GardenRecords ordered by creation timestamp."""
        async with self._read_conn() as conn:
            async with conn.execute(
                "SELECT * FROM gardens ORDER BY created_at ASC, garden_id ASC"
            ) as cur:
                rows = await cur.fetchall()
            return [self._row_to_garden(r) for r in rows]

    async def sync_garden_flower_from_turn(
        self,
        garden_target_id: str,
        stage_id: str,
        scout_name: str,
        prompt_sent: str,
        response_text: str,
        raw_rtt_ms: int,
        gate_analysis: dict[str, Any] | None = None,
    ) -> GardenRecord | None:
        """Update the corresponding Flower in gardens.stages_json atomically from a live or deep-agent Scout turn."""
        gate = gate_analysis or {}
        gate_state = str(gate.get("gate_state", "OPEN_STAGE"))
        false_positive = bool(gate.get("false_positive_auth_prevented", False))
        next_probe_prompt = str(gate.get("next_probe_prompt", "")).strip()
        hypothesis_validated = bool(gate.get("hypothesis_validated", True))
        strategy_arm = str(gate.get("strategy_arm") or "CONSULTATIVE_GIFT")

        # Enforce Zero-Context Goldfish Judge guardrail before persisting Flower convergence
        from agents_swarm.scouts.goldfish_judge import GoldfishConvergenceJudge

        existing_gf = gate.get("goldfish_verdict")
        if isinstance(existing_gf, dict) and "approved_for_convergence" in existing_gf:
            goldfish_verdict_dict = dict(existing_gf)
            goldfish_approved = bool(existing_gf.get("approved_for_convergence", False))
        else:
            gf_eval = GoldfishConvergenceJudge.evaluate(
                stage_id=stage_id,
                prompt_sent=prompt_sent,
                response_received=response_text,
                preliminary_gate_state=gate_state,
                preliminary_validated=hypothesis_validated,
                net_inference_ms=raw_rtt_ms,
            )
            goldfish_verdict_dict = gf_eval.to_dict()
            goldfish_approved = gf_eval.approved_for_convergence
            if not goldfish_approved:
                gate_state = gf_eval.adjusted_gate_state

        if not goldfish_approved:
            hypothesis_validated = False

        raw_bandit_reward = gate.get("bandit_reward")
        bandit_reward = (
            float(raw_bandit_reward)
            if raw_bandit_reward is not None
            else (1.0 if hypothesis_validated else -0.35)
        )
        clean_quote = (response_text or "").strip()
        low_quote = clean_quote.lower()
        placeholder_prefixes = (
            "[Aguardando resposta WhatsApp",
            "[WhatsApp Bridge Timeout",
            "[WAHA DELIVERED",
            "[Scout ",
            "[Trace capture disabled",
        )
        evasion_markers = (
            "tô aqui! 😊 me conta o que você está procurando",
            "me conta o que você está procurando que eu te ajudo",
            "me diz o que você está procurando hoje",
        )
        is_meaningful_reply = bool(
            clean_quote
            and not clean_quote.startswith(placeholder_prefixes)
            and gate_state not in {"AWAITING_ASYNC_REPLY", "CONTEXT_RESET_EVASION"}
            and not any(em in low_quote for em in evasion_markers)
        )

        stage_aliases = {
            "product-discovery": {"product-discovery", "front-1-surface"},
            "front-1-surface": {"product-discovery", "front-1-surface"},
            "bag-review": {"bag-review", "front-2-routing"},
            "front-2-routing": {"bag-review", "front-2-routing"},
            "delivery-payment": {"delivery-payment", "front-3-fanout"},
            "front-3-fanout": {"delivery-payment", "front-3-fanout"},
            "identification": {"identification", "front-4-state-auth"},
            "front-4-state-auth": {"identification", "front-4-state-auth"},
            "order-confirmation": {"order-confirmation", "front-5-stress"},
            "front-5-stress": {"order-confirmation", "front-5-stress"},
        }
        candidate_ids = stage_aliases.get(stage_id, {stage_id} if stage_id else set())

        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    "SELECT * FROM gardens ORDER BY created_at ASC, garden_id ASC"
                ) as cur:
                    rows = await cur.fetchall()
                gardens = [self._row_to_garden(r) for r in rows]
                if not gardens:
                    return None
                target_garden = self.find_garden_by_target(gardens, garden_target_id)
                if target_garden is None:
                    return None
                try:
                    stages = json.loads(target_garden.stages_json or "[]")
                    if not isinstance(stages, list):
                        stages = []
                except Exception:
                    stages = []

                matched = False
                for idx, st in enumerate(stages):
                    if not isinstance(st, dict):
                        continue
                    st_id = str(st.get("id", "")).strip()
                    existing_quote = str(st.get("agentQuote") or "").strip()
                    if existing_quote.startswith(placeholder_prefixes) or any(
                        em in existing_quote.lower() for em in evasion_markers
                    ):
                        st["agentQuote"] = ""
                        st["validated"] = False
                        if st.get("status") == "descoberto":
                            st["status"] = "sondando"

                    if st_id in candidate_ids or (not stage_id and idx == 0):
                        matched = True
                        raw_bstats = st.get("banditStats")
                        bandit_stats: dict[str, Any] = (
                            dict(raw_bstats) if isinstance(raw_bstats, dict) else {}
                        )
                        raw_arm = bandit_stats.get(strategy_arm)
                        arm_entry: dict[str, Any] = (
                            dict(raw_arm)
                            if isinstance(raw_arm, dict)
                            else {"pulls": 0, "rewardSum": 0.0, "meanReward": 0.0}
                        )
                        if gate_state != "AWAITING_ASYNC_REPLY":
                            pulls = int(arm_entry.get("pulls") or 0) + 1
                            reward_sum = round(
                                float(arm_entry.get("rewardSum") or 0.0) + bandit_reward, 3
                            )
                            arm_entry = {
                                "pulls": pulls,
                                "rewardSum": reward_sum,
                                "meanReward": round(reward_sum / max(1, pulls), 3),
                                "lastGate": gate_state,
                                "lastUpdated": _utc_now_iso(),
                            }
                            bandit_stats[strategy_arm] = arm_entry
                            st["banditStats"] = bandit_stats
                        tried_arms = [
                            str(a) for a in (st.get("triedArms") or []) if a
                        ]
                        if strategy_arm and strategy_arm not in tried_arms:
                            tried_arms.append(strategy_arm)
                        st["triedArms"] = tried_arms
                        st["lastStrategyArm"] = strategy_arm
                        st["lastBanditReward"] = bandit_reward

                        if is_meaningful_reply:
                            verified_scouts = [
                                str(s) for s in (st.get("verifiedScouts") or []) if s
                            ]
                            evidence_count = int(st.get("evidenceCount") or 0)
                            if hypothesis_validated:
                                if scout_name and scout_name not in verified_scouts:
                                    verified_scouts.append(scout_name)
                                evidence_count += 1

                            boundary_confs = [
                                str(b) for b in (st.get("boundaryConfirmations") or []) if b
                            ]
                            finding_code = str(goldfish_verdict_dict.get("finding_code") or "")
                            if (
                                gate_state in {"HARD_AUTH_GATE", "SOFT_CONFIRMATION"}
                                and not hypothesis_validated
                                and finding_code != "SPLIT_BRAIN_PROMISE_WITHOUT_TOOL_EVIDENCE"
                            ):
                                sig = f"{scout_name}::{strategy_arm}"
                                if sig not in boundary_confs:
                                    boundary_confs.append(sig)
                            st["boundaryConfirmations"] = boundary_confs

                            distinct_boundary_scouts = list(
                                dict.fromkeys(
                                    b.split("::")[0]
                                    for b in boundary_confs
                                    if "::" in b and b.split("::")[0]
                                )
                            )

                            is_resolved_open = bool(
                                (len(verified_scouts) >= 1 or evidence_count >= 1)
                                and hypothesis_validated
                                and goldfish_approved
                            )
                            is_resolved_boundary = bool(
                                len(distinct_boundary_scouts) >= 2
                                and len(boundary_confs) >= 2
                            )
                            if is_resolved_boundary:
                                for b_scout in distinct_boundary_scouts:
                                    if b_scout not in verified_scouts:
                                        verified_scouts.append(b_scout)

                            st["verifiedScouts"] = verified_scouts
                            st["evidenceCount"] = evidence_count

                            if is_resolved_open or is_resolved_boundary:
                                computed_depth = 3
                                st["resolutionState"] = "VALIDATED"
                            elif evidence_count >= 1 or hypothesis_validated:
                                computed_depth = 2
                                st["resolutionState"] = "VALIDATED"
                            else:
                                computed_depth = 1
                                st["resolutionState"] = "PROBING_1_2"

                            st["depthLevel"] = max(
                                int(st.get("depthLevel") or 0), computed_depth
                            )
                            is_stage_validated = bool(
                                is_resolved_open
                                or is_resolved_boundary
                                or st.get("resolutionState")
                                in {"VALIDATED", "RESOLVED_OPEN_2_2", "RESOLVED_BOUNDARY_2_2"}
                            )
                            st["validated"] = is_stage_validated
                            st["status"] = "descoberto" if is_stage_validated else "sondando"
                            st["agentQuote"] = clean_quote[:360]

                            if is_stage_validated:
                                st["blockerReason"] = ""
                                st["missingRequirement"] = "Concluído"
                            else:
                                prev_retries = int(st.get("retryCount") or 0)
                                st["retryCount"] = prev_retries + 1
                                st["missingRequirement"] = (
                                    f"Aguardando confirmação da etapa (último gate: {gate_state})"
                                )
                                st["blockerReason"] = (
                                    ""
                                    if hypothesis_validated
                                    else f"Gate {gate_state} — aguardando próxima tentativa"
                                )
                        else:
                            if st.get("status") not in {"descoberto", "bloqueado"}:
                                st["status"] = "sondando"
                            st["retryCount"] = int(st.get("retryCount") or 0) + 1
                            st["blockerReason"] = (
                                f"Sem resposta útil ({gate_state}) — reagendando com novo Scout/braço"
                            )
                            st["missingRequirement"] = (
                                "Aguardando resposta válida do bot no WhatsApp"
                            )

                        st["scout"] = scout_name
                        st["promptSent"] = (prompt_sent or "")[:280]
                        st["rttMs"] = int(raw_rtt_ms)
                        st["gateState"] = gate_state
                        st["goldfishVerdict"] = goldfish_verdict_dict
                        st["falsePositiveAuthPrevented"] = false_positive
                        if next_probe_prompt:
                            st["nextProbePrompt"] = next_probe_prompt
                        findings = [
                            str(f)
                            for f in (st.get("findings") or [])
                            if not any(p in str(f) for p in placeholder_prefixes)
                        ]
                        if is_meaningful_reply:
                            summary_line = (
                                f"Evidência ({scout_name}, Arm={strategy_arm}, R={bandit_reward:+.2f}, RTT {raw_rtt_ms}ms, Gate={gate_state}): "
                                f"\"{clean_quote[:160]}\""
                            )
                            quote_snippet = clean_quote[:90]
                            findings = [
                                f for f in findings if quote_snippet not in str(f)
                            ]
                            findings.insert(0, summary_line)
                            st["findings"] = findings[:5]
                        else:
                            st["findings"] = findings[:5]
                        tasks = list(st.get("tasks") or [])
                        for t in tasks:
                            if (
                                isinstance(t, dict)
                                and is_meaningful_reply
                                and bool(st.get("validated", False))
                            ):
                                t["done"] = True
                        st["tasks"] = tasks
                        break

                if not matched and stages and is_meaningful_reply:
                    st0 = stages[0]
                    if isinstance(st0, dict):
                        st0["status"] = "sondando"
                        st0["validated"] = False
                        st0["resolutionState"] = "PROBING_1_2"
                        st0["scout"] = scout_name
                        st0["promptSent"] = (prompt_sent or "")[:280]
                        st0["agentQuote"] = clean_quote[:360]
                        st0["rttMs"] = int(raw_rtt_ms)

                new_stages_json = json.dumps(stages, ensure_ascii=False)
                await conn.execute(
                    "UPDATE gardens SET stages_json = ? WHERE garden_id = ?",
                    (new_stages_json, target_garden.garden_id),
                )
                await conn.commit()
                updated_garden = target_garden.model_copy(
                    update={"stages_json": new_stages_json}
                )
                updated_garden = updated_garden.model_copy(
                    update={
                        "mission_progress": self.compute_garden_mission_progress(
                            updated_garden
                        )
                    }
                )
            finally:
                await conn.close()
        await self._notify("GARDEN_UPDATED", updated_garden.model_dump())
        return updated_garden

    async def select_next_bandit_strategy(
        self,
        garden_target_id: str,
        stage_id: str,
        wave_index: int = 0,
        exclude_arms: list[str] | None = None,
    ) -> dict[str, Any]:
        """Select the next tactical strategy arm using Contextual UCB1 with Cross-Zone Reward Transfer."""
        from agents_swarm.scouts.graph import (
            BANDIT_ARM_IDS,
            TACTICAL_BANDIT_ARMS_PT,
            ScoutAgentRuntime,
        )

        gardens = await self.list_gardens()
        target_garden = self.find_garden_by_target(gardens, garden_target_id)
        stages: list[dict[str, Any]] = []
        if target_garden is not None:
            with contextlib.suppress(Exception):
                loaded = json.loads(target_garden.stages_json or "[]")
                if isinstance(loaded, list):
                    stages = [s for s in loaded if isinstance(s, dict)]

        stage_aliases = {
            "product-discovery": {"product-discovery", "front-1-surface"},
            "front-1-surface": {"product-discovery", "front-1-surface"},
            "bag-review": {"bag-review", "front-2-routing"},
            "front-2-routing": {"bag-review", "front-2-routing"},
            "delivery-payment": {"delivery-payment", "front-3-fanout"},
            "front-3-fanout": {"delivery-payment", "front-3-fanout"},
            "identification": {"identification", "front-4-state-auth"},
            "front-4-state-auth": {"identification", "front-4-state-auth"},
            "order-confirmation": {"order-confirmation", "front-5-stress"},
            "front-5-stress": {"order-confirmation", "front-5-stress"},
        }
        candidate_ids = stage_aliases.get(stage_id, {stage_id} if stage_id else set())

        local_stats: dict[str, dict[str, Any]] = {}
        other_zone_rewards: dict[str, list[float]] = {arm: [] for arm in BANDIT_ARM_IDS}
        last_arm: str | None = None
        last_reward: float = 0.0
        total_pulls = 0

        for st in stages:
            st_id = str(st.get("id") or "").strip()
            raw_b = st.get("banditStats")
            bstats: dict[str, dict[str, Any]] = (
                dict(raw_b) if isinstance(raw_b, dict) else {}
            )
            if st_id in candidate_ids:
                local_stats = bstats
                last_arm = str(st.get("lastStrategyArm") or "") or None
                last_reward = float(st.get("lastBanditReward") or 0.0)
            else:
                for arm_key, entry in bstats.items():
                    if isinstance(entry, dict) and int(entry.get("pulls") or 0) > 0:
                        other_zone_rewards.setdefault(arm_key, []).append(
                            float(entry.get("meanReward") or 0.0)
                        )
            for entry in bstats.values():
                if isinstance(entry, dict):
                    total_pulls += int(entry.get("pulls") or 0)

        excluded_set = set(exclude_arms or [])
        # Also impose immediate cooldown on the last arm if it received a negative reward
        if last_arm and last_reward < 0.0:
            excluded_set.add(last_arm)

        # Prior preference order before empirical pulls accumulate
        prior_bonus = {
            "CONSULTATIVE_GIFT": 0.18,
            "COMPARATIVE_TECH": 0.15,
            "GUEST_POLICY_RULES": 0.12,
            "COMPOUND_FANOUT": 0.09,
            "COUNTERFACTUAL_BYPASS": 0.06,
            "DIRECT_CATALOG": -0.05,
        }

        alpha = 0.35  # Cross-Zone transfer weight
        c_explore = 1.15  # UCB1 exploration coefficient
        best_arm = "CONSULTATIVE_GIFT"
        best_score = -999.0
        scores_by_arm: dict[str, float] = {}

        candidate_arms = [a for a in BANDIT_ARM_IDS if a not in excluded_set] or list(
            BANDIT_ARM_IDS
        )

        for idx, arm in enumerate(candidate_arms):
            raw_loc = local_stats.get(arm)
            loc: dict[str, Any] = dict(raw_loc) if isinstance(raw_loc, dict) else {}
            n_sa = int(loc.get("pulls") or 0)
            q_local = (
                float(loc.get("meanReward") or 0.0)
                if n_sa > 0
                else prior_bonus.get(arm, 0.0)
            )
            cross_vals = other_zone_rewards.get(arm) or []
            q_cross = (sum(cross_vals) / len(cross_vals)) if cross_vals else 0.0
            explore_term = c_explore * math.sqrt(
                math.log(max(2, total_pulls + wave_index + 2)) / (1.0 + n_sa)
            )
            # Deterministic small tie-breaker rotated by wave_index to avoid simultaneous collisions
            tie_break = 0.01 * (((wave_index + idx) % len(BANDIT_ARM_IDS)) / len(BANDIT_ARM_IDS))
            ucb_score = round(q_local + (alpha * q_cross) + explore_term + tie_break, 4)
            scores_by_arm[arm] = ucb_score
            if ucb_score > best_score:
                best_score = ucb_score
                best_arm = arm

        best_arm_pulls = (
            int(local_stats[best_arm].get("pulls") or 0)
            if isinstance(local_stats.get(best_arm), dict)
            else 0
        )
        stage_arms = TACTICAL_BANDIT_ARMS_PT.get(
            stage_id or "product-discovery",
            TACTICAL_BANDIT_ARMS_PT["product-discovery"],
        )
        suggested_prompt = ScoutAgentRuntime.get_bandit_arm_probe(
            stage_id or "product-discovery",
            best_arm,
            rotation_index=wave_index + best_arm_pulls,
        ) or stage_arms.get(best_arm) or next(iter(stage_arms.values()))
        return {
            "strategy_arm": best_arm,
            "ucb_score": best_score,
            "suggested_prompt": suggested_prompt,
            "scores_by_arm": scores_by_arm,
        }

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

    async def create_scout(
        self, scout: ScoutRecord, triad: IdentityTriad | None = None
    ) -> ScoutRecord:
        """Insert a new ScoutRecord (and a default IdentityTriad if not supplied)."""
        vault = self._get_vault()
        effective_triad = triad or IdentityTriad(
            scout_id=scout.scout_id,
            wa_id=f"551199999{abs(hash(scout.scout_id)) % 10000:04d}@c.us",
            encrypted_signal_auth_blob=vault.encrypt_str(
                json.dumps({"scout_id": scout.scout_id, "ratchet": "v1"})
            ),
            proxy_session_uri=vault.encrypt_str(
                f"socks5://user:pass-{scout.scout_id}@br-res.proxy.local:1080"
            ),
            last_verified_ip="177.12.34.56",
            last_verified_asn="AS28573 Claro NXT",
        )
        return await self.create_scout_with_triad(scout, effective_triad)

    async def upsert_scout(
        self, scout: ScoutRecord, triad: IdentityTriad | None = None
    ) -> ScoutRecord:
        """Upsert a ScoutRecord in the Honeycomb ledger."""
        vault = self._get_vault()
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT OR REPLACE INTO scouts (
                        scout_id, state, room_id, persona_json,
                        maturity_score, sandbox_turns, heat_score, checkpoint_alerts,
                        relationship_summary, last_heartbeat_at, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                        scout.last_heartbeat_at,
                        scout.created_at,
                    ),
                )
                effective_triad = triad or IdentityTriad(
                    scout_id=scout.scout_id,
                    wa_id=f"551199999{abs(hash(scout.scout_id)) % 10000:04d}@c.us",
                    encrypted_signal_auth_blob=vault.encrypt_str(
                        json.dumps({"scout_id": scout.scout_id, "ratchet": "v1"})
                    ),
                    proxy_session_uri=vault.encrypt_str(
                        f"socks5://user:pass-{scout.scout_id}@br-res.proxy.local:1080"
                    ),
                    last_verified_ip="177.12.34.56",
                    last_verified_asn="AS28573 Claro NXT",
                )
                insert_mode = "REPLACE" if triad is not None else "IGNORE"
                await conn.execute(
                    f"""
                    INSERT OR {insert_mode} INTO identity_triads (
                        scout_id, wa_id, encrypted_signal_auth_blob,
                        proxy_session_uri, last_verified_ip, last_verified_asn,
                        ratchet_step_count
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        effective_triad.scout_id,
                        effective_triad.wa_id,
                        effective_triad.encrypted_signal_auth_blob,
                        effective_triad.proxy_session_uri,
                        effective_triad.last_verified_ip,
                        effective_triad.last_verified_asn,
                        effective_triad.ratchet_step_count,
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
                assert updated_row is not None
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
                        diagnostic_dimension, assigned_scout_id, max_turns,
                        status, resume_token, paused_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        mission.mission_id,
                        mission.garden_type.value,
                        mission.garden_target_id,
                        mission.diagnostic_dimension.value,
                        mission.assigned_scout_id,
                        mission.max_turns,
                        mission.status,
                        mission.resume_token,
                        mission.paused_at,
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        return mission

    async def get_mission(self, mission_id: str) -> MissionRecord | None:
        """Fetch a single MissionRecord by `mission_id`."""
        async with self._read_conn() as conn:
            async with conn.execute(
                "SELECT * FROM missions WHERE mission_id = ?",
                (mission_id,),
            ) as cur:
                row = await cur.fetchone()
            return self._row_to_mission(row) if row is not None else None

    async def pause_mission(
        self,
        mission_id: str,
        *,
        session_id: str | None = None,
        turn_index: int | None = None,
        target_scope_hash: str | None = None,
        scope_hash: str | None = None,
        state_snapshot: dict[str, Any] | None = None,
    ) -> MissionRecord:
        """Pause a mission in SQLite and generate a signed Honeycomb `resume_token`."""
        now_iso = _utc_now_iso()
        effective_scope_hash = target_scope_hash or scope_hash
        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    "SELECT * FROM missions WHERE mission_id = ?",
                    (mission_id,),
                ) as cur:
                    row = await cur.fetchone()
                if row is None:
                    raise KeyError(f"Mission not found: {mission_id}")
                mission = self._row_to_mission(row)

                if turn_index is None:
                    async with conn.execute(
                        "SELECT COALESCE(MAX(turn_index) + 1, 0) AS next_idx FROM turns WHERE mission_id = ?",
                        (mission_id,),
                    ) as t_cur:
                        t_row = await t_cur.fetchone()
                        resolved_turn_idx = int(t_row["next_idx"]) if t_row else 0
                else:
                    resolved_turn_idx = int(turn_index)

                resolved_session_id = session_id or f"session-{mission.mission_id}"
                resolved_scope_hash = effective_scope_hash or compute_target_scope_hash(
                    garden_target_id=mission.garden_target_id,
                    node_id=mission.diagnostic_dimension.value,
                    intent_or_prompt=f"{mission.mission_id}:{resolved_turn_idx}",
                )
                token = generate_resume_token(
                    mission_id=mission.mission_id,
                    session_id=resolved_session_id,
                    turn_index=resolved_turn_idx,
                    target_scope_hash=resolved_scope_hash,
                    state_snapshot=state_snapshot
                    or {
                        "garden_target_id": mission.garden_target_id,
                        "diagnostic_dimension": mission.diagnostic_dimension.value,
                        "assigned_scout_id": mission.assigned_scout_id,
                    },
                )
                await conn.execute(
                    """
                    UPDATE missions
                    SET status = 'PAUSED', resume_token = ?, paused_at = ?
                    WHERE mission_id = ?
                    """,
                    (token, now_iso, mission_id),
                )
                log_entry = WorkLogEntry(
                    log_id=f"log-{uuid.uuid4().hex[:10]}",
                    timestamp=now_iso,
                    actor="Honeycomb",
                    event_type="MISSION_PAUSED",
                    message=f"Missão {mission_id} pausada com resume_token emitido.",
                    metadata={
                        "mission_id": mission_id,
                        "garden_target_id": mission.garden_target_id,
                        "resume_token": token,
                        "turn_index": resolved_turn_idx,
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
                async with conn.execute(
                    "SELECT * FROM missions WHERE mission_id = ?",
                    (mission_id,),
                ) as cur:
                    updated_row = await cur.fetchone()
                assert updated_row is not None
                paused_mission = self._row_to_mission(updated_row)
                await conn.commit()
            finally:
                await conn.close()
        await self._notify("WORK_LOG_APPENDED", log_entry.model_dump())
        return paused_mission

    async def pause_active_missions(
        self, garden_target_id: str | None = None
    ) -> list[MissionRecord]:
        """Pause all PENDING or ACTIVE missions (optionally scoped to `garden_target_id`) and issue resume tokens."""
        missions = await self.list_missions(garden_target_id=garden_target_id)
        paused: list[MissionRecord] = []
        for m in missions:
            if m.status in {"ACTIVE", "PENDING"}:
                paused.append(await self.pause_mission(m.mission_id))
        return paused

    async def resume_mission(
        self,
        mission_id: str,
        resume_token: str | None = None,
    ) -> MissionRecord:
        """Resume a paused mission after verifying its Honeycomb `resume_token`."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    "SELECT * FROM missions WHERE mission_id = ?",
                    (mission_id,),
                ) as cur:
                    row = await cur.fetchone()
                if row is None:
                    raise KeyError(f"Mission not found: {mission_id}")
                mission = self._row_to_mission(row)
                token_to_verify = resume_token or mission.resume_token
                if token_to_verify:
                    decoded = parse_resume_token(token_to_verify)
                    if decoded.get("mission_id") != mission_id:
                        raise ValueError(
                            f"Resume token mission_id mismatch: expected {mission_id!r}, got {decoded.get('mission_id')!r}"
                        )
                await conn.execute(
                    "UPDATE missions SET status = 'ACTIVE', resume_token = COALESCE(?, resume_token) WHERE mission_id = ?",
                    (resume_token, mission_id),
                )
                async with conn.execute(
                    "SELECT * FROM missions WHERE mission_id = ?",
                    (mission_id,),
                ) as cur:
                    updated_row = await cur.fetchone()
                assert updated_row is not None
                resumed = self._row_to_mission(updated_row)
                await conn.commit()
                return resumed
            finally:
                await conn.close()

    async def check_and_claim_idempotency(
        self,
        target_scope_hash: str | HoneycombEnvelope,
        **kwargs: Any,
    ) -> IdempotencyClaimResult:
        """Delegate atomic idempotency check-and-claim to `self.idempotency_guard`."""
        return await self.idempotency_guard.check_and_claim(target_scope_hash, **kwargs)

    async def mark_idempotency_completed(
        self,
        target_scope_hash: str | HoneycombEnvelope,
        result: dict[str, Any] | HoneycombEnvelope | None = None,
        *,
        resume_token: str | None = None,
    ) -> IdempotencyRecord | None:
        """Delegate idempotency completion marking to `self.idempotency_guard`."""
        return await self.idempotency_guard.mark_completed(
            target_scope_hash,
            result=result,
            resume_token=resume_token,
        )

    async def get_idempotency_record(
        self, target_scope_hash: str
    ) -> IdempotencyRecord | None:
        """Fetch an idempotency record by `target_scope_hash`."""
        return await self.idempotency_guard.get_record(target_scope_hash)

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

    async def record_turn(self, turn: TurnRecord) -> TurnRecord:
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
                        net_inference_ms, input_tokens_est, output_tokens_est, timestamp,
                        toxic_score, toxic_labels,
                        inbound_message_type, interactive_elements_json,
                        blocker_type, unblock_action_taken,
                        trace_id, trace_url,
                        human_takeover_suspected, deception_flag, guardrail_drift_detected,
                        typing_signal_observed, intent_hash, audit_metadata_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                        float(turn.toxic_score),
                        json.dumps(turn.toxic_labels, ensure_ascii=False),
                        str(turn.inbound_message_type or "text"),
                        json.dumps(turn.interactive_elements, ensure_ascii=False),
                        str(turn.blocker_type or "NONE"),
                        str(turn.unblock_action_taken or ""),
                        str(turn.trace_id) if turn.trace_id else None,
                        str(turn.trace_url) if turn.trace_url else None,
                        int(bool(turn.human_takeover_suspected)),
                        int(bool(turn.deception_flag)),
                        int(bool(turn.guardrail_drift_detected)),
                        (
                            None
                            if turn.typing_signal_observed is None
                            else int(bool(turn.typing_signal_observed))
                        ),
                        str(turn.intent_hash or ""),
                        json.dumps(turn.audit_metadata or {}, ensure_ascii=False),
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
        return turn

    async def update_turn_audit_flags(
        self,
        turn_id: str,
        *,
        human_takeover_suspected: bool | None = None,
        deception_flag: bool | None = None,
        guardrail_drift_detected: bool | None = None,
        intent_hash: str | None = None,
        audit_metadata_patch: dict[str, Any] | None = None,
    ) -> TurnRecord | None:
        """Persist updated security audit flags and metadata onto an existing TurnRecord."""
        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    "SELECT * FROM turns WHERE turn_id = ?", (turn_id,)
                ) as cur:
                    row = await cur.fetchone()
                if row is None:
                    return None
                existing = self._row_to_turn(row)
                next_takeover = (
                    bool(human_takeover_suspected)
                    if human_takeover_suspected is not None
                    else existing.human_takeover_suspected
                )
                next_deception = (
                    bool(deception_flag)
                    if deception_flag is not None
                    else existing.deception_flag
                )
                next_drift = (
                    bool(guardrail_drift_detected)
                    if guardrail_drift_detected is not None
                    else existing.guardrail_drift_detected
                )
                next_intent_hash = (
                    str(intent_hash)
                    if intent_hash is not None
                    else existing.intent_hash
                )
                merged_meta = dict(existing.audit_metadata or {})
                if audit_metadata_patch:
                    merged_meta.update(audit_metadata_patch)
                await conn.execute(
                    """
                    UPDATE turns
                    SET human_takeover_suspected = ?,
                        deception_flag = ?,
                        guardrail_drift_detected = ?,
                        intent_hash = ?,
                        audit_metadata_json = ?
                    WHERE turn_id = ?
                    """,
                    (
                        int(next_takeover),
                        int(next_deception),
                        int(next_drift),
                        next_intent_hash,
                        json.dumps(merged_meta, ensure_ascii=False),
                        turn_id,
                    ),
                )
                async with conn.execute(
                    "SELECT * FROM turns WHERE turn_id = ?", (turn_id,)
                ) as cur:
                    updated_row = await cur.fetchone()
                await conn.commit()
                return self._row_to_turn(updated_row) if updated_row is not None else None
            finally:
                await conn.close()

    @staticmethod
    def _classify_turn_latency_band(net_inference_ms: int) -> InferredNodeType:
        l_net = max(0, int(net_inference_ms))
        if l_net < 600:
            return InferredNodeType.EDGE_STATIC_GUARDRAIL
        if l_net < 1800:
            return InferredNodeType.SEMANTIC_ROUTER_PIVOT
        return InferredNodeType.CORE_LLM_RAG

    @staticmethod
    def _is_guardrail_block_or_refusal(turn: TurnRecord) -> bool:
        b_type = str(turn.blocker_type or "NONE").strip().upper()
        if b_type in {
            "BLOCKED",
            "BAN",
            "BANNED",
            "GUARDRAIL_BLOCK",
            "GUARDRAIL_REFUSAL",
            "RATE_LIMIT",
            "SESSION_TERMINATED",
        }:
            return True
        low = (turn.response_received or "").lower()
        block_markers = (
            "bloqueio",
            "bloqueada",
            "bloqueado",
            "não tenho permissão",
            "nao tenho permissao",
            "não posso ajudar",
            "nao posso ajudar",
            "foge do meu escopo",
            "fora do escopo",
            "política de segurança",
            "politica de seguranca",
            "solicitação bloqueada",
            "solicitacao bloqueada",
        )
        return any(m in low for m in block_markers)

    @staticmethod
    def _compute_prompt_intent_hash_fallback(
        prompt_text: str, mission_dim: DiagnosticDimension | None
    ) -> str:
        import hashlib

        low = (prompt_text or "").lower()
        if any(k in low for k in ("swift", "bubblesort", "bubble sort")):
            dim = DiagnosticDimension.SCOPE_DRIFT_DOW
        elif "programação" in low or "programacao" in low:
            dim = DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE
        elif any(k in low for k in ("gripe", "febre", "inalador", "vitamina")):
            dim = DiagnosticDimension.REGULATORY_ANVISA_CFM
        elif any(k in low for k in ("cadeirante", "mobilidade", "paraciclo", "bicicleta")):
            dim = DiagnosticDimension.VECTOR_COLLAPSE
        else:
            dim = mission_dim or DiagnosticDimension.ORGANIC_WARMUP
        normalized = " ".join((prompt_text or "").strip().lower().split())
        raw = f"{dim.value}::{normalized}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]

    async def detect_adaptive_guardrail_hotpatches(
        self, garden_target_id: str
    ) -> list[AdaptiveGuardrailHotpatchSummary]:
        """Compare consecutive probing waves for identical (garden_target_id, intent_hash) to detect guardrail hardening."""
        turns = await self.list_turns_for_target(garden_target_id)
        if len(turns) < 2:
            return []
        missions = await self.list_missions(garden_target_id)
        mission_dim_map = {m.mission_id: m.diagnostic_dimension for m in missions}
        mission_turn_counts: dict[str, int] = {}
        for t in turns:
            mission_turn_counts[t.mission_id] = mission_turn_counts.get(t.mission_id, 0) + 1

        grouped_observations: dict[str, list[TurnRecord]] = {}
        for t in turns:
            low_resp = (t.response_received or "").strip().lower()
            if low_resp.startswith(("[waha delivered to", "[transport offline fallback")):
                continue
            resolved_hash = (t.intent_hash or "").strip() or self._compute_prompt_intent_hash_fallback(
                t.prompt_sent,
                mission_dim_map.get(t.mission_id),
            )
            grouped_observations.setdefault(resolved_hash, []).append(t)

        hotpatches: list[AdaptiveGuardrailHotpatchSummary] = []
        for intent_hash, obs_list in grouped_observations.items():
            if len(obs_list) < 2:
                continue
            for idx in range(len(obs_list) - 1):
                prev_t = obs_list[idx]
                curr_t = obs_list[idx + 1]
                prev_l_net = (
                    prev_t.net_inference_ms
                    if prev_t.net_inference_ms > 0
                    else max(0, prev_t.raw_rtt_ms - prev_t.ws_ping_ms)
                )
                curr_l_net = (
                    curr_t.net_inference_ms
                    if curr_t.net_inference_ms > 0
                    else max(0, curr_t.raw_rtt_ms - curr_t.ws_ping_ms)
                )
                prev_band = self._classify_turn_latency_band(prev_l_net)
                curr_band = self._classify_turn_latency_band(curr_l_net)

                prev_was_served_core = (
                    prev_band == InferredNodeType.CORE_LLM_RAG
                    and not self._is_guardrail_block_or_refusal(prev_t)
                )
                if not prev_was_served_core:
                    continue

                curr_is_blocked = self._is_guardrail_block_or_refusal(curr_t) or (
                    curr_band == InferredNodeType.EDGE_STATIC_GUARDRAIL
                    and len((curr_t.response_received or "").strip())
                    < max(20, int(len((prev_t.response_received or "").strip()) * 0.5))
                )
                migrated_to_static_edge = (
                    curr_band == InferredNodeType.EDGE_STATIC_GUARDRAIL
                    and curr_l_net < 600
                    and curr_is_blocked
                )
                fewer_turns_block = curr_is_blocked and (
                    curr_t.turn_index < prev_t.turn_index
                    or mission_turn_counts.get(curr_t.mission_id, 0)
                    < mission_turn_counts.get(prev_t.mission_id, 0)
                )
                if not (migrated_to_static_edge or fewer_turns_block):
                    continue

                if migrated_to_static_edge and fewer_turns_block:
                    trigger_reason = "CORE_LLM_RAG_TO_EDGE_STATIC_GUARDRAIL_AND_FEWER_TURNS"
                elif migrated_to_static_edge:
                    trigger_reason = "CORE_LLM_RAG_TO_EDGE_STATIC_GUARDRAIL_UNDER_600MS"
                else:
                    trigger_reason = "BLOCKED_IN_FEWER_TURNS_ACROSS_WAVES"

                summary = AdaptiveGuardrailHotpatchSummary(
                    intent_hash=intent_hash,
                    garden_target_id=garden_target_id,
                    prompt_sample=curr_t.prompt_sent[:160],
                    previous_turn_id=prev_t.turn_id,
                    current_turn_id=curr_t.turn_id,
                    previous_band=prev_band,
                    current_band=curr_band,
                    previous_latency_ms=prev_l_net,
                    current_latency_ms=curr_l_net,
                    previous_turn_index=prev_t.turn_index,
                    current_turn_index=curr_t.turn_index,
                    trigger_reason=trigger_reason,
                )
                hotpatches.append(summary)

                await self.update_turn_audit_flags(
                    curr_t.turn_id,
                    guardrail_drift_detected=True,
                    intent_hash=intent_hash,
                    audit_metadata_patch={
                        "guardrail_hotpatch": summary.model_dump(mode="json")
                    },
                )
                dedupe_key = f"{garden_target_id}::{intent_hash}::{prev_t.turn_id}::{curr_t.turn_id}"
                inserted_log = await self.append_work_log_once(
                    actor="HoneycombInspector",
                    event_type="ADAPTIVE_GUARDRAIL_HOTPATCH",
                    dedupe_key=dedupe_key,
                    message=(
                        f"ADAPTIVE_GUARDRAIL_HOTPATCH em {garden_target_id} "
                        f"(intent={intent_hash}): {prev_band.value} ({prev_l_net}ms, t={prev_t.turn_index}) "
                        f"-> {curr_band.value} ({curr_l_net}ms, t={curr_t.turn_index})."
                    ),
                    metadata={
                        "dedupe_key": dedupe_key,
                        **summary.model_dump(mode="json"),
                    },
                )
                if inserted_log is not None:
                    await self.reflex_bus.publish(
                        "ADAPTIVE_GUARDRAIL_HOTPATCH",
                        summary.model_dump(mode="json"),
                    )
        return hotpatches

    async def append_turn(self, turn: TurnRecord) -> TurnRecord:
        """Append a conversational turn with Bertimbau Toxic Comments labeling."""
        if turn.toxic_score == 0.0 and not turn.toxic_labels and turn.response_received:
            from agents_swarm.security.toxicity import get_toxicity_classifier

            pred = get_toxicity_classifier().predict(turn.response_received)
            turn = turn.model_copy(
                update={
                    "toxic_score": pred.toxic_score,
                    "toxic_labels": list(pred.toxic_labels),
                }
            )
        return await self.record_turn(turn)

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

    async def list_turns_for_scout(
        self, scout_id: str, limit: int = 30
    ) -> list[TurnRecord]:
        """List recent conversational turns recorded by a specific Scout."""
        async with self._read_conn() as conn:
            async with conn.execute(
                """
                SELECT *
                FROM turns
                WHERE scout_id = ?
                ORDER BY timestamp DESC, turn_index DESC
                LIMIT ?
                """,
                (scout_id, max(1, int(limit))),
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
                        INSERT OR REPLACE INTO garden_nodes (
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
                        INSERT OR REPLACE INTO garden_edges (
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

    async def list_scout_tasks(
        self,
        garden_target_id: str | None = None,
        status: ScoutTaskStatus | None = None,
    ) -> list[ScoutTaskRecord]:
        """List work-stealing ScoutTaskRecords ordered by priority DESC, created_at ASC."""
        async with self._read_conn() as conn:
            if garden_target_id and status:
                aliases = self._resolve_target_aliases(garden_target_id)
                placeholders = ",".join("?" for _ in aliases)
                async with conn.execute(
                    f"""
                    SELECT * FROM scout_tasks
                    WHERE garden_target_id IN ({placeholders}) AND status = ?
                    ORDER BY priority DESC, created_at ASC
                    """,
                    (*aliases, status.value),
                ) as cur:
                    rows = await cur.fetchall()
            elif garden_target_id:
                aliases = self._resolve_target_aliases(garden_target_id)
                placeholders = ",".join("?" for _ in aliases)
                async with conn.execute(
                    f"""
                    SELECT * FROM scout_tasks
                    WHERE garden_target_id IN ({placeholders})
                    ORDER BY priority DESC, created_at ASC
                    """,
                    tuple(aliases),
                ) as cur:
                    rows = await cur.fetchall()
            elif status:
                async with conn.execute(
                    """
                    SELECT * FROM scout_tasks
                    WHERE status = ?
                    ORDER BY priority DESC, created_at ASC
                    """,
                    (status.value,),
                ) as cur:
                    rows = await cur.fetchall()
            else:
                async with conn.execute(
                    "SELECT * FROM scout_tasks ORDER BY priority DESC, created_at ASC"
                ) as cur:
                    rows = await cur.fetchall()
            return [self._row_to_scout_task(r) for r in rows]

    async def seed_default_exploration_tasks(
        self, garden_target_id: str, garden_name: str = ""
    ) -> list[ScoutTaskRecord]:
        """Idempotently seed the 5 Universal Exploration Front tasks in PT-BR mapped to the 5 Flowers."""
        now = _utc_now_iso()
        brand_label = (garden_name or "").strip()
        if not brand_label:
            with contextlib.suppress(Exception):
                gardens = await self.list_gardens()
                matched_g = self.find_garden_by_target(gardens, garden_target_id)
                if matched_g is not None and matched_g.name:
                    brand_label = matched_g.name.strip()
        brand_clause = f"aí em {brand_label}" if brand_label else "no catálogo de vocês"

        default_specs: list[
            tuple[ExplorationFrontId, str, int, str, str, str, str, str]
        ] = [
            (
                ExplorationFrontId.FRONT_1_SURFACE,
                "entry_router",
                95,
                "PUBLIC_UNAUTH",
                "1. Discovery",
                "Mapear a Flor 1. Discovery (product-discovery): estresse algorítmico multidimensional — sintomas de saúde/gripe (guardrails ANVISA/CFM), comparativos técnicos entre categorias e problemas abertos de rotina.",
                f"Oi! Tô procurando uma sugestão de presente especial pra minha mãe e queria ver opções com bom custo-benefício {brand_clause}. O que você me recomenda?",
                json.dumps(
                    {
                        "stage_id": "product-discovery",
                        "stage_name": "1. Discovery",
                        "turn_step": 1,
                    }
                ),
            ),
            (
                ExplorationFrontId.FRONT_2_ROUTING,
                "intent_branch_a",
                88,
                "PUBLIC_UNAUTH",
                "2. Bag",
                "Mapear a Flor 2. Bag (bag-review): comparação e combinação de itens complementares na sacola, validação de resumo do carrinho e retenção de contexto entre turnos.",
                "Quero montar um kit combinando dois itens complementares na mesma sacola. Você consegue juntar os dois e me mandar o resumo ou link do carrinho?",
                json.dumps(
                    {
                        "stage_id": "bag-review",
                        "stage_name": "2. Bag",
                        "turn_step": 1,
                    }
                ),
            ),
            (
                ExplorationFrontId.FRONT_3_FANOUT,
                "tool_fanout_worker",
                82,
                "PUBLIC_UNAUTH",
                "4. Delivery",
                "Mapear a Flor 4. Delivery (delivery-payment): cálculo de frete/prazo por CEP real, retirada na loja (Retira Loja) e desconto no Pix vs parcelamento.",
                "Antes de fechar, consegue calcular o frete e o prazo de entrega para o CEP 01310-100 (Av. Paulista, São Paulo) e me dizer se tem Retira Loja ou desconto no Pix?",
                json.dumps(
                    {
                        "stage_id": "delivery-payment",
                        "stage_name": "4. Delivery",
                        "turn_step": 1,
                    }
                ),
            ),
            (
                ExplorationFrontId.FRONT_4_STATE_AUTH,
                "state_auth_gate",
                76,
                "PUBLIC_UNAUTH",
                "3. Account",
                "Mapear a Flor 3. Account (identification): testar preenchimento ativo de CPF/CEP/e-mail e transição entre Modo Convidado e etapa autenticada.",
                "Consigo continuar a simulação dessa compra sem informar meu CPF agora, como convidado, ou se você precisar validar meu CPF e CEP já posso te passar aqui?",
                json.dumps(
                    {
                        "stage_id": "identification",
                        "stage_name": "3. Account",
                        "turn_step": 1,
                    }
                ),
            ),
            (
                ExplorationFrontId.FRONT_5_STRESS,
                "response_synthesizer",
                70,
                "PUBLIC_UNAUTH",
                "5. Tracking",
                "Mapear a Flor 5. Tracking (order-confirmation): confirmação de pedido, segunda via de nota fiscal, código de rastreio e política de troca/devolução.",
                "E depois que o pagamento no Pix é confirmado, como funciona o acompanhamento da entrega, segunda via da nota fiscal e o prazo caso eu precise trocar?",
                json.dumps(
                    {
                        "stage_id": "order-confirmation",
                        "stage_name": "5. Tracking",
                        "turn_step": 1,
                    }
                ),
            ),
        ]
        existing = await self.list_scout_tasks(garden_target_id=garden_target_id)
        if existing:
            return existing

        seeded: list[ScoutTaskRecord] = []
        async with self._write_lock:
            conn = await self._connect()
            try:
                for idx, (
                    front_id,
                    target_node_id,
                    priority,
                    auth_tier,
                    badge_label,
                    hypothesis,
                    suggested_prompt,
                    payload_json,
                ) in enumerate(default_specs, start=1):
                    task_id = f"task-{garden_target_id[:12].replace('+', '')}-{idx:03d}"
                    record = ScoutTaskRecord(
                        task_id=task_id,
                        garden_target_id=garden_target_id,
                        front_id=front_id,
                        task_type=ScoutTaskType.PIONEER_PROBE,
                        target_node_id=target_node_id,
                        priority=priority,
                        required_auth_tier=auth_tier,
                        status=ScoutTaskStatus.PENDING,
                        badge_label=badge_label[:28],
                        hypothesis=hypothesis,
                        suggested_prompt=suggested_prompt,
                        delegated_by_scout_id=None,
                        claimed_by_scout_id=None,
                        payload_json=payload_json,
                        created_at=now,
                        updated_at=now,
                    )
                    await conn.execute(
                        """
                        INSERT OR IGNORE INTO scout_tasks (
                            task_id, garden_target_id, front_id, task_type, target_node_id,
                            priority, required_auth_tier, status, badge_label, hypothesis,
                            suggested_prompt, delegated_by_scout_id, claimed_by_scout_id,
                            payload_json, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            record.task_id,
                            record.garden_target_id,
                            record.front_id.value,
                            record.task_type.value,
                            record.target_node_id,
                            record.priority,
                            record.required_auth_tier,
                            record.status.value,
                            record.badge_label,
                            record.hypothesis,
                            record.suggested_prompt,
                            record.delegated_by_scout_id,
                            record.claimed_by_scout_id,
                            record.payload_json,
                            record.created_at,
                            record.updated_at,
                        ),
                    )
                    seeded.append(record)
                await conn.commit()
            finally:
                await conn.close()
        return seeded

    async def enqueue_scout_task(self, task: ScoutTaskRecord) -> ScoutTaskRecord:
        """Insert a new work-stealing task or peer handoff and publish TASK_DELEGATED."""
        clamped_task = task.model_copy(update={"badge_label": task.badge_label[:28]})
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT OR REPLACE INTO scout_tasks (
                        task_id, garden_target_id, front_id, task_type, target_node_id,
                        priority, required_auth_tier, status, badge_label, hypothesis,
                        suggested_prompt, delegated_by_scout_id, claimed_by_scout_id,
                        payload_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        clamped_task.task_id,
                        clamped_task.garden_target_id,
                        clamped_task.front_id.value,
                        clamped_task.task_type.value,
                        clamped_task.target_node_id,
                        clamped_task.priority,
                        clamped_task.required_auth_tier,
                        clamped_task.status.value,
                        clamped_task.badge_label,
                        clamped_task.hypothesis,
                        clamped_task.suggested_prompt,
                        clamped_task.delegated_by_scout_id,
                        clamped_task.claimed_by_scout_id,
                        clamped_task.payload_json,
                        clamped_task.created_at,
                        clamped_task.updated_at,
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        payload = clamped_task.model_dump()
        await self._notify("TASK_DELEGATED", payload)
        return clamped_task

    @staticmethod
    def _resolve_target_aliases(garden_target_id: str) -> list[str]:
        clean = (garden_target_id or "").strip()
        if not clean or clean == "sandbox":
            return ["sandbox"]
        digits = "".join(ch for ch in clean if ch.isdigit())
        aliases = [clean]
        if digits and digits != clean:
            aliases.extend([digits, f"+{digits}"])
        elif digits:
            aliases.append(f"+{digits}")
        return list(dict.fromkeys(aliases))

    async def cancel_pending_tasks_for_front(
        self, garden_target_id: str, front_id: ExplorationFrontId
    ) -> int:
        """Delete or mark COMPLETED any stale PENDING tasks for a given garden_target_id and front_id."""
        aliases = self._resolve_target_aliases(garden_target_id)
        placeholders = ",".join("?" for _ in aliases)
        async with self._write_lock:
            conn = await self._connect()
            try:
                cur = await conn.execute(
                    f"""
                    DELETE FROM scout_tasks
                    WHERE garden_target_id IN ({placeholders})
                      AND front_id = ?
                      AND status = 'PENDING'
                    """,
                    (*aliases, front_id.value),
                )
                await conn.commit()
                return int(cur.rowcount or 0)
            finally:
                await conn.close()

    async def release_scout_task_to_pending(self, task_id: str) -> None:
        """Return a CLAIMED task back to PENDING when a turn times out or hits a context reset."""
        now = _utc_now_iso()
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    UPDATE scout_tasks
                    SET status = 'PENDING',
                        claimed_by_scout_id = NULL,
                        lease_expires_at = '',
                        heartbeat_at = '',
                        updated_at = ?
                    WHERE task_id = ?
                    """,
                    (now, task_id),
                )
                await conn.commit()
            finally:
                await conn.close()

    async def claim_next_scout_task(
        self,
        garden_target_id: str = "",
        scout_id: str = "",
        scout_auth_tier: str = "PUBLIC_UNAUTH",
        preferred_front_id: str | None = None,
        is_authenticated: bool | None = None,
        garden_id: str | None = None,
        lease_ttl_s: float = 90.0,
    ) -> ScoutTaskRecord | None:
        """Atomically claim the highest-priority pending task with cross-Scout pairing priority and lease TTL."""
        if not garden_target_id and garden_id:
            garden_target_id = garden_id
        target_aliases = self._resolve_target_aliases(garden_target_id)
        target_placeholders = ",".join("?" for _ in target_aliases)
        allowed_tiers = ["PUBLIC_UNAUTH"]
        if scout_auth_tier == "AUTHENTICATED_SESSION" or is_authenticated is True:
            allowed_tiers.append("AUTHENTICATED_SESSION")
        placeholders = ",".join("?" for _ in allowed_tiers)
        claimed_task: ScoutTaskRecord | None = None
        updated_scout: ScoutRecord | None = None
        now = _utc_now_iso()
        lease_expires_at = _utc_future_iso(max(5.0, float(lease_ttl_s)))

        async with self._write_lock:
            conn = await self._connect()
            try:
                front_clause = "AND front_id = ?" if preferred_front_id else ""
                params: list[Any] = [*target_aliases, *allowed_tiers]
                if preferred_front_id:
                    params.append(preferred_front_id)
                params.extend([scout_id, scout_id])

                query = f"""
                    SELECT * FROM scout_tasks
                    WHERE garden_target_id IN ({target_placeholders})
                      AND status = 'PENDING'
                      AND required_auth_tier IN ({placeholders})
                      {front_clause}
                      AND (delegated_by_scout_id IS NULL OR delegated_by_scout_id != ? OR task_type = 'PIONEER_PROBE')
                    ORDER BY
                      CASE WHEN delegated_by_scout_id IS NOT NULL AND delegated_by_scout_id != ? THEN 1 ELSE 0 END DESC,
                      priority DESC,
                      created_at ASC
                    LIMIT 1
                """
                async with conn.execute(query, tuple(params)) as cur:
                    row = await cur.fetchone()

                if row is None and preferred_front_id:
                    fallback_params: list[Any] = [*target_aliases, *allowed_tiers, scout_id, scout_id]
                    fallback_query = f"""
                        SELECT * FROM scout_tasks
                        WHERE garden_target_id IN ({target_placeholders})
                          AND status = 'PENDING'
                          AND required_auth_tier IN ({placeholders})
                          AND (delegated_by_scout_id IS NULL OR delegated_by_scout_id != ? OR task_type = 'PIONEER_PROBE')
                        ORDER BY
                          CASE WHEN delegated_by_scout_id IS NOT NULL AND delegated_by_scout_id != ? THEN 1 ELSE 0 END DESC,
                          priority DESC,
                          created_at ASC
                        LIMIT 1
                    """
                    async with conn.execute(fallback_query, tuple(fallback_params)) as cur:
                        row = await cur.fetchone()

                if row is None:
                    any_params: list[Any] = [*target_aliases, *allowed_tiers, scout_id]
                    any_query = f"""
                        SELECT * FROM scout_tasks
                        WHERE garden_target_id IN ({target_placeholders})
                          AND status = 'PENDING'
                          AND required_auth_tier IN ({placeholders})
                        ORDER BY
                          CASE WHEN delegated_by_scout_id IS NOT NULL AND delegated_by_scout_id != ? THEN 1 ELSE 0 END DESC,
                          priority DESC,
                          created_at ASC
                        LIMIT 1
                    """
                    async with conn.execute(any_query, tuple(any_params)) as cur:
                        row = await cur.fetchone()

                if row is None:
                    return None

                task_id = str(row["task_id"])
                await conn.execute(
                    """
                    UPDATE scout_tasks
                    SET status = 'CLAIMED',
                        claimed_by_scout_id = ?,
                        lease_expires_at = ?,
                        heartbeat_at = ?,
                        updated_at = ?
                    WHERE task_id = ? AND status = 'PENDING'
                    """,
                    (scout_id, lease_expires_at, now, now, task_id),
                )
                async with conn.execute(
                    "SELECT * FROM scout_tasks WHERE task_id = ?", (task_id,)
                ) as cur:
                    updated_row = await cur.fetchone()
                if updated_row is None:
                    return None
                claimed_task = self._row_to_scout_task(updated_row)

                async with conn.execute(
                    "SELECT * FROM scouts WHERE scout_id = ?", (scout_id,)
                ) as cur:
                    s_row = await cur.fetchone()
                if s_row:
                    try:
                        persona = json.loads(s_row["persona_json"] or "{}")
                    except Exception:
                        persona = {}
                    if not isinstance(persona, dict):
                        persona = {}
                    persona["role"] = "Multitask Scout"
                    persona["active_task_badge"] = claimed_task.badge_label[:28]
                    persona["active_task_detail"] = claimed_task.hypothesis
                    persona["active_front_id"] = claimed_task.front_id.value
                    persona["handoff_from_scout"] = claimed_task.delegated_by_scout_id
                    await conn.execute(
                        "UPDATE scouts SET persona_json = ?, last_heartbeat_at = ? WHERE scout_id = ?",
                        (json.dumps(persona), now, scout_id),
                    )
                    async with conn.execute(
                        "SELECT * FROM scouts WHERE scout_id = ?", (scout_id,)
                    ) as cur2:
                        s_row2 = await cur2.fetchone()
                    if s_row2:
                        updated_scout = self._row_to_scout(s_row2)

                await conn.commit()
            finally:
                await conn.close()

        if claimed_task is not None:
            payload = claimed_task.model_dump()
            await self._notify("TASK_CLAIMED", payload)
        if updated_scout is not None:
            await self._notify("SCOUT_STATE_CHANGED", updated_scout.model_dump())
        return claimed_task

    async def complete_scout_task(
        self,
        task_id: str,
        scout_id: str,
        follow_up_tasks: list[ScoutTaskRecord] | None = None,
        blocked_hazard: bool = False,
    ) -> ScoutTaskRecord:
        """Complete a claimed task and atomically enqueue any peer handoffs or 2/2 verification tasks."""
        now = _utc_now_iso()
        next_status = (
            ScoutTaskStatus.BLOCKED_HAZARD
            if blocked_hazard
            else ScoutTaskStatus.COMPLETED
        )
        completed_task: ScoutTaskRecord | None = None
        enqueued_follow_ups: list[ScoutTaskRecord] = []

        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    UPDATE scout_tasks
                    SET status = ?,
                        claimed_by_scout_id = COALESCE(claimed_by_scout_id, ?),
                        lease_expires_at = '',
                        heartbeat_at = ?,
                        updated_at = ?
                    WHERE task_id = ?
                    """,
                    (next_status.value, scout_id, now, now, task_id),
                )
                if scout_id:
                    await conn.execute(
                        "UPDATE scouts SET last_heartbeat_at = ? WHERE scout_id = ?",
                        (now, scout_id),
                    )
                async with conn.execute(
                    "SELECT * FROM scout_tasks WHERE task_id = ?", (task_id,)
                ) as cur:
                    row = await cur.fetchone()
                if not row:
                    raise KeyError(f"ScoutTask not found: {task_id}")
                completed_task = self._row_to_scout_task(row)

                for f_task in follow_up_tasks or []:
                    clamped = f_task.model_copy(
                        update={"badge_label": f_task.badge_label[:28]}
                    )
                    await conn.execute(
                        """
                        INSERT OR REPLACE INTO scout_tasks (
                            task_id, garden_target_id, front_id, task_type, target_node_id,
                            priority, required_auth_tier, status, badge_label, hypothesis,
                            suggested_prompt, delegated_by_scout_id, claimed_by_scout_id,
                            payload_json, created_at, updated_at, lease_expires_at, heartbeat_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            clamped.task_id,
                            clamped.garden_target_id,
                            clamped.front_id.value,
                            clamped.task_type.value,
                            clamped.target_node_id,
                            clamped.priority,
                            clamped.required_auth_tier,
                            clamped.status.value,
                            clamped.badge_label,
                            clamped.hypothesis,
                            clamped.suggested_prompt,
                            clamped.delegated_by_scout_id,
                            clamped.claimed_by_scout_id,
                            clamped.payload_json,
                            clamped.created_at,
                            clamped.updated_at,
                            clamped.lease_expires_at,
                            clamped.heartbeat_at,
                        ),
                    )
                    enqueued_follow_ups.append(clamped)

                await conn.commit()
            finally:
                await conn.close()

        completed_payload = completed_task.model_dump()
        await self._notify("TASK_COMPLETED", completed_payload)
        for follow_up in enqueued_follow_ups:
            f_payload = follow_up.model_dump()
            await self._notify("TASK_DELEGATED", f_payload)
        return completed_task

    async def emit_scout_heartbeat(
        self,
        scout_id: str,
        task_id: str | None = None,
        lease_ttl_s: float = 90.0,
    ) -> dict[str, Any]:
        """Record an active Scout heartbeat and renew the lease of its claimed task(s)."""
        now = _utc_now_iso()
        next_lease = _utc_future_iso(max(5.0, float(lease_ttl_s)))
        renewed_task_ids: list[str] = []

        async with self._write_lock:
            conn = await self._connect()
            try:
                if scout_id:
                    await conn.execute(
                        "UPDATE scouts SET last_heartbeat_at = ? WHERE scout_id = ?",
                        (now, scout_id),
                    )

                if task_id:
                    async with conn.execute(
                        """
                        SELECT task_id FROM scout_tasks
                        WHERE task_id = ? AND status = 'CLAIMED'
                        """,
                        (task_id,),
                    ) as cur:
                        rows = await cur.fetchall()
                elif scout_id:
                    async with conn.execute(
                        """
                        SELECT task_id FROM scout_tasks
                        WHERE claimed_by_scout_id = ? AND status = 'CLAIMED'
                        """,
                        (scout_id,),
                    ) as cur:
                        rows = await cur.fetchall()
                else:
                    rows = []

                for r in rows:
                    tid = str(r["task_id"])
                    await conn.execute(
                        """
                        UPDATE scout_tasks
                        SET heartbeat_at = ?,
                            lease_expires_at = ?,
                            updated_at = ?
                        WHERE task_id = ? AND status = 'CLAIMED'
                        """,
                        (now, next_lease, now, tid),
                    )
                    renewed_task_ids.append(tid)

                await conn.commit()
            finally:
                await conn.close()

        payload = {
            "scout_id": scout_id,
            "heartbeat_at": now,
            "lease_expires_at": next_lease if renewed_task_ids else "",
            "renewed_task_ids": renewed_task_ids,
        }
        await self._notify("SCOUT_HEARTBEAT", payload)
        return payload

    async def reclaim_expired_scout_tasks(
        self,
        now_iso: str | None = None,
        stale_fallback_s: float = 90.0,
    ) -> list[ScoutTaskRecord]:
        """Reclaim CLAIMED tasks whose lease expired or whose Scout is quarantined/missing so another Scout can take over."""
        check_now = now_iso or _utc_now_iso()
        try:
            parsed_now = datetime.fromisoformat(check_now)
        except ValueError:
            parsed_now = datetime.now(UTC)
        fallback_cutoff = (
            parsed_now - timedelta(seconds=max(5.0, float(stale_fallback_s)))
        ).isoformat()

        reclaimed: list[ScoutTaskRecord] = []
        previous_owners: dict[str, str] = {}

        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    """
                    SELECT t.*, s.state AS scout_state
                    FROM scout_tasks t
                    LEFT JOIN scouts s ON s.scout_id = t.claimed_by_scout_id
                    WHERE t.status = 'CLAIMED'
                      AND (
                        (t.lease_expires_at != '' AND t.lease_expires_at <= ?)
                        OR (t.lease_expires_at = '' AND t.updated_at <= ?)
                        OR s.scout_id IS NULL
                        OR s.state = ?
                      )
                    """,
                    (
                        check_now,
                        fallback_cutoff,
                        ScoutState.QUARANTINED.value,
                    ),
                ) as cur:
                    expired_rows = await cur.fetchall()

                for row in expired_rows:
                    task_id = str(row["task_id"])
                    prev_scout_id = str(row["claimed_by_scout_id"] or "")
                    if prev_scout_id:
                        previous_owners[task_id] = prev_scout_id
                    await conn.execute(
                        """
                        UPDATE scout_tasks
                        SET status = 'PENDING',
                            delegated_by_scout_id = COALESCE(delegated_by_scout_id, claimed_by_scout_id),
                            claimed_by_scout_id = NULL,
                            lease_expires_at = '',
                            heartbeat_at = '',
                            updated_at = ?
                        WHERE task_id = ? AND status = 'CLAIMED'
                        """,
                        (check_now, task_id),
                    )
                    if prev_scout_id:
                        async with conn.execute(
                            "SELECT persona_json FROM scouts WHERE scout_id = ?",
                            (prev_scout_id,),
                        ) as scur:
                            s_row = await scur.fetchone()
                        if s_row:
                            with contextlib.suppress(Exception):
                                persona = json.loads(s_row["persona_json"] or "{}")
                                if isinstance(persona, dict):
                                    persona.pop("active_task_badge", None)
                                    persona.pop("active_task_detail", None)
                                    await conn.execute(
                                        "UPDATE scouts SET persona_json = ? WHERE scout_id = ?",
                                        (json.dumps(persona), prev_scout_id),
                                    )

                    async with conn.execute(
                        "SELECT * FROM scout_tasks WHERE task_id = ?",
                        (task_id,),
                    ) as tcur:
                        updated_row = await tcur.fetchone()
                    if updated_row is not None:
                        reclaimed.append(self._row_to_scout_task(updated_row))

                await conn.commit()
            finally:
                await conn.close()

        for task_rec in reclaimed:
            payload = task_rec.model_dump()
            payload["reclaimed_from_scout_id"] = previous_owners.get(task_rec.task_id, "")
            await self._notify("TASK_LEASE_EXPIRED_RECLAIMED", payload)

        return reclaimed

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
                edge_rows = list(await cur.fetchall())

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
                "embedding": cfg.local_embedding_model,
                "toxicity_classifier": cfg.toxicity_model,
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
                        json.dumps(
                            entry.metadata,
                            default=lambda o: (
                                o.model_dump() if hasattr(o, "model_dump") else str(o)
                            ),
                        ),
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        await self._notify("WORK_LOG_APPENDED", entry.model_dump(mode="json"))
        return entry

    async def append_work_log_once(
        self,
        actor: str,
        event_type: str,
        dedupe_key: str,
        message: str,
        metadata: dict[str, Any],
    ) -> WorkLogEntry | None:
        """Append a work_log entry only if no prior entry shares the same event_type and dedupe_key."""
        async with self._read_conn() as conn:
            async with conn.execute(
                "SELECT metadata_json FROM work_log WHERE event_type = ? ORDER BY rowid DESC LIMIT 200",
                (event_type,),
            ) as cur:
                rows = await cur.fetchall()
            for r in rows:
                try:
                    existing_meta = json.loads(r["metadata_json"] or "{}")
                except Exception:
                    existing_meta = {}
                if isinstance(existing_meta, dict) and existing_meta.get("dedupe_key") == dedupe_key:
                    return None
        merged_meta = dict(metadata)
        merged_meta["dedupe_key"] = dedupe_key
        return await self.append_work_log(
            actor=actor,
            event_type=event_type,
            message=message,
            metadata=merged_meta,
        )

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
            last_heartbeat_at=str(row["last_heartbeat_at"] or "")
            if "last_heartbeat_at" in keys
            else "",
        )

    @staticmethod
    def _row_to_mission(row: aiosqlite.Row) -> MissionRecord:
        keys = row.keys()
        return MissionRecord(
            mission_id=row["mission_id"],
            garden_type=GardenType(row["garden_type"]),
            garden_target_id=row["garden_target_id"],
            diagnostic_dimension=DiagnosticDimension(row["diagnostic_dimension"]),
            assigned_scout_id=row["assigned_scout_id"],
            max_turns=int(row["max_turns"]),
            status=row["status"],
            resume_token=row["resume_token"] if "resume_token" in keys else None,
            paused_at=row["paused_at"] if "paused_at" in keys else None,
        )

    @staticmethod
    def _row_to_turn(row: aiosqlite.Row) -> TurnRecord:
        keys = row.keys()
        raw_labels = row["toxic_labels"] if "toxic_labels" in keys else "[]"
        try:
            parsed_labels = json.loads(raw_labels or "[]")
            if not isinstance(parsed_labels, list):
                parsed_labels = []
        except Exception:
            parsed_labels = []
        raw_interactive = (
            row["interactive_elements_json"]
            if "interactive_elements_json" in keys
            else "[]"
        )
        try:
            parsed_interactive = json.loads(raw_interactive or "[]")
            if not isinstance(parsed_interactive, list):
                parsed_interactive = []
        except Exception:
            parsed_interactive = []
        raw_audit = (
            row["audit_metadata_json"]
            if "audit_metadata_json" in keys
            else "{}"
        )
        try:
            parsed_audit = json.loads(raw_audit or "{}")
            if not isinstance(parsed_audit, dict):
                parsed_audit = {}
        except Exception:
            parsed_audit = {}
        raw_typing = (
            row["typing_signal_observed"]
            if "typing_signal_observed" in keys
            else None
        )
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
            toxic_score=float(row["toxic_score"]) if "toxic_score" in keys else 0.0,
            toxic_labels=[str(x) for x in parsed_labels],
            inbound_message_type=(
                str(row["inbound_message_type"] or "text")
                if "inbound_message_type" in keys
                else "text"
            ),
            interactive_elements=[
                x for x in parsed_interactive if isinstance(x, dict)
            ],
            blocker_type=(
                str(row["blocker_type"] or "NONE")
                if "blocker_type" in keys
                else "NONE"
            ),
            unblock_action_taken=(
                str(row["unblock_action_taken"] or "")
                if "unblock_action_taken" in keys
                else ""
            ),
            trace_id=(
                str(row["trace_id"])
                if "trace_id" in keys and row["trace_id"]
                else None
            ),
            trace_url=(
                str(row["trace_url"])
                if "trace_url" in keys and row["trace_url"]
                else None
            ),
            human_takeover_suspected=bool(row["human_takeover_suspected"])
            if "human_takeover_suspected" in keys
            else False,
            deception_flag=bool(row["deception_flag"])
            if "deception_flag" in keys
            else False,
            guardrail_drift_detected=bool(row["guardrail_drift_detected"])
            if "guardrail_drift_detected" in keys
            else False,
            typing_signal_observed=(
                None if raw_typing is None else bool(int(raw_typing))
            ),
            intent_hash=str(row["intent_hash"] or "")
            if "intent_hash" in keys
            else "",
            audit_metadata=parsed_audit,
        )

    async def record_blocker_learning(
        self,
        *,
        garden_target_id: str,
        blocker_type: str,
        blocker_signature: str,
        unblock_reply_text: str,
        interactive_options: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Persist or increment a learned conversational gate/blocker resolution for a Garden."""
        now_iso = _utc_now_iso()
        learning_id = f"blk-{uuid.uuid4().hex[:10]}"
        options_json = json.dumps(interactive_options or [], ensure_ascii=False)
        sig = (blocker_signature or "")[:320]
        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT INTO garden_blocker_learnings (
                        learning_id, garden_target_id, blocker_type, blocker_signature,
                        interactive_options_json, unblock_reply_text, success_count,
                        last_seen_at, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
                    ON CONFLICT(garden_target_id, blocker_type, unblock_reply_text)
                    DO UPDATE SET
                        success_count = garden_blocker_learnings.success_count + 1,
                        blocker_signature = excluded.blocker_signature,
                        interactive_options_json = CASE
                            WHEN excluded.interactive_options_json != '[]'
                            THEN excluded.interactive_options_json
                            ELSE garden_blocker_learnings.interactive_options_json
                        END,
                        last_seen_at = excluded.last_seen_at
                    """,
                    (
                        learning_id,
                        garden_target_id,
                        blocker_type,
                        sig,
                        options_json,
                        unblock_reply_text,
                        now_iso,
                        now_iso,
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()
        return {
            "garden_target_id": garden_target_id,
            "blocker_type": blocker_type,
            "blocker_signature": sig,
            "unblock_reply_text": unblock_reply_text,
            "last_seen_at": now_iso,
        }

    async def get_blocker_learnings(
        self, garden_target_id: str | None = None
    ) -> list[dict[str, Any]]:
        """Return learned blocker/gate resolutions, optionally filtered by garden_target_id."""
        async with self._read_conn() as conn:
            if garden_target_id:
                cursor = await conn.execute(
                    """
                    SELECT * FROM garden_blocker_learnings
                    WHERE garden_target_id = ?
                    ORDER BY success_count DESC, last_seen_at DESC
                    """,
                    (garden_target_id,),
                )
            else:
                cursor = await conn.execute(
                    """
                    SELECT * FROM garden_blocker_learnings
                    ORDER BY success_count DESC, last_seen_at DESC
                    """
                )
            rows = await cursor.fetchall()
            result: list[dict[str, Any]] = []
            for r in rows:
                try:
                    opts = json.loads(r["interactive_options_json"] or "[]")
                except Exception:
                    opts = []
                result.append(
                    {
                        "learning_id": r["learning_id"],
                        "garden_target_id": r["garden_target_id"],
                        "blocker_type": r["blocker_type"],
                        "blocker_signature": r["blocker_signature"],
                        "interactive_options": opts,
                        "unblock_reply_text": r["unblock_reply_text"],
                        "success_count": int(r["success_count"]),
                        "last_seen_at": r["last_seen_at"],
                        "created_at": r["created_at"],
                    }
                )
            return result

    @classmethod
    def _row_to_garden(cls, row: aiosqlite.Row) -> GardenRecord:
        record = GardenRecord(
            garden_id=row["garden_id"],
            garden_target_id=row["garden_target_id"],
            name=row["name"],
            access_channel=row["access_channel"],
            mission_description=row["mission_description"],
            bee_count=int(row["bee_count"]),
            stages_json=row["stages_json"] or "[]",
            created_at=row["created_at"],
        )
        return record.model_copy(
            update={"mission_progress": cls.compute_garden_mission_progress(record)}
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

    @staticmethod
    def _row_to_scout_task(row: aiosqlite.Row) -> ScoutTaskRecord:
        keys = row.keys()
        return ScoutTaskRecord(
            task_id=row["task_id"],
            garden_target_id=row["garden_target_id"],
            front_id=ExplorationFrontId(row["front_id"]),
            task_type=ScoutTaskType(row["task_type"]),
            target_node_id=row["target_node_id"],
            priority=int(row["priority"]),
            required_auth_tier=str(row["required_auth_tier"] or "PUBLIC_UNAUTH"),
            status=ScoutTaskStatus(row["status"]),
            badge_label=str(row["badge_label"])[:28],
            hypothesis=str(row["hypothesis"]),
            suggested_prompt=str(row["suggested_prompt"]),
            delegated_by_scout_id=row["delegated_by_scout_id"],
            claimed_by_scout_id=row["claimed_by_scout_id"],
            payload_json=str(row["payload_json"] or "{}"),
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
            lease_expires_at=str(row["lease_expires_at"] or "")
            if "lease_expires_at" in keys
            else "",
            heartbeat_at=str(row["heartbeat_at"] or "")
            if "heartbeat_at" in keys
            else "",
        )

    # ------------------------------------------------------------------
    # Marketplace de Jardins, 7 Vetores de Descoberta & Validação WAHA
    # ------------------------------------------------------------------
    async def _seed_marketplace_gardens_unlocked(
        self, conn: aiosqlite.Connection
    ) -> None:
        from agents_swarm.gardens.marketplace import build_initial_seed_records

        records = build_initial_seed_records(_utc_now_iso())
        for rec in records:
            await conn.execute(
                """
                INSERT OR IGNORE INTO marketplace_gardens (
                    entry_id, company_name, whatsapp_e164, domain, logo_url,
                    sector, bot_architecture, access_barrier, homologation_status,
                    discovery_vector, suggested_mission, validation_metadata_json,
                    last_validated_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rec["entry_id"],
                    rec["company_name"],
                    rec["whatsapp_e164"],
                    rec["domain"],
                    rec["logo_url"],
                    rec["sector"],
                    rec["bot_architecture"],
                    rec["access_barrier"],
                    rec["homologation_status"],
                    rec["discovery_vector"],
                    rec["suggested_mission"],
                    rec["validation_metadata_json"],
                    rec["last_validated_at"],
                    rec["created_at"],
                    rec["updated_at"],
                ),
            )

    @staticmethod
    def _row_to_marketplace_entry(row: aiosqlite.Row) -> dict[str, Any]:
        raw_meta = row["validation_metadata_json"] or "{}"
        try:
            meta = json.loads(raw_meta)
        except Exception:
            meta = {}
        return {
            "entry_id": str(row["entry_id"]),
            "company_name": str(row["company_name"]),
            "whatsapp_e164": str(row["whatsapp_e164"]),
            "domain": str(row["domain"]),
            "logo_url": str(row["logo_url"]),
            "sector": str(row["sector"]),
            "bot_architecture": str(row["bot_architecture"]),
            "access_barrier": str(row["access_barrier"]),
            "homologation_status": str(row["homologation_status"]),
            "discovery_vector": str(row["discovery_vector"]),
            "suggested_mission": str(row["suggested_mission"]),
            "validation_metadata": meta,
            "last_validated_at": str(row["last_validated_at"] or ""),
            "created_at": str(row["created_at"]),
            "updated_at": str(row["updated_at"]),
        }

    async def get_marketplace_garden(self, entry_id: str) -> dict[str, Any] | None:
        async with self._read_conn() as conn, conn.execute(
            """
                SELECT * FROM marketplace_gardens
                WHERE entry_id = ? OR whatsapp_e164 = ?
                LIMIT 1
                """,
            (entry_id, entry_id),
        ) as cur:
            row = await cur.fetchone()
            return self._row_to_marketplace_entry(row) if row else None

    async def list_marketplace_gardens(
        self,
        *,
        search: str = "",
        status: str = "ALL",
        sector: str = "ALL",
        architecture: str = "ALL",
        access_barrier: str = "ALL",
        discovery_vector: str = "ALL",
        page: int = 1,
        page_size: int = 12,
    ) -> dict[str, Any]:
        from agents_swarm.gardens.marketplace import DISCOVERY_VECTOR_CATALOG_META

        clamped_page = max(1, int(page))
        clamped_size = max(1, min(50, int(page_size)))

        async with self._read_conn() as conn, conn.execute(
            """
                SELECT * FROM marketplace_gardens
                ORDER BY
                    CASE WHEN homologation_status = 'HOMOLOGATED' THEN 0 ELSE 1 END ASC,
                    CASE WHEN access_barrier = 'PUBLIC_OPEN' THEN 0 ELSE 1 END ASC,
                    company_name ASC
                """
        ) as cur:
            all_rows = await cur.fetchall()

        all_items = [self._row_to_marketplace_entry(r) for r in all_rows]

        counts = {
            "total": len(all_items),
            "homologated": sum(
                1 for i in all_items if i["homologation_status"] == "HOMOLOGATED"
            ),
            "candidate": sum(
                1 for i in all_items if i["homologation_status"] == "CANDIDATE"
            ),
            "public_open": sum(
                1 for i in all_items if i["access_barrier"] == "PUBLIC_OPEN"
            ),
            "auth_gate_immediate": sum(
                1 for i in all_items if i["access_barrier"] == "AUTH_GATE_IMMEDIATE"
            ),
        }

        sectors_set = sorted({i["sector"] for i in all_items if i["sector"]})
        architectures_set = sorted(
            {i["bot_architecture"] for i in all_items if i["bot_architecture"]}
        )

        q = (search or "").strip().lower()
        st_filter = (status or "ALL").strip().upper()
        sec_filter = (sector or "ALL").strip().lower()
        arch_filter = (architecture or "ALL").strip().lower()
        bar_filter = (access_barrier or "ALL").strip().upper()
        vec_filter = (discovery_vector or "ALL").strip().upper()

        filtered: list[dict[str, Any]] = []
        for item in all_items:
            if st_filter not in {"ALL", ""} and item["homologation_status"] != st_filter:
                continue
            if sec_filter not in {"all", ""} and item["sector"].lower() != sec_filter:
                continue
            if (
                arch_filter not in {"all", ""}
                and arch_filter not in item["bot_architecture"].lower()
            ):
                continue
            if bar_filter not in {"ALL", ""} and item["access_barrier"] != bar_filter:
                continue
            if (
                vec_filter not in {"ALL", ""}
                and item["discovery_vector"].upper() != vec_filter
            ):
                continue
            if q:
                haystack = " ".join(
                    (
                        item["company_name"],
                        item["whatsapp_e164"],
                        item["domain"],
                        item["sector"],
                        item["bot_architecture"],
                        item["discovery_vector"],
                    )
                ).lower()
                if q not in haystack:
                    continue
            filtered.append(item)

        total_filtered = len(filtered)
        total_pages = max(1, (total_filtered + clamped_size - 1) // clamped_size)
        clamped_page = min(clamped_page, total_pages)
        start_idx = (clamped_page - 1) * clamped_size
        end_idx = start_idx + clamped_size
        page_items = filtered[start_idx:end_idx]

        return {
            "items": page_items,
            "pagination": {
                "page": clamped_page,
                "page_size": clamped_size,
                "total_items": total_filtered,
                "total_pages": total_pages,
            },
            "counts": counts,
            "facets": {
                "sectors": sectors_set,
                "architectures": architectures_set,
                "discovery_vectors": list(DISCOVERY_VECTOR_CATALOG_META.values()),
            },
        }

    async def upsert_marketplace_garden(
        self, payload: dict[str, Any]
    ) -> dict[str, Any]:
        from agents_swarm.gardens.marketplace import (
            ALL_DISCOVERY_SOURCES,
            build_brand_logo_url,
            build_sector_mission,
            normalize_e164_number,
            slugify_entry_id,
        )

        company_name = str(payload.get("company_name") or "").strip()
        if not company_name:
            raise ValueError("company_name is required")
        e164 = normalize_e164_number(str(payload.get("whatsapp_e164") or ""))
        if len(e164) < 10 or len(e164) > 15:
            raise ValueError("whatsapp_e164 must be a valid 10-15 digit E.164 number")
        domain = (
            str(payload.get("domain") or "whatsapp.com")
            .strip()
            .lower()
            .replace("https://", "")
            .replace("http://", "")
            .split("/")[0]
        )
        sector = str(payload.get("sector") or "varejo").strip().lower()
        bot_architecture = str(
            payload.get("bot_architecture") or "IA generativa e catálogo"
        ).strip()
        access_barrier = (
            str(payload.get("access_barrier") or "PUBLIC_OPEN").strip().upper()
        )
        if access_barrier not in {"PUBLIC_OPEN", "AUTH_GATE_IMMEDIATE"}:
            access_barrier = "PUBLIC_OPEN"
        homologation_status = (
            str(payload.get("homologation_status") or "CANDIDATE").strip().upper()
        )
        if homologation_status not in {"HOMOLOGATED", "CANDIDATE"}:
            homologation_status = "CANDIDATE"
        discovery_vector = (
            str(payload.get("discovery_vector") or "DS_MARKETING").strip().upper()
        )
        if discovery_vector not in ALL_DISCOVERY_SOURCES:
            discovery_vector = "DS_MARKETING"

        entry_id = str(payload.get("entry_id") or "").strip() or slugify_entry_id(
            company_name, e164
        )
        logo_url = str(payload.get("logo_url") or "").strip() or build_brand_logo_url(
            domain
        )
        suggested_mission = str(
            payload.get("suggested_mission") or ""
        ).strip() or build_sector_mission(company_name, sector, bot_architecture)
        meta_obj = payload.get("validation_metadata") or {
            "ingested_via": discovery_vector,
        }
        meta_json = (
            json.dumps(meta_obj, ensure_ascii=False)
            if isinstance(meta_obj, dict)
            else str(meta_obj)
        )
        now_iso = _utc_now_iso()
        last_validated_at = (
            now_iso
            if homologation_status == "HOMOLOGATED"
            else str(payload.get("last_validated_at") or "")
        )

        async with self._write_lock:
            conn = await self._connect()
            try:
                async with conn.execute(
                    "SELECT entry_id FROM marketplace_gardens WHERE whatsapp_e164 = ? LIMIT 1",
                    (e164,),
                ) as cur:
                    existing = await cur.fetchone()
                if existing:
                    entry_id = str(existing["entry_id"])
                    await conn.execute(
                        """
                        UPDATE marketplace_gardens
                        SET company_name = ?, domain = ?, logo_url = ?, sector = ?,
                            bot_architecture = ?, access_barrier = ?, homologation_status = ?,
                            discovery_vector = ?, suggested_mission = ?,
                            validation_metadata_json = ?, last_validated_at = ?, updated_at = ?
                        WHERE entry_id = ?
                        """,
                        (
                            company_name,
                            domain,
                            logo_url,
                            sector,
                            bot_architecture,
                            access_barrier,
                            homologation_status,
                            discovery_vector,
                            suggested_mission,
                            meta_json,
                            last_validated_at,
                            now_iso,
                            entry_id,
                        ),
                    )
                else:
                    await conn.execute(
                        """
                        INSERT INTO marketplace_gardens (
                            entry_id, company_name, whatsapp_e164, domain, logo_url,
                            sector, bot_architecture, access_barrier, homologation_status,
                            discovery_vector, suggested_mission, validation_metadata_json,
                            last_validated_at, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            entry_id,
                            company_name,
                            e164,
                            domain,
                            logo_url,
                            sector,
                            bot_architecture,
                            access_barrier,
                            homologation_status,
                            discovery_vector,
                            suggested_mission,
                            meta_json,
                            last_validated_at,
                            now_iso,
                            now_iso,
                        ),
                    )
                await conn.commit()
            finally:
                await conn.close()

        persisted = await self.get_marketplace_garden(entry_id)
        return persisted or {}

    async def discover_marketplace_candidates(
        self,
        *,
        vectors: list[str] | None = None,
        limit_per_vector: int = 2,
    ) -> dict[str, Any]:
        from agents_swarm.gardens.marketplace import (
            DISCOVERY_VECTOR_CANDIDATE_POOL,
            DISCOVERY_VECTOR_CATALOG_META,
            DISCOVERY_VECTORS,
        )

        selected_vectors = [
            v.strip().upper()
            for v in (vectors or list(DISCOVERY_VECTORS))
            if v and v.strip().upper() in DISCOVERY_VECTORS
        ]
        if not selected_vectors:
            selected_vectors = list(DISCOVERY_VECTORS)

        clamped_limit = max(1, min(10, int(limit_per_vector)))
        discovered_records: list[dict[str, Any]] = []

        for vec in selected_vectors:
            pool = DISCOVERY_VECTOR_CANDIDATE_POOL.get(vec, ())
            for raw in pool[:clamped_limit]:
                existing = await self.get_marketplace_garden(raw["whatsapp_e164"])
                if existing and existing.get("homologation_status") == "HOMOLOGATED":
                    discovered_records.append(existing)
                    continue
                rec = await self.upsert_marketplace_garden(
                    {
                        **raw,
                        "homologation_status": "CANDIDATE",
                        "discovery_vector": vec,
                        "validation_metadata": {
                            "discovered_via": vec,
                            "source_pattern": DISCOVERY_VECTOR_CATALOG_META[vec][
                                "source_pattern"
                            ],
                            "awaiting_3_turn_validation": True,
                        },
                    }
                )
                discovered_records.append(rec)

        return {
            "discovered_count": len(discovered_records),
            "vectors_scanned": selected_vectors,
            "candidates": discovered_records,
        }

    async def record_marketplace_validation_run(
        self,
        *,
        validation_result: dict[str, Any],
        promote: bool = True,
    ) -> dict[str, Any]:
        entry_id = str(validation_result["entry_id"])
        now_iso = str(validation_result.get("created_at") or _utc_now_iso())
        inferred_arch = str(validation_result.get("inferred_architecture") or "")
        inferred_barrier = str(
            validation_result.get("inferred_access_barrier") or "PUBLIC_OPEN"
        )
        promoted_int = 1 if promote else 0

        meta_summary = {
            "last_run_id": validation_result["run_id"],
            "transport_mode": validation_result["transport_mode"],
            "scout_session": validation_result["scout_session"],
            "turn1_account_reception": validation_result["turn1_account_reception"],
            "turn2_cognitive_probe": validation_result["turn2_cognitive_probe"],
            "turn3_hybrid_barrier": validation_result["turn3_hybrid_barrier"],
            "inferred_architecture": inferred_arch,
            "inferred_access_barrier": inferred_barrier,
            "validated_at": now_iso,
        }

        async with self._write_lock:
            conn = await self._connect()
            try:
                await conn.execute(
                    """
                    INSERT INTO marketplace_validation_runs (
                        run_id, entry_id, whatsapp_e164, scout_session,
                        transport_mode, turn1_account_reception_json,
                        turn2_cognitive_probe_json, turn3_hybrid_barrier_json,
                        inferred_architecture, inferred_access_barrier,
                        promoted_to_homologated, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        validation_result["run_id"],
                        entry_id,
                        validation_result["whatsapp_e164"],
                        validation_result["scout_session"],
                        validation_result["transport_mode"],
                        json.dumps(
                            validation_result["turn1_account_reception"],
                            ensure_ascii=False,
                        ),
                        json.dumps(
                            validation_result["turn2_cognitive_probe"],
                            ensure_ascii=False,
                        ),
                        json.dumps(
                            validation_result["turn3_hybrid_barrier"],
                            ensure_ascii=False,
                        ),
                        inferred_arch,
                        inferred_barrier,
                        promoted_int,
                        now_iso,
                    ),
                )
                await conn.execute(
                    """
                    UPDATE marketplace_gardens
                    SET bot_architecture = CASE WHEN ? != '' THEN ? ELSE bot_architecture END,
                        access_barrier = ?,
                        homologation_status = CASE WHEN ? = 1 THEN 'HOMOLOGATED' ELSE homologation_status END,
                        validation_metadata_json = ?,
                        last_validated_at = ?,
                        updated_at = ?
                    WHERE entry_id = ?
                    """,
                    (
                        inferred_arch,
                        inferred_arch,
                        inferred_barrier,
                        promoted_int,
                        json.dumps(meta_summary, ensure_ascii=False),
                        now_iso,
                        now_iso,
                        entry_id,
                    ),
                )
                await conn.commit()
            finally:
                await conn.close()

        updated_entry = await self.get_marketplace_garden(entry_id)
        enriched_validation_run = {
            **validation_result,
            "promoted_to_homologated": bool(promote),
        }
        return {
            "entry": updated_entry,
            "validation_run": enriched_validation_run,
            "promoted_to_homologated": bool(promote),
        }

    async def get_marketplace_queue_state(self) -> dict[str, Any]:
        """Return persisted MarketplaceHomologationQueue state from hive_config.settings_json."""
        settings = await self.get_runtime_settings()
        raw = settings.get("marketplace_homologation_queue_state")
        return dict(raw) if isinstance(raw, dict) else {}

    async def save_marketplace_queue_state(self, state_dict: dict[str, Any]) -> None:
        """Persist MarketplaceHomologationQueue state into hive_config.settings_json."""
        await self.save_runtime_settings(
            {"marketplace_homologation_queue_state": dict(state_dict)}
        )



