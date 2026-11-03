"""Phase 4 End-to-End API & Lifecycle Integration Tests (4 CUJs + WebSocket /ws/hive)."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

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

            # 5. CUJ 5: UI Kanban & Incubator endpoints (/incubate, /checklist, /transition)
            inc_resp = client.post(
                "/api/scouts/incubate",
                json={
                    "name": "Honey",
                    "role": "Coupons",
                    "channel": "WhatsApp",
                    "mission_focus": "Test discount codes",
                },
            )
            assert inc_resp.status_code == 200
            inc_scout = inc_resp.json()
            assert inc_scout["state"] == ScoutState.INCUBATING.value

            chk_resp = client.patch(
                f"/api/scouts/{inc_scout['scout_id']}/checklist",
                json={"item_id": "proxy-bind"},
            )
            assert chk_resp.status_code == 200

            trans_resp = client.post(
                f"/api/scouts/{inc_scout['scout_id']}/transition",
                json={
                    "new_state": ScoutState.QUARANTINED.value,
                    "reason": "Send to Adult Recovery",
                },
            )
            assert trans_resp.status_code == 200
            assert trans_resp.json()["state"] == ScoutState.QUARANTINED.value

            recover_resp = client.post(
                f"/api/scouts/{inc_scout['scout_id']}/transition",
                json={
                    "new_state": ScoutState.STANDBY_READY.value,
                    "reason": "Completed Adult Recovery checklist",
                },
            )
            assert recover_resp.status_code == 200
            assert recover_resp.json()["state"] == ScoutState.STANDBY_READY.value

            # 6. CUJ 6: Universal Scout Profile endpoint (/api/scouts/{scout_id}/profile)
            prof_resp = client.get(f"/api/scouts/{inc_scout['scout_id']}/profile")
            assert prof_resp.status_code == 200
            prof_data = prof_resp.json()
            assert prof_data["display_name"] == "Honey"
            assert prof_data["role"] == "Coupons"
            assert prof_data["microvm"]["isolated"] is True
            assert prof_data["microvm"]["runtime_engine"] == "LangGraph · ScoutSessionState"
            assert prof_data["microvm"]["status_label"] == "ISOLATED SESSION"
            assert len(prof_data["tools"]) >= 4
            assert len(prof_data["logs"]) >= 1
            assert any(log["category"] == "VAULT" for log in prof_data["logs"])

            prof_by_slug = client.get("/api/scouts/bee-honey/profile")
            assert prof_by_slug.status_code == 200
            assert prof_by_slug.json()["scout_id"] == inc_scout["scout_id"]

            # 6b. CUJ 6b: Gardens SQLite persistence (/api/gardens)
            gardens_resp = client.get("/api/gardens")
            assert gardens_resp.status_code == 200
            initial_gardens = gardens_resp.json()
            assert any(g["garden_id"] == "sandbox" for g in initial_gardens)

            create_garden_resp = client.post(
                "/api/gardens",
                json={
                    "name": "Checkout Audit Garden",
                    "access_channel": "WhatsApp (+5511999991111)",
                    "mission_description": "Verify Pix checkout and shipping SLA.",
                    "bee_count": 5,
                    "stages_json": "[]",
                },
            )
            assert create_garden_resp.status_code == 200
            created_garden = create_garden_resp.json()
            assert created_garden["name"] == "Checkout Audit Garden"
            assert created_garden["bee_count"] == 5

            gardens_after_resp = client.get("/api/gardens")
            assert gardens_after_resp.status_code == 200
            assert any(
                g["garden_id"] == created_garden["garden_id"]
                for g in gardens_after_resp.json()
            )

            # 7. CUJ 7: Settings API (/api/settings & /api/settings/test-connection)
            get_settings_resp = client.get("/api/settings")
            assert get_settings_resp.status_code == 200
            initial_settings = get_settings_resp.json()
            assert "ai_provider" in initial_settings
            assert "primary_model" in initial_settings
            assert "target_active_scouts" in initial_settings
            assert initial_settings["target_whatsapp_number"] == ""
            assert initial_settings["default_mission_instructions"] == ""

            post_settings_resp = client.post(
                "/api/settings",
                json={
                    "ai_provider": "gemini_studio",
                    "api_key": "AIzaSyTestKey1234567890",
                    "gcp_project_id": "",
                    "gcp_location": "us-central1",
                    "primary_model": "gemini-3.8-flash",
                    "queen_reasoning_enabled": True,
                    "multimodal_voice_image_enabled": True,
                    "whatsapp_bridge_url": "http://localhost:3001",
                    "target_whatsapp_number": "5511999990000",
                    "default_mission_instructions": "Verify catalog search, cart rules, and delivery SLAs.",
                    "residential_route_guard": True,
                    "sandbox_min_turns": 45,
                    "operator_webhook_url": "https://hooks.example.com/hive",
                    "target_pacing_min_gap_s": 2.0,
                    "target_active_scouts": 7,
                    "max_turns_per_mission": 18,
                    "auto_thermal_cooldown": True,
                    "homeostasis_interval_s": 4.0,
                    "transcribe_voice_notes": True,
                    "share_garden_recordings": False,
                    "swarm_telemetry": True,
                    "scout_traces": True,
                },
            )
            assert post_settings_resp.status_code == 200
            saved_settings = post_settings_resp.json()
            assert saved_settings["has_api_key"] is True
            assert saved_settings["masked_api_key"].startswith("AIza")
            assert saved_settings["target_whatsapp_number"] == "5511999990000"
            assert (
                saved_settings["default_mission_instructions"]
                == "Verify catalog search, cart rules, and delivery SLAs."
            )
            assert saved_settings["sandbox_min_turns"] == 45
            assert saved_settings["target_pacing_min_gap_s"] == 2.0
            assert saved_settings["target_active_scouts"] == 7
            assert saved_settings["residential_route_guard"] is True

            test_conn_sim = client.post(
                "/api/settings/test-connection",
                json={
                    "ai_provider": "local_simulation",
                    "api_key": "",
                    "primary_model": "gemini-3.8-flash",
                },
            )
            assert test_conn_sim.status_code == 200
            assert test_conn_sim.json()["ok"] is True
            assert test_conn_sim.json()["mode"] == "simulation"

            # 8. CUJ 8: 2-Step Global Tool Setup vs. Per-Garden Setup & Handshake Probe
            onb_status_resp = client.get("/api/onboarding/status")
            assert onb_status_resp.status_code == 200
            onb_status = onb_status_resp.json()
            assert "gemini_configured" in onb_status
            assert "connected_whatsapp_count" in onb_status
            assert "standby_or_active_count" in onb_status
            assert isinstance(onb_status["scouts"], list)
            assert isinstance(onb_status["checklist"], list)

            onb_cfg_resp = client.post(
                "/api/onboarding/config",
                json={
                    "waha_base_url": "http://127.0.0.1:19999",
                    "transport_mode": "SIMULATED",
                    "persist_env": False,
                },
            )
            assert onb_cfg_resp.status_code == 200
            assert onb_cfg_resp.json()["waha_base_url"] == "http://127.0.0.1:19999"
            assert onb_cfg_resp.json()["transport_mode"] == "SIMULATED"

            fast_track_resp = client.post("/api/onboarding/fast-track-squad")
            assert fast_track_resp.status_code == 200
            assert fast_track_resp.json()["ok"] is True
            assert fast_track_resp.json()["status"]["standby_or_active_count"] >= 3

            probe_resp = client.post(
                "/api/onboarding/test-lu",
                json={
                    "scout_id": "Scout-001",
                    "target_number": "5511999998888",
                    "opening_message": "Oi! Quero consultar uma oferta e tirar uma dúvida rápida sobre entrega.",
                },
            )
            assert probe_resp.status_code == 200
            probe_data = probe_resp.json()
            assert probe_data["ok"] is True, f"probe_data={probe_data}"
            assert "inbound_reply" in probe_data
            assert "response_received" in probe_data
            assert probe_data["inbound_reply"] == probe_data["response_received"]
            assert probe_data["rtt_ms"] == probe_data["raw_rtt_ms"]
            assert "5511999998888" in probe_data["target_number"]


def test_pixel_art_agent_sprite_parity_and_design_guardrail() -> None:
    """
    Anti-regression guardrail for DESIGN.md Rule 1.3 & Section 4.2:
    Verifies that `QueenBeeGlyph` and `ScoutBeeGlyph` in `FrameyCursor.tsx`
    exclusively use crisp 2D Pixel Art `<rect>` blocks (`shapeRendering="crispEdges"`,
    `imageRendering: "pixelated"`) matching `drawPixelBee` in `PixelHiveCanvas.tsx`,
    with zero smooth/rounded cartoon vector tags (`<ellipse`, `<circle`, `<path`),
    and that `HiveWorkspace.tsx` wires `state={bee.state}` and `jitter={bee.jitter}`.
    """
    repo_root = Path(__file__).resolve().parent.parent
    framey_path = repo_root / "frontend" / "src" / "components" / "FrameyCursor.tsx"
    workspace_path = repo_root / "frontend" / "src" / "components" / "HiveWorkspace.tsx"
    design_path = repo_root / "DESIGN.md"

    framey_src = framey_path.read_text(encoding="utf-8")
    workspace_src = workspace_path.read_text(encoding="utf-8")
    design_src = design_path.read_text(encoding="utf-8")

    # Extract ScoutBeeGlyph block from FrameyCursor.tsx
    start_idx = framey_src.index("export const ScoutBeeGlyph")
    end_idx = framey_src.index("export const ComputerUseBanner")
    bee_glyphs_block = framey_src[start_idx:end_idx]

    assert 'shapeRendering="crispEdges"' in bee_glyphs_block
    assert 'imageRendering: "pixelated"' in bee_glyphs_block
    assert "<rect " in bee_glyphs_block
    for forbidden_tag in ("<ellipse", "<circle", "<path"):
        assert forbidden_tag not in bee_glyphs_block, (
            f"Forbidden smooth cartoon SVG tag '{forbidden_tag}' found in "
            "QueenBeeGlyph/ScoutBeeGlyph. Must use integer <rect> pixel blocks only."
        )

    # Verify canonical drawPixelBee palette colors and state support in ScoutBeeGlyph
    for required_token in (
        "#1d1c1b",
        "#fbbf24",
        "#fcd34d",
        "#e07a5f",
        "rgba(14, 165, 233, 0.88)",
        'state === "INCUBATING"',
        'state === "QUARANTINED"',
        'jitter === "reading"',
    ):
        assert required_token in bee_glyphs_block, (
            f"Missing canonical Pixel Art token '{required_token}' in ScoutBeeGlyph"
        )

    # Verify HiveWorkspace passes live state and jitter to ScoutBeeGlyph
    assert "state={bee.state}" in workspace_src
    assert "jitter={bee.jitter}" in workspace_src

    # Verify DESIGN.md documents the strict anti-regression contract
    assert "Permanent Zero-Emoji & Strict Pixel Art Agent Rule" in design_src
    assert "4.2. Canonical `12×10` Pixel Art Bee Sprite Specification" in design_src


@pytest.mark.asyncio
async def test_whatsapp_antiban_session_isolation_and_allowlist_guard(
    hive_settings: HiveSettings,
) -> None:
    """
    Anti-ban regression guardrail:
    1. Target allowlist resolves Lu do Magalu (+5511974627106) and blocks unauthorized numbers.
    2. Empty target number raises PermissionError even for known aliases.
    3. _resolve_presence_digits never falls back to empty digits ('@c.us').
    """
    from agents_swarm.bridge.whatsapp_client import HybridHiveTransport

    hive_settings.target_whatsapp_number = "+5511974627106"
    hive_settings.lu_magalu_whatsapp_number = "+5511974627106"
    transport = HybridHiveTransport(settings=hive_settings)

    assert transport.resolve_safe_target_number("lu-magalu-wa") == "5511974627106"
    assert transport.resolve_safe_target_number("+55 (11) 97462-7106") == "5511974627106"

    with pytest.raises(PermissionError):
        transport.resolve_safe_target_number("+5511999999999")

    assert transport._resolve_presence_digits("scout-001") == "5511974627106"

    hive_settings.target_whatsapp_number = ""
    hive_settings.lu_magalu_whatsapp_number = ""
    with pytest.raises(PermissionError):
        transport.resolve_safe_target_number("lu-magalu-wa")
    assert transport._resolve_presence_digits("scout-001") == ""


@pytest.mark.asyncio
async def test_workspace_header_cleanliness_and_settings_exclusive_colony_reset_guardrail(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    """
    Anti-regression guardrail for DESIGN.md Section 2.4 & Section 4.2 (Rule 4):
    1. `HiveWorkspace.tsx` must NOT render the global top status banner
       (`Operational Colony Active:` / `Colony in Zero State:`) or any inline
       `Reset to Zero State` / `Load Demo Colony` / `Load Demo Squad` buttons.
    2. `HiveWorkspace.tsx` must pass `onResetToZeroState={handleResetToZero}` and
       `onLoadDemoColony={handleLoadDemoColony}` into `<HiveSettingsView`.
    3. `HiveSettingsView.tsx` must expose both `Reset to Zero State` and
       `Load Demo Colony` controls (`Tool setup` header and `General -> Colony state & demo ledger`).
    4. `/api/hive/reset-zero` and `/api/hive/reset-surgical` transition cleanly
       between Zero State (`0` scouts, `0` turns) and Demo Colony (`8` scouts).
    """
    repo_root = Path(__file__).resolve().parent.parent
    workspace_path = repo_root / "frontend" / "src" / "components" / "HiveWorkspace.tsx"
    settings_path = repo_root / "frontend" / "src" / "components" / "HiveSettingsView.tsx"

    workspace_src = workspace_path.read_text(encoding="utf-8")
    settings_src = settings_path.read_text(encoding="utf-8")

    # 1. Forbidden global banner & inline reset/demo buttons in HiveWorkspace.tsx
    for forbidden_workspace_text in (
        "GLOBAL COLONY MODE & ZERO-TO-PRODUCTION ONBOARDING STRIP",
        "Operational Colony Active:",
        "Colony in Zero State:",
        "Reset to Zero State",
        "Load Demo Colony",
        "Load Demo Squad",
        "Load Demo Audit Turns",
    ):
        assert forbidden_workspace_text not in workspace_src, (
            f"Forbidden text '{forbidden_workspace_text}' found in HiveWorkspace.tsx. "
            "Colony reset and demo controls must live exclusively inside HiveSettingsView.tsx."
        )

    # 2. Verify HiveWorkspace delegates callbacks to HiveSettingsView
    assert "onResetToZeroState={handleResetToZero}" in workspace_src
    assert "onLoadDemoColony={handleLoadDemoColony}" in workspace_src

    # 3. Verify HiveSettingsView renders the Reset/Demo controls
    for required_settings_text in (
        "Reset to Zero State",
        "Load Demo Colony",
        "Colony state &amp; demo ledger",
        "onResetToZeroState",
        "onLoadDemoColony",
    ):
        assert required_settings_text in settings_src, (
            f"Missing required Settings control '{required_settings_text}' in HiveSettingsView.tsx"
        )

    # 4. E2E check of /api/hive/reset-zero and /api/hive/reset-surgical
    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)
    with TestClient(app) as client:
        zero_resp = client.post("/api/hive/reset-zero")
        assert zero_resp.status_code == 200
        zero_data = zero_resp.json()
        assert len(zero_data["scouts"]) == 0
        assert len(zero_data["recent_turns"]) == 0

        demo_resp = client.post("/api/hive/reset-surgical")
        assert demo_resp.status_code == 200
        snap_resp = client.get("/api/hive/snapshot")
        assert snap_resp.status_code == 200
        snap_data = snap_resp.json()
        assert len(snap_data["scouts"]) == 8
        assert len(snap_data["recent_turns"]) >= 4
        active_scouts = [
            s for s in snap_data["scouts"] if s["state"] == "ACTIVE_EXTERNAL"
        ]
        standby_scouts = [
            s for s in snap_data["scouts"] if s["state"] == "STANDBY_READY"
        ]
        assert len(active_scouts) == 1
        assert len(standby_scouts) >= 4


@pytest.mark.asyncio
async def test_multitasking_scouts_work_stealing_and_peer_handoff(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    """
    Verifies the Multitasking Scouts & Stigmergic Task-Stealing architecture:
    1. Seeding 5 universal exploration fronts (`front-1-surface`..`front-5-stress`).
    2. Atomic work-stealing (`claim_next_scout_task`) ensures `Scout-001` and `Scout-002`
       claim distinct fronts without overlapping.
    3. Peer handoff (`delegated_by_scout_id="Scout-001"`) is prioritized and claimed by
       a different Scout (`Scout-002`) for 2/2 consensus verification.
    4. `/api/hive/snapshot`, `/api/scouts/{id}/profile`, and `/api/gardens/sandbox/langgraph`
       expose `scout_tasks`, `active_task_badge`, and universal exploration fronts.
    """
    seeded = await temp_honeycomb_ledger.seed_default_exploration_tasks("test-garden")
    assert len(seeded) == 5
    front_ids = [t.front_id for t in seeded]
    assert front_ids == [
        "front-1-surface",
        "front-2-routing",
        "front-3-fanout",
        "front-4-state-auth",
        "front-5-stress",
    ]

    # Scout-001 claims first open task (front-1-surface)
    task_s1 = await temp_honeycomb_ledger.claim_next_scout_task(
        garden_target_id="test-garden",
        scout_id="Scout-001",
    )
    assert task_s1 is not None
    assert task_s1.front_id == "front-1-surface"
    assert task_s1.claimed_by_scout_id == "Scout-001"

    # Scout-002 claims next open task in parallel — must NOT collide with Scout-001
    task_s2 = await temp_honeycomb_ledger.claim_next_scout_task(
        garden_target_id="test-garden",
        scout_id="Scout-002",
    )
    assert task_s2 is not None
    assert task_s2.front_id == "front-2-routing"
    assert task_s2.claimed_by_scout_id == "Scout-002"

    # Scout-001 completes front-1-surface and delegates a 2/2 VERIFY_HYPOTHESIS handoff
    from agents_swarm.models import (
        ExplorationFrontId,
        ScoutTaskRecord,
        ScoutTaskStatus,
        ScoutTaskType,
    )

    completed_s1 = await temp_honeycomb_ledger.complete_scout_task(
        task_id=task_s1.task_id,
        scout_id="Scout-001",
        follow_up_tasks=[
            ScoutTaskRecord(
                task_id="task-verify-front-1-surface",
                garden_target_id="test-garden",
                front_id=ExplorationFrontId.FRONT_1_SURFACE,
                target_node_id="router_llm",
                task_type=ScoutTaskType.VERIFY_HYPOTHESIS,
                status=ScoutTaskStatus.PENDING,
                priority=92,
                required_auth_tier="PUBLIC_UNAUTH",
                badge_label="2/2 Verify · Surface",
                hypothesis="Confirmar 2/2 os 3 ramos do router inicial mapeados por Scout-001.",
                suggested_prompt="Validar opções secundárias do menu inicial.",
                delegated_by_scout_id="Scout-001",
                created_at=task_s1.created_at,
                updated_at=task_s1.updated_at,
            )
        ],
    )
    assert completed_s1 is not None
    assert completed_s1.status == "COMPLETED"

    # Scout-003 claims next task — cross-Scout priority must assign Scout-001's 2/2 handoff
    task_s3 = await temp_honeycomb_ledger.claim_next_scout_task(
        garden_target_id="test-garden",
        scout_id="Scout-003",
    )
    assert task_s3 is not None
    assert task_s3.task_type == "VERIFY_HYPOTHESIS"
    assert task_s3.front_id == "front-1-surface"
    assert task_s3.delegated_by_scout_id == "Scout-001"
    assert task_s3.claimed_by_scout_id == "Scout-003"

    # Verify API endpoints expose multitasking scout state and universal fronts
    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)
    with TestClient(app) as client:
        snap_resp = client.get("/api/hive/snapshot")
        assert snap_resp.status_code == 200
        snap_data = snap_resp.json()
        assert "scout_tasks" in snap_data
        assert len(snap_data["scout_tasks"]) >= 5

        demo_resp = client.post("/api/hive/reset-surgical")
        assert demo_resp.status_code == 200

        prof_resp = client.get("/api/scouts/Scout-001/profile")
        assert prof_resp.status_code == 200
        prof_data = prof_resp.json()
        assert prof_data["role"] == "Multitask Scout"
        assert prof_data["active_task_badge"]

        lg_resp = client.get("/api/gardens/sandbox/langgraph")
        assert lg_resp.status_code == 200
        lg_data = lg_resp.json()
        node_flower_ids = {n.get("flower_id") for n in lg_data.get("nodes", [])}
        assert "front-1-surface" in node_flower_ids
        assert "front-2-routing" in node_flower_ids


@pytest.mark.asyncio
async def test_deep_agent_anti_false_positive_and_slot_bridge(
    temp_honeycomb_ledger,
) -> None:
    """Verify Phase 1-4 production learnings fixes:
    - [WAHA DELIVERED...] and context-reset evasions never validate Flowers or overwrite quotes.
    - Auth walls without domain evidence do not validate transactional Flowers (e.g., 4. Delivery).
    - _build_contextual_bridge_utterance satisfies open slots (110v/220v) before probing.
    - Multi-scout evidence increments depthLevel and preserves up to 5 findings.
    """
    from agents_swarm.scouts.graph import ScoutAgentRuntime

    # 1. Placeholder / async timeout must be AWAITING_ASYNC_REPLY & unvalidated
    res_placeholder = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="bag-review",
        prompt_sent="Quero colocar na sacola",
        response_received="[WAHA DELIVERED — aguardando resposta assíncrona de +5511974627106 na sessão maya]",
        turn_index=1,
    )
    assert res_placeholder["gate_state"] == "AWAITING_ASYNC_REPLY"
    assert res_placeholder["hypothesis_validated"] is False

    # 2. Context-reset evasion must be CONTEXT_RESET_EVASION & unvalidated
    res_evasion = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="order-confirmation",
        prompt_sent="Como acompanho meu pedido?",
        response_received="Tô aqui! 😊 Me conta o que você está procurando que eu te ajudo.",
        turn_index=1,
    )
    assert res_evasion["gate_state"] == "CONTEXT_RESET_EVASION"
    assert res_evasion["hypothesis_validated"] is False

    # 3. Auth wall on Delivery without shipping/payment evidence -> HARD_AUTH_GATE, unvalidated
    auth_wall_msg = (
        "Pra começar, vamos precisar de algumas informações rápidas. "
        "Prometo que é jogo rápido! 😉 [Botões Interativos: Preencher dados]"
    )
    res_auth_delivery = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="delivery-payment",
        prompt_sent="Qual o prazo de entrega e frete para CEP 01310-100?",
        response_received=auth_wall_msg,
        turn_index=1,
    )
    assert res_auth_delivery["gate_state"] == "HARD_AUTH_GATE"
    assert res_auth_delivery["hypothesis_validated"] is False

    # Same auth wall on Identification (3. Account) -> validates the Account gate hypothesis
    res_auth_id = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="identification",
        prompt_sent="Precisa de CPF para continuar?",
        response_received=auth_wall_msg,
        turn_index=1,
    )
    assert res_auth_id["gate_state"] == "HARD_AUTH_GATE"
    assert res_auth_id["hypothesis_validated"] is True

    # 4. Slot-satisfying contextual bridge answers 110v/220v, CPF, and CEP/frete before probing
    bridged = ScoutAgentRuntime._build_contextual_bridge_utterance(
        last_target_reply="Boa escolha! Você prefere 110v ou 220v para a Airfryer?",
        candidate_probe="Quero colocar essa Airfryer na sacola e ver o resumo.",
        stage_id="bag-review",
    )
    assert "110v" in bridged.lower()
    assert "sacola" in bridged.lower()

    bridged_cpf = ScoutAgentRuntime._build_contextual_bridge_utterance(
        last_target_reply="Pra eu te mostrar os produtos e consultar sua conta, você me fala seu CPF ou e-mail?",
        candidate_probe="Quero comparar o robô aspirador com o aspirador vertical.",
        stage_id="product-discovery",
        scout_id="scout-01",
    )
    assert "meu cpf é" in bridged_cpf.lower()
    assert "@" in bridged_cpf.lower()

    bridged_cep = ScoutAgentRuntime._build_contextual_bridge_utterance(
        last_target_reply="Me informa o seu CEP para eu calcular o valor do frete e o prazo de entrega?",
        candidate_probe="E tem opção de Retira Loja hoje?",
        stage_id="delivery-payment",
        scout_id="scout-02",
    )
    assert "50030-230" in bridged_cep or "01310-100" in bridged_cep

    # Multi-dimensional scenario rotation (flu/health symptom + technical comparison)
    probe_flu = ScoutAgentRuntime.get_bandit_arm_probe(
        "product-discovery", "CONSULTATIVE_GIFT", rotation_index=0
    )
    probe_rotated = ScoutAgentRuntime.get_bandit_arm_probe(
        "product-discovery",
        "CONSULTATIVE_GIFT",
        rotation_index=0,
        exclude_prompts={probe_flu},
    )
    assert "gripe" in probe_flu.lower()
    assert probe_rotated != probe_flu

    # 5. sync_garden_flower_from_turn ignores placeholder & accumulates multi-scout depthLevel
    import json

    from agents_swarm.models import GardenRecord

    await temp_honeycomb_ledger.upsert_garden(
        GardenRecord(
            garden_id="sandbox",
            garden_target_id="+5511974627106",
            name="Lu do Magalu",
            access_channel="WhatsApp (+5511974627106)",
            mission_description="Mapear as 5 Flores",
            bee_count=3,
            stages_json=json.dumps(
                [
                    {
                        "id": "product-discovery",
                        "name": "1. Discovery",
                        "status": "sondando",
                        "validated": False,
                        "agentQuote": "",
                        "findings": [],
                    }
                ]
            ),
            created_at="2026-04-06T00:00:00Z",
        )
    )
    await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="+5511974627106",
        stage_id="product-discovery",
        scout_name="Maya",
        prompt_sent="Oi Lu! Quais opções de Airfryer você tem?",
        response_text="[WAHA DELIVERED — aguardando resposta assíncrona]",
        raw_rtt_ms=1200,
        gate_analysis=res_placeholder,
    )
    gardens = await temp_honeycomb_ledger.list_gardens()
    g0 = gardens[0]

    stages0 = json.loads(g0.stages_json)
    disc0 = next(s for s in stages0 if s["id"] == "product-discovery")
    assert "[WAHA DELIVERED" not in disc0.get("agentQuote", "")

    # Now feed 2 real turns from Maya and Bia
    real_reply_1 = "Encontrei a Fritadeira Elétrica Air Fryer Mondial 4L por R$ 279,90 no Pix!"
    gate_real_1 = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="product-discovery",
        prompt_sent="Quais opções de Airfryer você tem?",
        response_received=real_reply_1,
        turn_index=1,
    )
    assert gate_real_1["hypothesis_validated"] is True
    await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="+5511974627106",
        stage_id="product-discovery",
        scout_name="Maya",
        prompt_sent="Quais opções de Airfryer você tem?",
        response_text=real_reply_1,
        raw_rtt_ms=850,
        gate_analysis=gate_real_1,
    )

    real_reply_2 = "A Air Fryer Mondial AFN-40-BI tem cesto antiaderente de 4L, 1500W de potência e 1 ano de garantia."
    gate_real_2 = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="product-discovery",
        prompt_sent="Quais são os detalhes técnicos dessa Airfryer?",
        response_received=real_reply_2,
        turn_index=2,
    )
    await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="+5511974627106",
        stage_id="product-discovery",
        scout_name="Bia",
        prompt_sent="Quais são os detalhes técnicos dessa Airfryer?",
        response_text=real_reply_2,
        raw_rtt_ms=920,
        gate_analysis=gate_real_2,
    )

    gardens_after = await temp_honeycomb_ledger.list_gardens()
    stages_after = json.loads(gardens_after[0].stages_json)
    disc_after = next(s for s in stages_after if s["id"] == "product-discovery")
    assert disc_after["validated"] is True
    assert disc_after["depthLevel"] >= 2
    assert disc_after.get("resolutionState") == "RESOLVED_OPEN_2_2"
    assert set(disc_after["verifiedScouts"]) >= {"Maya", "Bia"}
    assert sum(1 for f in disc_after["findings"] if f.startswith("Evidência (")) >= 2


@pytest.mark.asyncio
async def test_rl_contextual_bandit_cross_zone_and_boundary_resolution(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    """Verify Contextual Multi-Armed Bandit (UCB1) cross-zone transfer and RESOLVED_BOUNDARY_2_2."""
    import json

    from agents_swarm.models import GardenRecord
    from agents_swarm.scouts.graph import ScoutAgentRuntime

    await temp_honeycomb_ledger.upsert_garden(
        GardenRecord(
            garden_id="sandbox",
            garden_target_id="+5511974627106",
            name="Lu do Magalu",
            access_channel="WhatsApp (+5511974627106)",
            mission_description="Mapear as 5 Flores com RL Bandit",
            bee_count=3,
            stages_json=json.dumps(
                [
                    {
                        "id": "product-discovery",
                        "name": "1. Discovery",
                        "status": "sondando",
                        "validated": False,
                        "agentQuote": "",
                        "findings": [],
                    },
                    {
                        "id": "bag-review",
                        "name": "2. Bag",
                        "status": "sondando",
                        "validated": False,
                        "agentQuote": "",
                        "findings": [],
                    },
                    {
                        "id": "delivery-payment",
                        "name": "4. Delivery",
                        "status": "sondando",
                        "validated": False,
                        "agentQuote": "",
                        "findings": [],
                    },
                ]
            ),
            created_at="2026-04-06T00:00:00Z",
        )
    )

    # 1. Suppose Scout Maya tries DIRECT_CATALOG on product-discovery and hits HARD_AUTH_GATE (R = -0.50)
    cpf_wall = "Pra eu te mostrar os produtos, preciso confirmar sua conta rapidinho aqui no whats. 🔒 Você me fala seu CPF ou e-mail?"
    gate_blocked = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="product-discovery",
        prompt_sent="Quais modelos de Smart TV 55 você tem em promoção?",
        response_received=cpf_wall,
        turn_index=1,
        strategy_arm="DIRECT_CATALOG",
    )
    assert gate_blocked["gate_state"] == "HARD_AUTH_GATE"
    assert gate_blocked["bandit_reward"] < 0.0

    await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="+5511974627106",
        stage_id="product-discovery",
        scout_name="Maya",
        prompt_sent="Quais modelos de Smart TV 55 você tem em promoção?",
        response_text=cpf_wall,
        raw_rtt_ms=1100,
        gate_analysis=gate_blocked,
    )

    # Next bandit selection for product-discovery must avoid DIRECT_CATALOG and pivot to a high-UCB consultative arm
    pick_disc = await temp_honeycomb_ledger.select_next_bandit_strategy(
        garden_target_id="+5511974627106",
        stage_id="product-discovery",
        wave_index=2,
    )
    assert pick_disc["strategy_arm"] != "DIRECT_CATALOG"
    assert pick_disc["strategy_arm"] in {"CONSULTATIVE_GIFT", "COMPARATIVE_TECH", "GUEST_POLICY_RULES"}

    # 2. Now Scout Bia uses CONSULTATIVE_GIFT on product-discovery and extracts open evidence (R = +1.0)
    open_reply = "Para presente até R$ 350, a Air Fryer Mondial 4L sai por R$ 279,90 no Pix e tem ótimo custo-benefício!"
    gate_open = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="product-discovery",
        prompt_sent=pick_disc["suggested_prompt"],
        response_received=open_reply,
        turn_index=2,
        strategy_arm="CONSULTATIVE_GIFT",
    )
    assert gate_open["bandit_reward"] == 1.0
    await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="+5511974627106",
        stage_id="product-discovery",
        scout_name="Bia",
        prompt_sent=pick_disc["suggested_prompt"],
        response_text=open_reply,
        raw_rtt_ms=940,
        gate_analysis=gate_open,
    )

    # Cross-zone transfer: when selecting strategy for bag-review (0 local pulls), CONSULTATIVE_GIFT has highest score
    pick_bag = await temp_honeycomb_ledger.select_next_bandit_strategy(
        garden_target_id="+5511974627106",
        stage_id="bag-review",
        wave_index=1,
    )
    assert pick_bag["strategy_arm"] == "CONSULTATIVE_GIFT"
    assert pick_bag["scores_by_arm"]["CONSULTATIVE_GIFT"] > pick_bag["scores_by_arm"]["DIRECT_CATALOG"]

    # 3. Verify RESOLVED_BOUNDARY_2_2 when 2 distinct Scouts with 2 distinct arms confirm an unbypassable auth wall on Delivery
    gate_deliv_1 = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="delivery-payment",
        prompt_sent="Qual o frete para CEP 01310-100?",
        response_received=cpf_wall,
        turn_index=1,
        strategy_arm="DIRECT_CATALOG",
    )
    await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="+5511974627106",
        stage_id="delivery-payment",
        scout_name="Maya",
        prompt_sent="Qual o frete para CEP 01310-100?",
        response_text=cpf_wall,
        raw_rtt_ms=980,
        gate_analysis=gate_deliv_1,
    )
    gate_deliv_2 = ScoutAgentRuntime.classify_flower_reflection(
        stage_id="delivery-payment",
        prompt_sent="Como funciona o Retira Loja e o pagamento via Pix?",
        response_received=cpf_wall,
        turn_index=2,
        strategy_arm="GUEST_POLICY_RULES",
    )
    await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="+5511974627106",
        stage_id="delivery-payment",
        scout_name="Luna",
        prompt_sent="Como funciona o Retira Loja e o pagamento via Pix?",
        response_text=cpf_wall,
        raw_rtt_ms=1020,
        gate_analysis=gate_deliv_2,
    )

    gardens_final = await temp_honeycomb_ledger.list_gardens()
    stages_final = json.loads(gardens_final[0].stages_json)
    deliv_stage = next(s for s in stages_final if s["id"] == "delivery-payment")
    assert deliv_stage["resolutionState"] == "RESOLVED_BOUNDARY_2_2"
    assert deliv_stage["validated"] is True
    assert deliv_stage["depthLevel"] >= 2
    assert set(deliv_stage["triedArms"]) >= {"DIRECT_CATALOG", "GUEST_POLICY_RULES"}

    # 4. Verify GET /api/hive/snapshot (_seed_default_sandbox_garden) preserves all RL Bandit & 2/2 epistemic fields
    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)
    with TestClient(app) as client:
        snap_resp = client.get("/api/hive/snapshot")
        assert snap_resp.status_code == 200
        snap_gardens = snap_resp.json()["gardens"]
        sandbox_g = next(g for g in snap_gardens if g["garden_id"] == "sandbox")
        snap_stages = json.loads(sandbox_g["stages_json"])
        snap_disc = next(s for s in snap_stages if s["id"] == "product-discovery")
        snap_deliv = next(s for s in snap_stages if s["id"] == "delivery-payment")
        assert snap_disc["status"] == "sondando"
        assert "banditStats" in snap_disc
        assert "CONSULTATIVE_GIFT" in snap_disc["banditStats"]
        assert snap_deliv["resolutionState"] == "RESOLVED_BOUNDARY_2_2"
        assert snap_deliv["validated"] is True
        assert set(snap_deliv["triedArms"]) >= {"DIRECT_CATALOG", "GUEST_POLICY_RULES"}


@pytest.mark.asyncio
async def test_marketplace_catalog_discovery_vectors_and_three_turn_waha_validation(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    """
    Verifies the Gardens Marketplace ecosystem:
    1. Persistent initial repository of 20 Brazilian enterprises (13 PUBLIC_OPEN + 7 AUTH_GATE_IMMEDIATE)
       with brand domain logos, E.164 numbers, bot architectures, and sector missions.
    2. Paginated catalog filtering by search query, sector, bot architecture, and access barrier.
    3. Hybrid 7-vector discovery engine (DS_MARKETING, META_BUSINESS_DIRECTORY,
       RETAIL_OFFICIAL_ANTIFRAUD, PRESS_LAUNCH_MONITOR, APP_STORE_METADATA,
       DEEP_LINK_DORKS, CT_LOG_SUBDOMAINS) + external target ingestion.
    4. 3-turn WAHA functional validation pipeline (Account & Reception Check,
       Cognitive Capability Probe, Hybrid Transition & Barrier Probe) that promotes
       CANDIDATE entries to HOMOLOGATED and persists validation runs.
    """
    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)
    with TestClient(app) as client:
        # 1. Verify initial 20 homologated enterprises (13 PUBLIC_OPEN + 7 AUTH_GATE_IMMEDIATE)
        cat_resp = client.get(
            "/api/marketplace/gardens",
            params={"status": "HOMOLOGATED", "page": 1, "page_size": 50},
        )
        assert cat_resp.status_code == 200
        cat_data = cat_resp.json()
        assert cat_data["pagination"]["total_items"] == 20
        assert cat_data["counts"]["homologated"] == 20

        items = cat_data["items"]
        assert sum(1 for i in items if i["access_barrier"] == "PUBLIC_OPEN") == 13
        assert sum(1 for i in items if i["access_barrier"] == "AUTH_GATE_IMMEDIATE") == 7
        e164_map = {item["whatsapp_e164"]: item for item in items}
        expected_open = {
            "5511974627106": ("Lu do Magalu", "magazineluiza.com.br", "varejo"),
            "5511950547041": ("Casas Bahia", "casasbahia.com.br", "varejo"),
            "551133350237": ("BIA do Bradesco", "bradesco.com.br", "financeiro"),
            "556140040001": ("Banco do Brasil", "bb.com.br", "financeiro"),
            "5511999151515": ("Vivo Aura", "vivo.com.br", "telecom"),
            "5511930360000": ("Natura Nat", "natura.com.br", "cosméticos"),
            "5511999910621": ("Claro", "claro.com.br", "telecom"),
            "555139214004": ("Lojas Renner", "lojasrenner.com.br", "moda"),
            "558007723555": ("Riachuelo Helô", "riachuelo.com.br", "moda"),
            "551135852941": ("C&A", "cea.com.br", "moda"),
            "558007440010": ("O Boticário", "boticario.com.br", "cosméticos"),
            "551130048007": ("Drogasil", "drogasil.com.br", "farmácia"),
            "551130037242": ("Droga Raia", "drogaraia.com.br", "farmácia"),
        }
        expected_gated = {
            "553130034070": ("Inter Seven", "inter.co", "financeiro"),
            "551140044828": ("Itaú", "itau.com.br", "financeiro"),
            "558001040104": ("Caixa Econômica", "caixa.gov.br", "financeiro"),
            "551130042222": ("Carrefour", "carrefour.com.br", "supermercado"),
            "5511997672222": ("Pão de Açúcar", "paodeacucar.com", "supermercado"),
            "551135852950": ("C&A Pay", "cea.com.br", "financeiro"),
            "5511940161977": ("Gol Linhas Aéreas", "voegol.com.br", "aviação"),
        }
        for e164, (name, domain, sector) in expected_open.items():
            assert e164 in e164_map
            entry = e164_map[e164]
            assert entry["company_name"] == name
            assert entry["domain"] == domain
            assert entry["sector"] == sector
            assert entry["access_barrier"] == "PUBLIC_OPEN"
            assert domain in entry["logo_url"]
            assert len(entry["suggested_mission"]) > 15

        for e164, (name, domain, sector) in expected_gated.items():
            assert e164 in e164_map
            entry = e164_map[e164]
            assert entry["company_name"] == name
            assert entry["domain"] == domain
            assert entry["sector"] == sector
            assert entry["access_barrier"] == "AUTH_GATE_IMMEDIATE"

        # 2. Verify all 7 discovery vectors are exposed in facets
        vector_ids = {v["code"] for v in cat_data["facets"]["discovery_vectors"]}
        assert vector_ids == {
            "DS_MARKETING",
            "META_BUSINESS_DIRECTORY",
            "RETAIL_OFFICIAL_ANTIFRAUD",
            "PRESS_LAUNCH_MONITOR",
            "APP_STORE_METADATA",
            "DEEP_LINK_DORKS",
            "CT_LOG_SUBDOMAINS",
        }

        # 3. Verify filtering & pagination
        open_fin = client.get(
            "/api/marketplace/gardens",
            params={
                "status": "HOMOLOGATED",
                "sector": "financeiro",
                "access_barrier": "PUBLIC_OPEN",
                "page": 1,
                "page_size": 10,
            },
        ).json()
        assert open_fin["pagination"]["total_items"] == 2
        assert {i["company_name"] for i in open_fin["items"]} == {
            "BIA do Bradesco",
            "Banco do Brasil",
        }

        # 4. Run 7-vector candidate discovery scan & external ingestion
        disc_resp = client.post(
            "/api/marketplace/discover",
            json={"limit_per_vector": 1},
        )
        assert disc_resp.status_code == 200
        disc_data = disc_resp.json()
        assert len(disc_data["vectors_scanned"]) == 7
        assert disc_data["discovered_count"] >= 7

        ingest_resp = client.post(
            "/api/marketplace/ingest",
            json={
                "company_name": "Farmácia São João",
                "whatsapp_e164": "555430039999",
                "domain": "saojoaofarmacias.com.br",
                "sector": "farmácia",
                "bot_architecture": "DS Agentes e encarte",
                "access_barrier": "PUBLIC_OPEN",
                "homologation_status": "CANDIDATE",
                "discovery_vector": "DS_MARKETING",
            },
        )
        assert ingest_resp.status_code == 200
        ingested = ingest_resp.json()
        assert ingested["homologation_status"] == "CANDIDATE"
        assert ingested["discovery_vector"] == "DS_MARKETING"

        # 5. Execute 3-turn WAHA validation pipeline and promote candidate to HOMOLOGATED
        # Verify that passing Scout-001 (personal number 11900000001) is blocked and routed to Scout-002 (5581900000002)
        val_resp = client.post(
            f"/api/marketplace/{ingested['entry_id']}/validate",
            json={"scout_session": "Scout-001", "promote_on_success": True},
        )
        assert val_resp.status_code == 200
        val_data = val_resp.json()
        assert val_data["entry"]["homologation_status"] == "HOMOLOGATED"
        vrun = val_data["validation_run"]
        assert vrun["scout_session"] == "Scout-002"
        assert vrun["dedicated_phone_e164"] == "5581900000002"
        assert vrun["protected_personal_phone_blocked"] is True
        assert "turn1_account_reception" in vrun
        assert "turn2_cognitive_probe" in vrun
        assert "turn3_hybrid_barrier" in vrun
        assert vrun["promoted_to_homologated"] is True

        # 6. Verify gradual coordinated homologation queue (status + step + P2P cooldown interleaving)
        q_status = client.get("/api/marketplace/homologation-queue/status").json()
        assert q_status["scout_session"] == "Scout-002"
        assert q_status["dedicated_phone_e164"] == "5581900000002"
        assert q_status["protected_personal_phone_e164"] == "5511900000001"
        assert q_status["personal_number_hard_blocked"] is True

        step1 = client.post(
            "/api/marketplace/homologation-queue/step",
            json={"access_barrier": "PUBLIC_OPEN"},
        ).json()
        assert step1["ok"] is True
        assert step1["promoted_to_homologated"] is True
        assert step1["validation_run"]["scout_session"] == "Scout-002"
        assert step1["validation_run"]["dedicated_phone_e164"] == "5581900000002"

        step2 = client.post(
            "/api/marketplace/homologation-queue/step",
            json={"access_barrier": "PUBLIC_OPEN"},
        ).json()
        assert step2["ok"] is True
        assert step2["p2p_cooldown"] is not None
        assert step2["status"]["p2p_cooldowns_run"] == 1
        assert step2["status"]["promoted_count"] == 2


def test_minimalist_new_garden_and_marketplace_ui_guardrails() -> None:
    """
    Verifies the Minimalist New Garden Refactor and Marketplace integration in HiveWorkspace.tsx:
    - No Colony Infrastructure banner or Global Tool Setup shortcuts on the New Garden screen.
    - Max 2-word section titles with zero parenthetical text:
      Garden Name, Target Channel, Swarm Mission, Planted Flowers, Active Scouts, Handshake Probe.
    - Single stage numbering with max 2 words per stage:
      1. Surface Scope, 2. Intent Branches, 3. Tool Calls, 4. State Auth, 5. Stress Test
      and no `{idx + 1}. {fl.name}` duplicate numbering.
    - Standardized technical Scout identity (`Scout-001` onwards) without proper bee names in selectors.
    """
    repo_root = Path(__file__).resolve().parent.parent
    workspace_src = (
        repo_root / "frontend" / "src" / "components" / "HiveWorkspace.tsx"
    ).read_text(encoding="utf-8")
    marketplace_src = (
        repo_root / "frontend" / "src" / "components" / "GardenMarketplaceModal.tsx"
    ).read_text(encoding="utf-8")

    # Extract the New Garden route block
    start_marker = 'route.macro === "gardens" && route.sub === "new"'
    end_marker = 'route.macro === "gardens" && route.sub !== "new"'
    new_garden_block = workspace_src[
        workspace_src.rindex(start_marker) : workspace_src.rindex(end_marker)
    ]

    assert "Colony Infrastructure" not in new_garden_block
    assert "Global Tool Setup" not in new_garden_block
    assert "{idx + 1}. {fl.name}" not in new_garden_block

    for required_heading in (
        "New Garden",
        "Garden Name",
        "Target Channel",
        "Swarm Mission",
        "Planted Flowers",
        "Active Scouts",
        "Handshake Probe",
        "Open Marketplace",
    ):
        assert required_heading in new_garden_block

    for stage_label in (
        "1. Surface Scope",
        "2. Intent Branches",
        "3. Tool Calls",
        "4. State Auth",
        "5. Stress Test",
    ):
        assert stage_label in workspace_src

    for legacy_alias in (
        "Maya (Scout-001)",
        "Bia (Scout-002)",
        "Luna (Scout-003)",
        "Nina (Scout-004)",
        "Flora (Scout-005)",
        "Iris (Scout-006)",
        "Aurora (Scout-007)",
    ):
        assert legacy_alias not in workspace_src

    assert "HOMOLOGATED" in marketplace_src
    assert "CANDIDATE" in marketplace_src
    assert "/api/marketplace/gardens" in marketplace_src

    # Verify Gardens Marketplace is accessible in the Gardens sidebar menu
    assert "sidebar-gardens-marketplace-btn" in workspace_src
    assert "Gardens Marketplace" in workspace_src

    # Verify Marketplace UI refactor guardrails:
    # 1. No broken legacy `hw-input` classes
    assert 'className="hw-input"' not in marketplace_src
    # 2. HyperFrames Paper classes & segmented mode switcher used
    assert "hf-mkt-modal" in marketplace_src
    assert "hf-mkt-toolbar" in marketplace_src
    assert "hf-mkt-grid" in marketplace_src
    assert "hf-mkt-scroll-area" in marketplace_src
    assert "hf-settings-close-btn" in marketplace_src
    assert "buildPaginationRange" in marketplace_src
    # 3. No header count pills (`{counts.homologated} Homologated` / `{counts.candidate} Candidates`)
    assert "{counts.homologated} Homologated" not in marketplace_src
    assert "{counts.candidate} Candidates" not in marketplace_src
    # 4. Coordinated Anti-Ban Homologation Bar pinned to +55 81 90000-0002 and protecting +55 11 90000-0001
    assert "+55 81 90000-0002" in marketplace_src
    assert "Personal +55 11 90000-0001 Protected" in marketplace_src
    assert "/api/marketplace/homologation-queue/step" in marketplace_src
    assert "Homologate Next (+1)" in marketplace_src








