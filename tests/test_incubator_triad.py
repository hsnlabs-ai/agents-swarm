"""Phase 2 Unit Tests: Incubator IdentityTriad encryption and Pre-Flight IP/ASN Guard."""

import json

import pytest

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.crypto import IdentityVault
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.models import (
    ProxyAffinityMismatchError,
    ProxyBandwidthExceededError,
    RoomId,
    ScoutState,
    SmsBalanceExhaustedError,
)


@pytest.mark.asyncio
async def test_provision_new_scout_encrypts_triad_and_moves_to_sandbox_garden(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
    incubator_service: IncubatorService,
) -> None:
    scout = await incubator_service.provision_new_scout(
        persona={"name": "Marina", "region": "SP", "style": "casual"}
    )
    assert scout.state == ScoutState.SANDBOX_MATURING
    assert scout.room_id == RoomId.SANDBOX_GARDEN

    triad = await temp_honeycomb_ledger.get_identity_triad(scout.scout_id)
    assert triad.wa_id.startswith("+55119")
    assert "noise_key" not in triad.encrypted_signal_auth_blob
    assert scout.scout_id not in triad.proxy_session_uri

    decrypted_signal = json.loads(
        identity_vault.decrypt_str(triad.encrypted_signal_auth_blob)
    )
    assert decrypted_signal["scout_id"] == scout.scout_id
    assert decrypted_signal["wa_id"] == triad.wa_id

    decrypted_proxy = identity_vault.decrypt_str(triad.proxy_session_uri)
    assert scout.scout_id in decrypted_proxy

    # Matching IP and ASN passes pre-flight guard
    assert await incubator_service.verify_proxy_affinity(
        scout.scout_id,
        current_ip=triad.last_verified_ip,
        current_asn=triad.last_verified_asn,
    )


@pytest.mark.asyncio
async def test_verify_proxy_affinity_aborts_on_ip_or_asn_mismatch(
    temp_honeycomb_ledger: HoneycombLedger,
    incubator_service: IncubatorService,
    simulated_transport: SimulatedGardenTransport,
) -> None:
    scout = await incubator_service.provision_new_scout()
    triad = await temp_honeycomb_ledger.get_identity_triad(scout.scout_id)

    # IP mismatch must raise ProxyAffinityMismatchError
    with pytest.raises(ProxyAffinityMismatchError):
        await incubator_service.verify_proxy_affinity(
            scout.scout_id,
            current_ip="203.0.113.99",
            current_asn=triad.last_verified_asn,
        )

    # ASN mismatch must raise ProxyAffinityMismatchError
    with pytest.raises(ProxyAffinityMismatchError):
        await incubator_service.verify_proxy_affinity(
            scout.scout_id,
            current_ip=triad.last_verified_ip,
            current_asn="AS64496",
        )

    # Transport pre-flight guard also blocks when egress_probe reports drifted IP
    incubator_service.egress_probe = lambda _sid: ("198.51.100.77", triad.last_verified_asn)
    with pytest.raises(ProxyAffinityMismatchError):
        await simulated_transport.send_and_receive(
            scout.scout_id, "lu-magalu-wa", "Olá!"
        )


@pytest.mark.asyncio
async def test_incubator_raises_typed_resource_exhaustion_errors(
    temp_honeycomb_ledger: HoneycombLedger,
    identity_vault: IdentityVault,
) -> None:
    sms_depleted = IncubatorService(
        ledger=temp_honeycomb_ledger,
        vault=identity_vault,
        remaining_sms_quota=0,
    )
    with pytest.raises(SmsBalanceExhaustedError):
        await sms_depleted.provision_new_scout()

    proxy_depleted = IncubatorService(
        ledger=temp_honeycomb_ledger,
        vault=identity_vault,
        remaining_proxy_quota=0,
    )
    with pytest.raises(ProxyBandwidthExceededError):
        await proxy_depleted.provision_new_scout()
