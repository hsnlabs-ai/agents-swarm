"""FastAPI server exposing REST (/api/* and /api/v1/*) and WebSocket (/ws/hive) contracts."""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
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
    RoomId,
    ScoutRecord,
    ScoutState,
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


class IncubateScoutRequest(BaseModel):
    name: str
    role: str = "Catalog"
    channel: str = "WhatsApp Multi-Device"
    mission_focus: str = ""


class TransitionScoutRequest(BaseModel):
    new_state: ScoutState
    reason: str = "Operator state transition via Hive Orchestration"


class ChecklistToggleRequest(BaseModel):
    item_id: str


DEFAULT_CHECKLISTS_BY_STATE: dict[str, list[dict[str, Any]]] = {
    ScoutState.INCUBATING.value: [
        {"id": "cred-assign", "label": "Credential Assignment", "done": True},
        {"id": "route-bind", "label": "Route Binding", "done": True},
        {"id": "persona-cal", "label": "Profile Calibration", "done": False},
    ],
    ScoutState.SANDBOX_MATURING.value: [
        {"id": "p2p-text", "label": "Text Warmup", "done": True},
        {"id": "voice-jitter", "label": "Voice Cadence", "done": True},
        {"id": "standby-verify", "label": "Standby Check", "done": False},
    ],
    ScoutState.QUARANTINED.value: [
        {"id": "thermal-rest", "label": "Thermal Cooldown", "done": True},
        {"id": "cred-renew", "label": "Credential Renewal", "done": True},
        {"id": "route-recheck", "label": "Route Check", "done": False},
    ],
}


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _room_for_state(state: ScoutState) -> RoomId:
    mapping = {
        ScoutState.INCUBATING: RoomId.INCUBATOR_CHAMBER,
        ScoutState.SANDBOX_MATURING: RoomId.SANDBOX_GARDEN,
        ScoutState.STANDBY_READY: RoomId.STANDBY_CHAMBER,
        ScoutState.ACTIVE_EXTERNAL: RoomId.EXTERNAL_GARDEN,
        ScoutState.QUARANTINED: RoomId.INCUBATOR_CHAMBER,
    }
    return mapping.get(state, RoomId.STANDBY_CHAMBER)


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
        one_h_ago = (now_utc - timedelta(hours=1)).isoformat()
        one_twenty_h_ago = (now_utc - timedelta(hours=120)).isoformat()

        veteran_personas = [
            {
                "name": "Maya",
                "role": "Catalog",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "reading",
                "activity": "1. Discovery",
                "lastMessage": "Mapped persistent bag prompt and initial product search menu.",
                "daysAlive": 14,
                "healthLabel": "In Field",
                "flowerId": "product-discovery",
                "carryingPollen": False,
                "phaseOffset": 0.3,
            },
            {
                "name": "Bia",
                "role": "Coupons",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "composing",
                "activity": "2. Bag",
                "lastMessage": "Verified CUPOMLU rule: R$50 off above R$150, WhatsApp-only, 1 per CPF.",
                "daysAlive": 11,
                "healthLabel": "In Field",
                "flowerId": "bag-review",
                "carryingPollen": True,
                "phaseOffset": 1.8,
            },
            {
                "name": "Luna",
                "role": "Account",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "thinking",
                "activity": "3. Account",
                "lastMessage": "Confirmed mandatory login gate prior to shipping selection.",
                "daysAlive": 9,
                "healthLabel": "In Field",
                "flowerId": "identification",
                "carryingPollen": False,
                "phaseOffset": 3.2,
            },
            {
                "name": "Nina",
                "role": "Delivery",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "reading",
                "activity": "4. Delivery",
                "lastMessage": "Collected store pickup vs. home delivery branching options.",
                "daysAlive": 7,
                "healthLabel": "In Field",
                "flowerId": "delivery-payment",
                "carryingPollen": True,
                "phaseOffset": 4.5,
            },
            {
                "name": "Flora",
                "role": "Reserve",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Standby Pool",
                "lastMessage": "Warmed up and ready for Queen dispatch to Step 5.",
                "daysAlive": 12,
                "healthLabel": "Standby",
                "flowerId": "order-confirmation",
                "carryingPollen": False,
                "phaseOffset": 3.7,
            },
        ]
        for persona in veteran_personas:
            await incubator.provision_new_scout(
                persona=persona,
                created_at_override=eighty_h_ago,
            )
        for _ in range(14):
            await hive_scheduler.run_scheduler_tick(
                turns_per_pair=6, ignore_circadian=True
            )
        await hive_scheduler.run_daily_episodic_digest()
        await hive_scheduler.evaluate_graduations(reference_now=now_utc)

        # Dispatch 4 active external scouts (Maya, Bia, Luna, Nina) to lu-magalu-wa; Flora remains STANDBY_READY
        await hive_queen.handle_terminal_input("/target lu-magalu-wa")
        await hive_inspector.generate_diagnostic_report("lu-magalu-wa")

        # Provision Iris in SANDBOX_MATURING (Sandbox Warmup)
        await incubator.provision_new_scout(
            persona={
                "name": "Iris",
                "role": "Maturing",
                "region": "RJ-BR",
                "style": "audio_ptt_consumer",
                "jitter": "composing",
                "activity": "Sandbox Warmup",
                "lastMessage": "Completing natural P2P text and voice warmup cycles.",
                "daysAlive": 5,
                "healthLabel": "Warmup",
                "flowerId": "product-discovery",
                "carryingPollen": False,
                "phaseOffset": 1.1,
                "checklist": DEFAULT_CHECKLISTS_BY_STATE[
                    ScoutState.SANDBOX_MATURING.value
                ],
            },
            created_at_override=ten_h_ago,
            auto_dispatch_sandbox=True,
        )

        # Provision Aurora in INCUBATING (Wax Cocoon)
        await incubator.provision_new_scout(
            persona={
                "name": "Aurora",
                "role": "Newborn",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Wax Cocoon",
                "lastMessage": "Provisioning isolated number credential and fingerprint.",
                "daysAlive": 1,
                "healthLabel": "Cocoon",
                "flowerId": "product-discovery",
                "carryingPollen": False,
                "phaseOffset": 5.0,
                "checklist": DEFAULT_CHECKLISTS_BY_STATE[ScoutState.INCUBATING.value],
            },
            created_at_override=one_h_ago,
            auto_dispatch_sandbox=False,
        )

        # Provision Clara in QUARANTINED (Adult Recovery)
        clara_scout = await incubator.provision_new_scout(
            persona={
                "name": "Clara",
                "role": "Senior",
                "region": "MG-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Adult Recovery",
                "lastMessage": "Adult scout returned from mission for session renewal and cooldown.",
                "daysAlive": 18,
                "healthLabel": "Recovery",
                "flowerId": "order-confirmation",
                "carryingPollen": False,
                "phaseOffset": 2.1,
                "checklist": DEFAULT_CHECKLISTS_BY_STATE[ScoutState.QUARANTINED.value],
            },
            created_at_override=one_twenty_h_ago,
            auto_dispatch_sandbox=False,
        )
        await hive_ledger.transition_scout_state(
            scout_id=clara_scout.scout_id,
            new_state=ScoutState.QUARANTINED,
            room_id=RoomId.INCUBATOR_CHAMBER,
            reason="Adult scout returned from field mission for thermal cooldown and credential renewal.",
        )
        await hive_ledger.run_wal_checkpoint("RESTART")

    @asynccontextmanager
    async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
        await hive_ledger.initialize()
        if is_standalone_server:
            snap = await hive_ledger.get_hive_snapshot()
            has_legacy_names = any(
                "Scout-Alpha-" in s.persona_json or "Scout-Maturing-" in s.persona_json
                for s in snap.scouts
            )
            if (
                not snap.scouts
                or snap.target_active_scouts > 10
                or len(snap.scouts) > 10
                or has_legacy_names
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

    @app.post("/api/scouts/incubate", response_model=ScoutRecord)
    @app.post("/api/v1/scouts/incubate", response_model=ScoutRecord)
    async def post_incubate_scout(body: IncubateScoutRequest) -> ScoutRecord:
        clean_name = body.name.strip() or "Aurora"
        clean_role = body.role.strip() or "Catalog"
        clean_channel = body.channel.strip() or "WhatsApp Multi-Device"
        clean_focus = body.mission_focus.strip()
        summary = (
            f"Incubating for {clean_role} ({clean_channel}): {clean_focus}"
            if clean_focus
            else f"Incubating for {clean_role} on {clean_channel}."
        )
        persona = {
            "name": clean_name,
            "role": clean_role,
            "channel": clean_channel,
            "missionFocus": clean_focus,
            "region": "SP-BR",
            "style": "colloquial_consumer",
            "jitter": "idle",
            "activity": "Wax Cocoon",
            "lastMessage": summary,
            "daysAlive": 1,
            "healthLabel": "Cocoon",
            "flowerId": "product-discovery",
            "carryingPollen": False,
            "phaseOffset": 1.4,
            "checklist": [
                {"id": "cred-assign", "label": "Credential Assignment", "done": True},
                {"id": "route-bind", "label": "Route Binding", "done": False},
                {"id": "persona-cal", "label": "Profile Calibration", "done": False},
            ],
        }
        return await incubator.provision_new_scout(
            persona=persona,
            auto_dispatch_sandbox=False,
        )

    @app.post("/api/scouts/{scout_id}/transition", response_model=ScoutRecord)
    @app.post("/api/v1/scouts/{scout_id}/transition", response_model=ScoutRecord)
    async def post_transition_scout(
        scout_id: str, body: TransitionScoutRequest
    ) -> ScoutRecord:
        try:
            scout = await hive_ledger.get_scout(scout_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        try:
            persona = json.loads(scout.persona_json or "{}")
            if not isinstance(persona, dict):
                persona = {}
        except json.JSONDecodeError:
            persona = {}

        new_state = body.new_state
        if new_state == ScoutState.INCUBATING:
            persona["activity"] = "Wax Cocoon"
            persona["healthLabel"] = "Cocoon"
            persona["jitter"] = "idle"
            persona["lastMessage"] = "Binding isolated number credential and fingerprint."
            persona["checklist"] = [
                dict(item)
                for item in DEFAULT_CHECKLISTS_BY_STATE[ScoutState.INCUBATING.value]
            ]
        elif new_state == ScoutState.SANDBOX_MATURING:
            persona["activity"] = "Sandbox Warmup"
            persona["healthLabel"] = "Warmup"
            persona["jitter"] = "composing"
            persona["lastMessage"] = "Executing natural P2P text and voice warmup cycles."
            persona["checklist"] = [
                dict(item)
                for item in DEFAULT_CHECKLISTS_BY_STATE[
                    ScoutState.SANDBOX_MATURING.value
                ]
            ]
        elif new_state == ScoutState.STANDBY_READY:
            persona["activity"] = "Standby Pool"
            persona["healthLabel"] = "Standby"
            persona["jitter"] = "idle"
            persona["lastMessage"] = "Warmed up and ready in Standby Pool for Queen dispatch."
            await hive_ledger.update_scout_heat(scout_id, set_value=0.05)
        elif new_state == ScoutState.ACTIVE_EXTERNAL:
            persona["activity"] = persona.get("flowerLabel") or "1. Discovery"
            persona["healthLabel"] = "In Field"
            persona["jitter"] = "reading"
            persona["lastMessage"] = "Dispatched to active Garden mission."
        elif new_state == ScoutState.QUARANTINED:
            persona["activity"] = "Adult Recovery"
            persona["healthLabel"] = "Recovery"
            persona["jitter"] = "idle"
            persona["lastMessage"] = (
                "Returned to Incubator for thermal cooldown and credential renewal."
            )
            persona["checklist"] = [
                dict(item)
                for item in DEFAULT_CHECKLISTS_BY_STATE[ScoutState.QUARANTINED.value]
            ]

        await hive_ledger.update_scout_persona(
            scout_id=scout_id,
            persona_json=json.dumps(persona, ensure_ascii=False),
            relationship_summary=str(persona.get("lastMessage", "")),
        )
        target_room = _room_for_state(new_state)
        return await hive_ledger.transition_scout_state(
            scout_id=scout_id,
            new_state=new_state,
            room_id=target_room,
            reason=body.reason,
        )

    @app.patch("/api/scouts/{scout_id}/checklist", response_model=ScoutRecord)
    @app.patch("/api/v1/scouts/{scout_id}/checklist", response_model=ScoutRecord)
    async def patch_scout_checklist(
        scout_id: str, body: ChecklistToggleRequest
    ) -> ScoutRecord:
        try:
            scout = await hive_ledger.get_scout(scout_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        try:
            persona = json.loads(scout.persona_json or "{}")
            if not isinstance(persona, dict):
                persona = {}
        except json.JSONDecodeError:
            persona = {}

        default_list = DEFAULT_CHECKLISTS_BY_STATE.get(
            scout.state.value,
            DEFAULT_CHECKLISTS_BY_STATE[ScoutState.INCUBATING.value],
        )
        checklist = persona.get("checklist")
        if not isinstance(checklist, list) or not checklist:
            checklist = [dict(item) for item in default_list]

        updated_list: list[dict[str, Any]] = []
        toggled_label = body.item_id
        toggled_done = False
        for item in checklist:
            if isinstance(item, dict) and item.get("id") == body.item_id:
                new_done = not bool(item.get("done", False))
                toggled_label = str(item.get("label", body.item_id))
                toggled_done = new_done
                updated_list.append({**item, "done": new_done})
            elif isinstance(item, dict):
                updated_list.append(dict(item))

        persona["checklist"] = updated_list
        done_count = sum(1 for i in updated_list if i.get("done"))
        total_count = max(1, len(updated_list))
        maturity = round(done_count / total_count, 2)

        updated_scout = await hive_ledger.update_scout_persona(
            scout_id=scout_id,
            persona_json=json.dumps(persona, ensure_ascii=False),
            maturity_score=maturity,
        )
        await hive_ledger.append_work_log(
            actor="Incubator",
            event_type="CHECKLIST_UPDATED",
            message=(
                f"Scout {persona.get('name', scout_id)} checklist '{toggled_label}' "
                f"marked {'complete' if toggled_done else 'pending'} ({done_count}/{total_count})."
            ),
            metadata={
                "scout_id": scout_id,
                "item_id": body.item_id,
                "done": toggled_done,
            },
        )
        return updated_scout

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
