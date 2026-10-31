"""FastAPI server exposing REST (/api/* and /api/v1/*) and WebSocket (/ws/hive) contracts."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.gardens.sandbox_scheduler import SandboxGardenScheduler
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.models import (
    DiagnosticReport,
    HiveEfficiencyTelemetry,
    HiveSnapshot,
    QueenTerminalReply,
    SetupCostEstimate,
)
from agents_swarm.queen.controller import QueenController
from agents_swarm.scouts.graph import ScoutAgentRuntime


class TerminalInputRequest(BaseModel):
    user_input: str


class EstimateRequest(BaseModel):
    target_scouts: int = 5
    external_missions: int = 4


class SimulateActionRequest(BaseModel):
    mode: str = "EXTERNAL_PROBE"
    target_id: str = "lu-magalu-wa"


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def create_app(
    ledger: HoneycombLedger | None = None,
    queen: QueenController | None = None,
    scheduler: SandboxGardenScheduler | None = None,
    inspector: InspectorService | None = None,
    settings: HiveSettings | None = None,
) -> FastAPI:
    """Create and wire the FastAPI application for the Agents Swarm Hive."""
    is_standalone_server = ledger is None
    cfg = settings or HiveSettings()
    hive_ledger = ledger or HoneycombLedger(
        db_path=cfg.honeycomb_db_path,
        read_pool_size=cfg.sqlite_read_pool_size,
    )
    vault = IdentityVault(cfg.hive_master_key)
    incubator = IncubatorService(ledger=hive_ledger, vault=vault, settings=cfg)
    hive_inspector = inspector or InspectorService(ledger=hive_ledger, settings=cfg)
    transport = SimulatedGardenTransport(incubator=incubator)
    scout_runtime = ScoutAgentRuntime(
        ledger=hive_ledger,
        transport=transport,
        settings=cfg,
        sleep_scale=0.0,
        incubator=incubator,
        inspector=hive_inspector,
    )
    hive_queen = queen or QueenController(
        ledger=hive_ledger,
        incubator=incubator,
        settings=cfg,
        scout_runtime=scout_runtime,
    )
    hive_scheduler = scheduler or SandboxGardenScheduler(
        ledger=hive_ledger, settings=cfg
    )

    async def _calibrate_surgical_hive() -> None:
        await hive_ledger.reset_for_surgical_calibration(
            target_active_scouts=cfg.target_active_scouts
        )
        now_utc = datetime.now(UTC)
        eighty_h_ago = (now_utc - timedelta(hours=80)).isoformat()
        ten_h_ago = (now_utc - timedelta(hours=10)).isoformat()
        for idx in range(4):
            await incubator.provision_new_scout(
                persona={
                    "name": f"Scout-Alpha-{idx + 1}",
                    "region": "SP-BR",
                    "style": "colloquial_consumer",
                },
                created_at_override=eighty_h_ago,
            )
        for _ in range(14):
            await hive_scheduler.run_scheduler_tick(
                turns_per_pair=6, ignore_circadian=True
            )
        await hive_scheduler.run_daily_episodic_digest()
        await hive_scheduler.evaluate_graduations(reference_now=now_utc)
        await incubator.provision_new_scout(
            persona={
                "name": "Scout-Maturing-05",
                "region": "RJ-BR",
                "style": "audio_ptt_consumer",
            },
            created_at_override=ten_h_ago,
        )
        await hive_scheduler.run_scheduler_tick(
            turns_per_pair=4, ignore_circadian=True
        )
        await hive_queen.handle_terminal_input("/target lu-magalu-wa")
        await hive_inspector.generate_diagnostic_report("lu-magalu-wa")
        await hive_ledger.run_wal_checkpoint("RESTART")

    @asynccontextmanager
    async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
        await hive_ledger.initialize()
        if is_standalone_server:
            snap = await hive_ledger.get_hive_snapshot()
            if (
                not snap.scouts
                or snap.target_active_scouts > 10
                or len(snap.scouts) > 10
            ):
                await _calibrate_surgical_hive()
            else:
                await hive_ledger.run_wal_checkpoint("RESTART")
        yield

    app = FastAPI(
        title="Agents Swarm — Biomimetic Hive Observability Platform (Gemini 3.x)",
        version="0.2.0",
        lifespan=_lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.ledger = hive_ledger
    app.state.queen = hive_queen
    app.state.scheduler = hive_scheduler
    app.state.inspector = hive_inspector
    app.state.incubator = incubator

    @app.get("/api/hive/snapshot", response_model=HiveSnapshot)
    @app.get("/api/v1/hive/snapshot", response_model=HiveSnapshot)
    async def get_snapshot() -> HiveSnapshot:
        return await hive_ledger.get_hive_snapshot()

    @app.get("/api/hive/efficiency", response_model=HiveEfficiencyTelemetry)
    @app.get("/api/v1/hive/efficiency", response_model=HiveEfficiencyTelemetry)
    async def get_efficiency() -> HiveEfficiencyTelemetry:
        return await hive_ledger.get_efficiency_telemetry(cfg)

    @app.post("/api/queen/terminal", response_model=QueenTerminalReply)
    @app.post("/api/v1/queen/command", response_model=QueenTerminalReply)
    async def post_queen_terminal(body: TerminalInputRequest) -> QueenTerminalReply:
        return await hive_queen.handle_terminal_input(body.user_input)

    @app.post("/api/queen/estimate", response_model=SetupCostEstimate)
    @app.post("/api/v1/queen/estimate", response_model=SetupCostEstimate)
    async def post_queen_estimate(body: EstimateRequest) -> SetupCostEstimate:
        return await hive_queen.calculate_setup_estimate(
            target_scouts=body.target_scouts,
            external_missions=body.external_missions,
        )

    @app.post("/api/queen/panic", response_model=QueenTerminalReply)
    @app.post("/api/v1/queen/panic", response_model=QueenTerminalReply)
    async def post_queen_panic() -> QueenTerminalReply:
        return await hive_queen.handle_terminal_input("/panic")

    @app.get("/api/inspector/{garden_target_id}", response_model=DiagnosticReport)
    @app.get("/api/v1/inspector/{garden_target_id}", response_model=DiagnosticReport)
    async def get_inspector_report(garden_target_id: str) -> DiagnosticReport:
        return await hive_inspector.generate_diagnostic_report(garden_target_id)

    @app.post("/api/hive/simulate-turn", response_model=HiveEfficiencyTelemetry)
    async def post_simulate_turn(
        body: SimulateActionRequest,
    ) -> HiveEfficiencyTelemetry:
        mode = body.mode.upper().strip()
        target_id = body.target_id.strip() or "lu-magalu-wa"
        if mode == "SANDBOX_P2P":
            await hive_scheduler.run_scheduler_tick(
                turns_per_pair=4, ignore_circadian=True
            )
            await hive_scheduler.run_daily_episodic_digest()
            await hive_ledger.run_wal_checkpoint("RESTART")
        elif mode == "WAL_CHECKPOINT":
            cp = await hive_ledger.run_wal_checkpoint("RESTART")
            await hive_ledger.append_work_log(
                actor="SQLITE_WAL",
                event_type="WAL_CHECKPOINT_RESTART",
                message=(
                    f"Checkpoint RESTART executado: {cp.checkpointed_frames}/{cp.log_frames} frames sincronizados."
                ),
                metadata=cp.model_dump(),
            )
        else:
            await hive_queen.handle_terminal_input(f"/target {target_id}")
            await hive_inspector.generate_diagnostic_report(target_id)
            await hive_ledger.run_wal_checkpoint("RESTART")
        return await hive_ledger.get_efficiency_telemetry(cfg)

    @app.post("/api/hive/reset-surgical", response_model=HiveEfficiencyTelemetry)
    async def post_reset_surgical() -> HiveEfficiencyTelemetry:
        await _calibrate_surgical_hive()
        return await hive_ledger.get_efficiency_telemetry(cfg)

    @app.websocket("/ws/hive")
    async def websocket_hive(ws: WebSocket) -> None:
        await ws.accept()
        snapshot = await hive_ledger.get_hive_snapshot()
        await ws.send_json(
            {
                "type": "SNAPSHOT_SYNC",
                "timestamp": _utc_now_iso(),
                "payload": snapshot.model_dump(),
            }
        )

        async def _forward_event(event: dict[str, Any]) -> None:
            await ws.send_json(event)

        hive_ledger.subscribe(_forward_event)
        try:
            while True:
                msg = await ws.receive_text()
                if msg.strip().lower() == "ping":
                    snap = await hive_ledger.get_hive_snapshot()
                    await ws.send_json(
                        {
                            "type": "SNAPSHOT_SYNC",
                            "timestamp": _utc_now_iso(),
                            "payload": snap.model_dump(),
                        }
                    )
        except WebSocketDisconnect:
            pass
        finally:
            hive_ledger.unsubscribe(_forward_event)

    return app


app = create_app()
