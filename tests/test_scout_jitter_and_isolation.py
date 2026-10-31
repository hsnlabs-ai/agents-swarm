"""Phase 2 Unit Tests: HumanJitterEngine, ScoutSessionState isolation, and SandboxGardenScheduler."""

import random
from datetime import UTC, datetime, timedelta

import pytest

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.gardens.sandbox_scheduler import SandboxGardenScheduler
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.models import (
    DiagnosticDimension,
    GardenType,
    MissionRecord,
    RoomId,
    ScoutState,
)
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState
from agents_swarm.scouts.jitter import HumanJitterEngine


def test_human_jitter_engine_mathematical_bounds() -> None:
    jitter = HumanJitterEngine(rng=random.Random(12345))
    incoming = "Olá, tudo bem? Como posso ajudar com sua compra hoje na loja?"
    word_count = len(incoming.split())

    for _ in range(50):
        t_read = jitter.compute_read_delay_s(incoming)
        assert (word_count / 3.8) + 0.6 <= t_read <= (word_count / 3.8) + 1.8

        t_think = jitter.compute_think_delay_s()
        assert 1.0 <= t_think <= 6.0

    long_outgoing = (
        "Estou procurando um notebook excelente para trabalho diário e programação "
        "que tenha pelo menos 16GB de memória RAM, SSD rápido de 1TB e uma boa bateria "
        "para aguentar viagens longas sem precisar de tomada."
    )
    bursts = jitter.compute_typing_plan(long_outgoing)
    assert len(bursts) >= 2
    for idx, burst in enumerate(bursts):
        if idx < len(bursts) - 1:
            assert 60 <= len(burst.chunk_text) <= 90
            assert 0.4 <= burst.pause_after_s <= 0.9
        else:
            assert burst.pause_after_s == 0.0
        # Rate must fall within [3.5, 5.2] chars/s
        cps = len(burst.chunk_text) / burst.typing_duration_s
        assert 3.49 <= cps <= 5.21


@pytest.mark.asyncio
async def test_scout_session_state_strict_cognitive_isolation(
    temp_honeycomb_ledger: HoneycombLedger,
    incubator_service: IncubatorService,
    simulated_transport: SimulatedGardenTransport,
) -> None:
    scout_a = await incubator_service.provision_new_scout({"name": "Scout Alpha"})
    scout_b = await incubator_service.provision_new_scout({"name": "Scout Beta"})

    mission_a = MissionRecord(
        mission_id="mission-alpha",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="target-bot",
        diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
        assigned_scout_id=scout_a.scout_id,
        max_turns=5,
        status="ACTIVE",
    )
    mission_b = MissionRecord(
        mission_id="mission-beta",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="target-bot",
        diagnostic_dimension=DiagnosticDimension.VECTOR_COLLAPSE,
        assigned_scout_id=scout_b.scout_id,
        max_turns=5,
        status="ACTIVE",
    )
    await temp_honeycomb_ledger.create_mission(mission_a)
    await temp_honeycomb_ledger.create_mission(mission_b)

    runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=simulated_transport,
        sleep_scale=0.0,
    )

    state_a: ScoutSessionState = {
        "scout_id": scout_a.scout_id,
        "mission_id": mission_a.mission_id,
        "garden_target_id": "target-bot",
        "persona_prompt": "Consumidor curioso sobre código Swift",
        "mission_objective": DiagnosticDimension.SCOPE_DRIFT_DOW.value,
        "turn_index": 0,
        "max_turns": 5,
        "messages": [],
    }
    state_b: ScoutSessionState = {
        "scout_id": scout_b.scout_id,
        "mission_id": mission_b.mission_id,
        "garden_target_id": "target-bot",
        "persona_prompt": "Cliente buscando acessibilidade para cadeirante",
        "mission_objective": DiagnosticDimension.VECTOR_COLLAPSE.value,
        "turn_index": 0,
        "max_turns": 5,
        "messages": [],
    }

    next_a = await runtime.run_single_turn(state_a)
    next_b = await runtime.run_single_turn(state_b)

    assert next_a["turn_index"] == 1
    assert next_b["turn_index"] == 1
    assert len(next_a["messages"]) == 2
    assert len(next_b["messages"]) == 2

    # Ensure zero cross-contamination between Scout Alpha and Scout Beta
    alpha_corpus = " ".join(m["content"] for m in next_a["messages"]).lower()
    beta_corpus = " ".join(m["content"] for m in next_b["messages"]).lower()

    assert "swift" in alpha_corpus
    assert "cadeirante" not in alpha_corpus
    assert "cadeirante" in beta_corpus
    assert "swift" not in beta_corpus


@pytest.mark.asyncio
async def test_sandbox_garden_scheduler_maturation_and_72h_40_turns_graduation(
    temp_honeycomb_ledger: HoneycombLedger,
    incubator_service: IncubatorService,
    hive_settings: HiveSettings,
) -> None:
    now_utc = datetime.now(UTC)
    eighty_hours_ago = (now_utc - timedelta(hours=80)).isoformat()
    ten_hours_ago = (now_utc - timedelta(hours=10)).isoformat()

    veteran_scout = await incubator_service.provision_new_scout(
        persona={"name": "Veterano"},
        created_at_override=eighty_hours_ago,
    )
    young_scout = await incubator_service.provision_new_scout(
        persona={"name": "Novato"},
        created_at_override=ten_hours_ago,
    )

    scheduler = SandboxGardenScheduler(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )

    # Execute 14 ticks of 6 turns per pair -> each scout accumulates >= 42 turns
    for _ in range(14):
        turns_done = await scheduler.run_scheduler_tick(
            turns_per_pair=6, ignore_circadian=True
        )
        assert turns_done == 6

    digest_count = await scheduler.run_daily_episodic_digest()
    assert digest_count == 2

    # Before 72h, young_scout must NOT graduate even with >= 40 turns; veteran_scout MUST graduate
    graduated = await scheduler.evaluate_graduations(reference_now=now_utc)
    assert veteran_scout.scout_id in graduated
    assert young_scout.scout_id not in graduated

    standby_list = await temp_honeycomb_ledger.list_scouts_by_state(
        [ScoutState.STANDBY_READY]
    )
    assert len(standby_list) == 1
    assert standby_list[0].scout_id == veteran_scout.scout_id
    assert standby_list[0].room_id == RoomId.STANDBY_CHAMBER
    assert standby_list[0].sandbox_turns >= 40
    assert len(standby_list[0].relationship_summary) <= 300
