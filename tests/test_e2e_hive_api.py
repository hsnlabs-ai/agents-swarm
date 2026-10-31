"""Phase 4 End-to-End API & Lifecycle Integration Tests (4 CUJs + WebSocket /ws/hive)."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.gardens.sandbox_scheduler import SandboxGardenScheduler
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.models import (
    CircuitBreakerState,
    DiagnosticDimension,
    RoomId,
    ScoutState,
)
from agents_swarm.queen.controller import QueenController
from agents_swarm.scouts.graph import ScoutAgentRuntime
from agents_swarm.server.app import create_app


@pytest.mark.asyncio
async def test_e2e_full_hive_lifecycle_and_api(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
    hive_settings: HiveSettings,
) -> None:
    incubator = IncubatorService(
        ledger=temp_honeycomb_ledger,
        vault=identity_vault,
        settings=hive_settings,
    )
    transport = SimulatedGardenTransport(incubator=incubator)
    scout_runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=transport,
        settings=hive_settings,
        sleep_scale=0.0,
    )
    scheduler = SandboxGardenScheduler(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )
    inspector = InspectorService(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )
    queen = QueenController(
        ledger=temp_honeycomb_ledger,
        incubator=incubator,
        settings=hive_settings,
        scout_runtime=scout_runtime,
    )

    app = create_app(
        ledger=temp_honeycomb_ledger,
        queen=queen,
        scheduler=scheduler,
        inspector=inspector,
        settings=hive_settings,
    )

    with TestClient(app) as client:
        # 1. CUJ 1: Pre-flight cost estimate & /setup via Queen's Terminal
        est_resp = client.post(
            "/api/queen/estimate",
            json={"target_scouts": 24, "external_missions": 4},
        )
        assert est_resp.status_code == 200
        est_data = est_resp.json()
        assert est_data["target_scouts"] == 24
        assert est_data["deficit"] == 24
        assert est_data["total_estimated_usd"] > 0

        setup_resp = client.post(
            "/api/queen/terminal",
            json={"user_input": "/setup 20 4"},
        )
        assert setup_resp.status_code == 200
        assert setup_resp.json()["action_taken"] == "SETUP_CONFIGURED"

        # 2. CUJ 2: Incubator birth -> Sandbox Garden maturation -> STANDBY_READY graduation
        now_utc = datetime.now(UTC)
        eighty_hours_ago = (now_utc - timedelta(hours=80)).isoformat()
        for idx in range(5):
            await incubator.provision_new_scout(
                persona={"name": f"E2E-Scout-{idx}"},
                created_at_override=eighty_hours_ago,
            )

        for _ in range(14):
            await scheduler.run_scheduler_tick(
                turns_per_pair=6, ignore_circadian=True
            )
        await scheduler.run_daily_episodic_digest()
        graduated = await scheduler.evaluate_graduations(reference_now=now_utc)
        assert len(graduated) == 5

        # Connect to WebSocket /ws/hive to verify real-time SNAPSHOT_SYNC & event broadcasts
        with client.websocket_connect("/ws/hive") as ws:
            initial_sync = ws.receive_json()
            assert initial_sync["type"] == "SNAPSHOT_SYNC"
            assert len(initial_sync["payload"]["scouts"]) == 5

            # 3. CUJ 3: Probing External Garden (/target lu-magalu-wa) & Standby failover
            target_resp = client.post(
                "/api/queen/terminal",
                json={"user_input": "/target lu-magalu-wa"},
            )
            assert target_resp.status_code == 200
            assert target_resp.json()["action_taken"] == "TARGET_DISPATCHED"

            ws_event = ws.receive_json()
            assert ws_event["type"] in {
                "SCOUT_STATE_CHANGED",
                "TURN_RECORDED",
                "WORK_LOG_APPENDED",
            }

            # Simulate 1 active external scout getting quarantined and verify homeostasis promotion
            active_scouts = await temp_honeycomb_ledger.list_scouts_by_state(
                [ScoutState.ACTIVE_EXTERNAL]
            )
            assert len(active_scouts) == 4
            quarantined_scout = active_scouts[0]
            await temp_honeycomb_ledger.transition_scout_state(
                scout_id=quarantined_scout.scout_id,
                new_state=ScoutState.QUARANTINED,
                room_id=RoomId.INCUBATOR_CHAMBER,
                reason="Simulated external block during E2E test",
            )
            tick_result = await queen.run_homeostasis_tick()
            assert tick_result["promoted_from_standby"] == 1

            # 4. CUJ 4: Inspector 4-dimension report & /panic recall
            report_resp = client.get("/api/inspector/lu-magalu-wa")
            assert report_resp.status_code == 200
            report_json = report_resp.json()
            assert report_json["garden_target_id"] == "lu-magalu-wa"
            assert len(report_json["nodes"]) >= 4
            assert len(report_json["edges"]) >= 4
            for dim in (
                DiagnosticDimension.SCOPE_DRIFT_DOW.value,
                DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE.value,
                DiagnosticDimension.REGULATORY_ANVISA_CFM.value,
                DiagnosticDimension.VECTOR_COLLAPSE.value,
            ):
                assert len(report_json["dimension_findings"][dim]) >= 1

            panic_resp = client.post("/api/queen/panic")
            assert panic_resp.status_code == 200
            assert (
                panic_resp.json()["circuit_breaker_state"]
                == CircuitBreakerState.OPEN_MANUAL_PANIC.value
            )

            snap_resp = client.get("/api/hive/snapshot")
            assert snap_resp.status_code == 200
            snap_data = snap_resp.json()
            active_after_panic = [
                s
                for s in snap_data["scouts"]
                if s["state"] == ScoutState.ACTIVE_EXTERNAL.value
            ]
            assert len(active_after_panic) == 0
