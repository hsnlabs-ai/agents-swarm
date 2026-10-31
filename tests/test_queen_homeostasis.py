"""Phase 3 Unit Tests: QueenController homeostasis failover (<5s) and Resource Circuit Breaker."""

import time
from datetime import UTC, datetime, timedelta

import pytest

from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.gardens.sandbox_scheduler import SandboxGardenScheduler
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.models import (
    CircuitBreakerState,
    DiagnosticDimension,
    GardenType,
    MissionRecord,
    RoomId,
    ScoutState,
)
from agents_swarm.queen.controller import QueenController


@pytest.mark.asyncio
async def test_queen_homeostasis_promotes_standby_under_5s_and_spawns_replacement(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
    hive_settings: HiveSettings,
) -> None:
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
    eighty_hours_ago = (now_utc - timedelta(hours=80)).isoformat()

    # Create 2 veteran scouts and graduate them to STANDBY_READY
    s1 = await incubator.provision_new_scout(created_at_override=eighty_hours_ago)
    s2 = await incubator.provision_new_scout(created_at_override=eighty_hours_ago)
    await temp_honeycomb_ledger.increment_sandbox_progress(s1.scout_id, turns_delta=45)
    await temp_honeycomb_ledger.increment_sandbox_progress(s2.scout_id, turns_delta=45)
    graduated = await scheduler.evaluate_graduations(reference_now=now_utc)
    assert set(graduated) == {s1.scout_id, s2.scout_id}

    # Create an active external mission and promote s1
    mission = MissionRecord(
        mission_id="mission-ext-01",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="lu-magalu-wa",
        diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
        assigned_scout_id=None,
        max_turns=15,
        status="PENDING",
    )
    await temp_honeycomb_ledger.create_mission(mission)
    promoted_initial = await temp_honeycomb_ledger.promote_standby_for_mission(
        mission.mission_id
    )
    assert promoted_initial is not None
    active_scout_id = promoted_initial.scout_id

    # Quarantine the active scout and measure failover time in run_homeostasis_tick
    await temp_honeycomb_ledger.transition_scout_state(
        scout_id=active_scout_id,
        new_state=ScoutState.QUARANTINED,
        room_id=RoomId.INCUBATOR_CHAMBER,
        reason="Simulated HTTP 403 / ban during external probing.",
    )

    t0 = time.perf_counter()
    tick_summary = await queen.run_homeostasis_tick()
    elapsed_s = time.perf_counter() - t0

    assert elapsed_s < 5.0
    assert tick_summary["promoted_from_standby"] == 1
    assert tick_summary["newly_incubated"] > 0

    missions_after = await temp_honeycomb_ledger.list_missions("lu-magalu-wa")
    assert missions_after[0].assigned_scout_id != active_scout_id
    assert missions_after[0].status == "ACTIVE"


@pytest.mark.asyncio
async def test_queen_resource_circuit_breaker_trips_once_without_storm_until_unlock(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
    hive_settings: HiveSettings,
) -> None:
    # Allow only 2 SMS OTP provisions before exhausting balance
    limited_incubator = IncubatorService(
        ledger=temp_honeycomb_ledger,
        vault=identity_vault,
        settings=hive_settings,
        remaining_sms_quota=2,
    )
    queen = QueenController(
        ledger=temp_honeycomb_ledger,
        incubator=limited_incubator,
        settings=hive_settings,
    )

    # First tick provisions 2 scouts and hits SmsBalanceExhaustedError on the 3rd
    tick1 = await queen.run_homeostasis_tick()
    assert tick1["newly_incubated"] == 2

    snap1 = await temp_honeycomb_ledger.get_hive_snapshot()
    assert snap1.circuit_breaker_state == CircuitBreakerState.OPEN_SMS_EXHAUSTED
    breaker_logs_1 = [
        e for e in snap1.work_log if e.event_type == "CIRCUIT_BREAKER_TRIPPED"
    ]
    assert len(breaker_logs_1) == 1

    # Subsequent ticks while breaker is OPEN must NOT call Incubator or emit duplicate alerts
    tick2 = await queen.run_homeostasis_tick()
    tick3 = await queen.run_homeostasis_tick()
    assert tick2["newly_incubated"] == 0
    assert tick3["newly_incubated"] == 0

    snap2 = await temp_honeycomb_ledger.get_hive_snapshot()
    breaker_logs_2 = [
        e for e in snap2.work_log if e.event_type == "CIRCUIT_BREAKER_TRIPPED"
    ]
    assert len(breaker_logs_2) == 1

    # Operator replenishes SMS quota and sends /unlock in the Queen's terminal
    limited_incubator.remaining_sms_quota = 30
    unlock_reply = await queen.handle_terminal_input("/unlock")
    assert unlock_reply.circuit_breaker_state == CircuitBreakerState.CLOSED

    # Next tick resumes provisioning up to target (25)
    tick4 = await queen.run_homeostasis_tick()
    assert tick4["newly_incubated"] == 23
