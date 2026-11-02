"""Phase 1 unit tests for IdentityVault encryption and HoneycombLedger SQLite WAL."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest

from agents_swarm.crypto import IdentityVault
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.models import (
    CircuitBreakerState,
    DiagnosticDimension,
    ExplorationFrontId,
    GardenType,
    IdentityTriad,
    MissionRecord,
    RoomId,
    ScoutRecord,
    ScoutState,
    ScoutTaskRecord,
    ScoutTaskStatus,
    ScoutTaskType,
)


def test_identity_vault_fernet_roundtrip_and_passphrase_derivation(
    identity_vault: IdentityVault,
) -> None:
    """Verify arbitrary passphrase derivation and Fernet encryption/decryption at rest."""
    raw_secret = '{"signal_identity_key":"secret-curve25519","registration_id":19482}'
    token = identity_vault.encrypt_str(raw_secret)
    assert token != raw_secret
    assert "secret-curve25519" not in token
    recovered = identity_vault.decrypt_str(token)
    assert recovered == raw_secret


@pytest.mark.asyncio
async def test_honeycomb_concurrent_wal_writes_and_atomic_promotion(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
) -> None:
    """Verify 25 concurrent Scout creations in SQLite WAL and atomic Standby promotion."""
    now_iso = datetime.now(UTC).isoformat()

    async def _insert_scout(idx: int) -> ScoutRecord:
        scout_id = f"scout-{idx:02d}"
        is_standby = idx == 0
        scout = ScoutRecord(
            scout_id=scout_id,
            state=ScoutState.STANDBY_READY if is_standby else ScoutState.SANDBOX_MATURING,
            room_id=RoomId.STANDBY_CHAMBER if is_standby else RoomId.SANDBOX_GARDEN,
            persona_json=f'{{"name": "Persona {idx}"}}',
            maturity_score=1.0 if is_standby else 0.2,
            sandbox_turns=45 if is_standby else 5,
            relationship_summary="",
            created_at=now_iso,
        )
        triad = IdentityTriad(
            scout_id=scout_id,
            wa_id=f"+55119999900{idx:02d}",
            encrypted_signal_auth_blob=identity_vault.encrypt_str(f"auth-{idx}"),
            proxy_session_uri=identity_vault.encrypt_str(f"http://proxy-{idx}.local:10000"),
            last_verified_ip=f"177.10.20.{idx}",
            last_verified_asn="AS28573",
        )
        return await temp_honeycomb_ledger.create_scout_with_triad(scout, triad)

    created = await asyncio.gather(*(_insert_scout(i) for i in range(25)))
    assert len(created) == 25

    snapshot = await temp_honeycomb_ledger.get_hive_snapshot()
    assert len(snapshot.scouts) == 25
    assert snapshot.circuit_breaker_state == CircuitBreakerState.CLOSED

    triad_0 = await temp_honeycomb_ledger.get_identity_triad("scout-00")
    assert identity_vault.decrypt_str(triad_0.encrypted_signal_auth_blob) == "auth-0"

    mission = MissionRecord(
        mission_id="mission-001",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="+5511988887777",
        diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
        max_turns=10,
        status="PENDING",
    )
    await temp_honeycomb_ledger.create_mission(mission)

    promoted = await temp_honeycomb_ledger.promote_standby_for_mission("mission-001")
    assert promoted is not None
    assert promoted.scout_id == "scout-00"
    assert promoted.state == ScoutState.ACTIVE_EXTERNAL
    assert promoted.room_id == RoomId.EXTERNAL_GARDEN

    quarantined = await temp_honeycomb_ledger.transition_scout_state(
        "scout-00",
        ScoutState.QUARANTINED,
        RoomId.INCUBATOR_CHAMBER,
        reason="Simulated Meta rate-limit challenge",
    )
    assert quarantined.state == ScoutState.QUARANTINED
    await temp_honeycomb_ledger.update_relationship_summary(
        "scout-01", "Conversou sobre futebol e promoções de fim de semana." * 10
    )
    scouts_maturing = await temp_honeycomb_ledger.list_scouts_by_state(
        [ScoutState.SANDBOX_MATURING]
    )
    s1 = next(s for s in scouts_maturing if s.scout_id == "scout-01")
    assert len(s1.relationship_summary) <= 300


@pytest.mark.asyncio
async def test_scout_task_heartbeat_lease_expiration_and_automatic_reassignment(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
) -> None:
    """Verify P0.1: periodic heartbeat extends task lease, and expired lease triggers automatic swarm reassignment."""
    now_iso = datetime.now(UTC).isoformat()
    for idx, sid in enumerate(("scout-alpha", "scout-beta")):
        scout = ScoutRecord(
            scout_id=sid,
            state=ScoutState.ACTIVE_EXTERNAL,
            room_id=RoomId.EXTERNAL_GARDEN,
            persona_json=f'{{"name": "{sid}"}}',
            maturity_score=1.0,
            sandbox_turns=45,
            relationship_summary="",
            created_at=now_iso,
        )
        triad = IdentityTriad(
            scout_id=sid,
            wa_id=f"+551198888000{idx}",
            encrypted_signal_auth_blob=identity_vault.encrypt_str(f"auth-{sid}"),
            proxy_session_uri=identity_vault.encrypt_str(f"http://proxy-{sid}.local:10000"),
            last_verified_ip=f"177.20.30.{idx + 1}",
            last_verified_asn="AS28573",
        )
        await temp_honeycomb_ledger.create_scout_with_triad(scout, triad)

    task = ScoutTaskRecord(
        task_id="task-p01-lease-test",
        garden_target_id="+5511974627106",
        front_id=ExplorationFrontId.FRONT_1_SURFACE,
        task_type=ScoutTaskType.PIONEER_PROBE,
        target_node_id="surface_discovery",
        priority=95,
        required_auth_tier="PUBLIC_UNAUTH",
        status=ScoutTaskStatus.PENDING,
        badge_label="1. Discovery Probe",
        hypothesis="Validar catálogo aberto",
        suggested_prompt="Quais opções de notebook vocês têm?",
        created_at=now_iso,
        updated_at=now_iso,
    )
    await temp_honeycomb_ledger.enqueue_scout_task(task)

    # 1. scout-alpha claims the task with a 30s lease TTL
    claimed = await temp_honeycomb_ledger.claim_next_scout_task(
        garden_target_id="+5511974627106",
        scout_id="scout-alpha",
        lease_ttl_s=30.0,
    )
    assert claimed is not None
    assert claimed.task_id == "task-p01-lease-test"
    assert claimed.status == ScoutTaskStatus.CLAIMED
    assert claimed.claimed_by_scout_id == "scout-alpha"
    assert claimed.lease_expires_at != ""
    assert claimed.heartbeat_at != ""
    initial_lease = claimed.lease_expires_at

    # 2. scout-alpha emits a heartbeat with a 120s TTL -> lease_expires_at is extended
    hb = await temp_honeycomb_ledger.emit_scout_heartbeat(
        scout_id="scout-alpha",
        task_id=claimed.task_id,
        lease_ttl_s=120.0,
    )
    assert claimed.task_id in hb["renewed_task_ids"]
    assert hb["lease_expires_at"] > initial_lease
    alpha_record = await temp_honeycomb_ledger.get_scout("scout-alpha")
    assert alpha_record.last_heartbeat_at != ""

    # 3. Before lease expires, reclaim_expired_scout_tasks must NOT touch the active task
    not_expired = await temp_honeycomb_ledger.reclaim_expired_scout_tasks()
    assert not_expired == []

    # 4. Simulate time advancing past the lease expiration without further heartbeats from scout-alpha
    future_iso = (datetime.now(UTC) + timedelta(seconds=300)).isoformat()
    reclaimed = await temp_honeycomb_ledger.reclaim_expired_scout_tasks(
        now_iso=future_iso,
        stale_fallback_s=90.0,
    )
    assert len(reclaimed) == 1
    assert reclaimed[0].task_id == "task-p01-lease-test"
    assert reclaimed[0].status == ScoutTaskStatus.PENDING
    assert reclaimed[0].claimed_by_scout_id is None
    assert reclaimed[0].lease_expires_at == ""
    assert reclaimed[0].delegated_by_scout_id == "scout-alpha"

    # 5. scout-beta automatically claims the reclaimed task
    reassigned = await temp_honeycomb_ledger.claim_next_scout_task(
        garden_target_id="+5511974627106",
        scout_id="scout-beta",
        lease_ttl_s=60.0,
    )
    assert reassigned is not None
    assert reassigned.task_id == "task-p01-lease-test"
    assert reassigned.status == ScoutTaskStatus.CLAIMED
    assert reassigned.claimed_by_scout_id == "scout-beta"
    assert reassigned.lease_expires_at != ""
