"""Phase 1 unit tests for IdentityVault encryption and HoneycombLedger SQLite WAL."""

import asyncio
from datetime import UTC, datetime

import pytest

from agents_swarm.crypto import IdentityVault
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.models import (
    CircuitBreakerState,
    DiagnosticDimension,
    GardenType,
    IdentityTriad,
    MissionRecord,
    RoomId,
    ScoutRecord,
    ScoutState,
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
