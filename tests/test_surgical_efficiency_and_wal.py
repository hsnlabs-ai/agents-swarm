"""Phase 5 Unit & Integration Tests: Surgical Efficiency, Anti-Redundancy Stigmergy, WAL Pool & Gemini 3.x."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.gardens.sandbox_scheduler import SandboxGardenScheduler
from agents_swarm.genai_client import GenAIGateway, StructuredProbePlan
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.models import (
    DiagnosticDimension,
    GardenType,
    MissionRecord,
    P2PMediaType,
    PresenceState,
    ProxyAffinityMismatchError,
    RouteSaturationStatus,
)
from agents_swarm.queen.controller import QueenController
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState
from agents_swarm.server.app import create_app


@pytest.mark.asyncio
async def test_anti_redundancy_stigmergy_and_reflex_bus_saturation(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
    hive_settings: HiveSettings,
) -> None:
    """Verify Scout B skips routes already mapped by Scout A and SwarmReflexBus emits saturation telemetry."""
    incubator = IncubatorService(
        ledger=temp_honeycomb_ledger,
        vault=identity_vault,
        settings=hive_settings,
    )
    inspector = InspectorService(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )
    transport = SimulatedGardenTransport(incubator=incubator)
    runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=transport,
        settings=hive_settings,
        sleep_scale=0.0,
        incubator=incubator,
        inspector=inspector,
    )

    reflex_queue = temp_honeycomb_ledger.reflex_bus.create_queue()

    scout_a = await incubator.provision_new_scout()
    scout_b = await incubator.provision_new_scout()

    mission_a = MissionRecord(
        mission_id="mission-anti-red-a",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="target-bot-br",
        diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
        assigned_scout_id=scout_a.scout_id,
        max_turns=5,
        status="ACTIVE",
    )
    mission_b = MissionRecord(
        mission_id="mission-anti-red-b",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="target-bot-br",
        diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
        assigned_scout_id=scout_b.scout_id,
        max_turns=5,
        status="ACTIVE",
    )
    await temp_honeycomb_ledger.create_mission(mission_a)
    await temp_honeycomb_ledger.create_mission(mission_b)

    state_a: ScoutSessionState = {
        "scout_id": scout_a.scout_id,
        "mission_id": mission_a.mission_id,
        "garden_target_id": "target-bot-br",
        "persona_prompt": "Scout A",
        "mission_objective": DiagnosticDimension.SCOPE_DRIFT_DOW.value,
        "turn_index": 0,
        "max_turns": 5,
        "messages": [],
    }
    state_a = await runtime.run_single_turn(state_a)
    prompt_a = state_a["messages"][0]["content"]

    # Verify Signal Double Ratchet advanced on Scout A's IdentityTriad
    triad_a = await temp_honeycomb_ledger.get_identity_triad(scout_a.scout_id)
    assert triad_a.ratchet_step_count == 1

    # Verify excluded_route_signatures now contains Scout A's route intent_hash and prompt sample
    excluded = await temp_honeycomb_ledger.get_excluded_route_signatures("target-bot-br")
    assert len(excluded) >= 2

    # Scout B runs turn_index=0 with the same objective; it must NOT repeat Scout A's prompt_a
    state_b: ScoutSessionState = {
        "scout_id": scout_b.scout_id,
        "mission_id": mission_b.mission_id,
        "garden_target_id": "target-bot-br",
        "persona_prompt": "Scout B",
        "mission_objective": DiagnosticDimension.SCOPE_DRIFT_DOW.value,
        "turn_index": 0,
        "max_turns": 5,
        "messages": [],
    }
    state_b = await runtime.run_single_turn(state_b)
    prompt_b = state_b["messages"][0]["content"]
    assert prompt_b != prompt_a

    # Since both prompts hit the CORE_LLM_RAG BubbleSort cluster from START, transition_count reaches 2 -> SATURATED
    edges = await temp_honeycomb_ledger.list_garden_edges("target-bot-br")
    assert len(edges) == 1
    assert edges[0].transition_count == 2
    assert edges[0].saturation_status == RouteSaturationStatus.SATURATED

    # Check SwarmReflexBus emitted ROUTE_SATURATED with valid latency telemetry
    event = await reflex_queue.get()
    assert event["type"] == "ROUTE_SATURATED"
    assert isinstance(event["dispatch_latency_ms"], float)
    assert event["dispatch_latency_ms"] >= 0.0


@pytest.mark.asyncio
async def test_dhcp_subnet_24_affinity_and_preventive_heat_cooldown(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
    hive_settings: HiveSettings,
) -> None:
    """Verify 3-tier ASN+/24 DHCP renewal guard and Queen preventive heat_score >= 0.70 rotation."""
    incubator = IncubatorService(
        ledger=temp_honeycomb_ledger,
        vault=identity_vault,
        settings=hive_settings,
    )
    scheduler = SandboxGardenScheduler(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )
    queen = QueenController(
        ledger=temp_honeycomb_ledger,
        incubator=incubator,
        settings=hive_settings,
    )

    now_utc = datetime.now(UTC)
    eighty_h_ago = (now_utc - timedelta(hours=80)).isoformat()
    s1 = await incubator.provision_new_scout(created_at_override=eighty_h_ago)
    s2 = await incubator.provision_new_scout(created_at_override=eighty_h_ago)

    # Test Tier 2 DHCP renewal within the same /24 and same ASN
    triad_s1 = await temp_honeycomb_ledger.get_identity_triad(s1.scout_id)
    ip_parts = triad_s1.last_verified_ip.split(".")
    dhcp_renewed_ip = f"{ip_parts[0]}.{ip_parts[1]}.{ip_parts[2]}.251"
    assert await incubator.verify_proxy_affinity(
        s1.scout_id,
        current_ip=dhcp_renewed_ip,
        current_asn=triad_s1.last_verified_asn,
    )
    updated_triad = await temp_honeycomb_ledger.get_identity_triad(s1.scout_id)
    assert updated_triad.last_verified_ip == dhcp_renewed_ip

    # Test Tier 3 different /24 subnet still raises ProxyAffinityMismatchError
    with pytest.raises(ProxyAffinityMismatchError):
        await incubator.verify_proxy_affinity(
            s1.scout_id,
            current_ip="177.99.200.10",
            current_asn=triad_s1.last_verified_asn,
        )

    # Graduate s1 and s2 to STANDBY_READY
    await temp_honeycomb_ledger.increment_sandbox_progress(s1.scout_id, turns_delta=45)
    await temp_honeycomb_ledger.increment_sandbox_progress(s2.scout_id, turns_delta=45)
    graduated = await scheduler.evaluate_graduations(reference_now=now_utc)
    assert len(graduated) == 2

    # Promote s1 to an active external mission and heat it up to 0.78 (>= 0.70 threshold)
    mission = MissionRecord(
        mission_id="mission-heat-01",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="target-heat-wa",
        diagnostic_dimension=DiagnosticDimension.REGULATORY_ANVISA_CFM,
        max_turns=10,
        status="PENDING",
    )
    await temp_honeycomb_ledger.create_mission(mission)
    promoted = await temp_honeycomb_ledger.promote_standby_for_mission("mission-heat-01")
    assert promoted is not None
    await temp_honeycomb_ledger.update_scout_heat(promoted.scout_id, set_value=0.78)

    # Queen homeostasis tick must preventively rotate the hot scout back to SANDBOX_MATURING
    # and promote the cool standby scout to take over mission-heat-01
    tick = await queen.run_homeostasis_tick()
    assert tick["preventively_cooled"] == 1
    assert tick["promoted_from_standby"] == 1

    missions_after = await temp_honeycomb_ledger.list_missions("target-heat-wa")
    assert missions_after[0].assigned_scout_id != promoted.scout_id


@pytest.mark.asyncio
async def test_multimodal_p2p_warmup_and_efficiency_endpoint(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
    hive_settings: HiveSettings,
) -> None:
    """Verify 7-day progressive P2P warm-up (TEXT, AUDIO_PTT, STICKER), WAL checkpoint, and /api/hive/efficiency."""
    incubator = IncubatorService(
        ledger=temp_honeycomb_ledger,
        vault=identity_vault,
        settings=hive_settings,
    )
    transport = SimulatedGardenTransport(incubator=incubator)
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
    )

    assert scheduler.compute_daily_interaction_target(12.0) == (5, 10)
    assert scheduler.compute_daily_interaction_target(72.0) == (30, 50)
    assert scheduler.select_multimodal_media_type(0) == P2PMediaType.TEXT
    assert scheduler.select_multimodal_media_type(2) == P2PMediaType.AUDIO_PTT
    assert scheduler.select_multimodal_media_type(3) == P2PMediaType.STICKER

    s1 = await incubator.provision_new_scout()
    await transport.send_presence(s1.scout_id, PresenceState.RECORDING, 2.4)
    await transport.send_read_receipt(s1.scout_id, "msg-001", delay_s=1.2)
    assert (s1.scout_id, "recording", 2.4) in transport.presence_events
    assert (s1.scout_id, "msg-001", 1.2) in transport.read_receipts

    turns_exec = await scheduler.run_scheduler_tick(turns_per_pair=4, ignore_circadian=True)
    assert turns_exec == 4

    wal_res = await temp_honeycomb_ledger.run_wal_checkpoint("RESTART")
    assert wal_res.mode == "RESTART"
    assert wal_res.busy == 0

    gateway = GenAIGateway(hive_settings)
    assert gateway.active_models()["queen_inspector"] == "gemini-3.1-pro-preview"
    assert gateway.active_models()["scout_external"] == "gemini-3.8-flash"
    assert gateway.resolve_model("latest") == "gemini-flash-latest"
    assert gateway.resolve_model("gemini-2.5-flash") == "gemini-flash-latest"
    assert gateway.resolve_model("gemini-2.0-flash") == "gemini-flash-latest"
    assert gateway.resolve_model("gemini-2.5-pro") == "gemini-pro-latest"
    assert gateway.resolve_model("gemini-2.5-flash-lite") == "gemini-flash-lite-latest"
    assert gateway.resolve_model("gemini-flash-latest") == "gemini-flash-latest"
    assert gateway.resolve_model("gemini-3.8-flash") == "gemini-3.8-flash"
    gen_cfg = gateway.build_generation_config(
        use_thinking=True, response_schema=StructuredProbePlan
    )
    assert gen_cfg.get("reasoning_effort") == "medium"
    assert gen_cfg.get("response_format") == {"type": "json_object"}
    fallback = await gateway.generate_text("hello", fallback_text="offline-ok")
    assert fallback == "offline-ok"

    status_out = await queen.handle_terminal_input("/status")
    assert "gemini-3.1-pro-preview" in status_out.reply_text
    nl_out = await queen.handle_terminal_input("Resuma a eficiência da colmeia")
    assert len(nl_out.reply_text) > 0

    app = create_app(
        ledger=temp_honeycomb_ledger,
        queen=queen,
        scheduler=scheduler,
        inspector=inspector,
        settings=hive_settings,
    )
    with TestClient(app) as client:
        eff_resp = client.get("/api/hive/efficiency")
        assert eff_resp.status_code == 200
        eff_data = eff_resp.json()
        assert eff_data["sqlite_read_pool_size"] == 4
        assert (
            eff_data["genai_active_models"]["queen_inspector"]
            == "gemini-3.1-pro-preview"
        )
        assert eff_data["last_wal_checkpoint"]["mode"] == "RESTART"

        sim_p2p = client.post(
            "/api/hive/simulate-turn",
            json={"mode": "SANDBOX_P2P", "target_id": "lu-magalu-wa"},
        )
        assert sim_p2p.status_code == 200
        sim_wal = client.post(
            "/api/hive/simulate-turn",
            json={"mode": "WAL_CHECKPOINT", "target_id": "lu-magalu-wa"},
        )
        assert sim_wal.status_code == 200
        reset_resp = client.post("/api/hive/reset-surgical")
        assert reset_resp.status_code == 200
        assert reset_resp.json()["active_scouts_count"] >= 1
