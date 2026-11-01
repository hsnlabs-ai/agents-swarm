"""Identity provisioning, Signal Double Ratchet persistence, and 3-tier ASN+/24 proxy affinity guard."""

import hashlib
import json
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.models import (
    IdentityTriad,
    ProxyAffinityMismatchError,
    ProxyBandwidthExceededError,
    RoomId,
    ScoutRecord,
    ScoutState,
    SmsBalanceExhaustedError,
)


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _ipv4_subnet_24(ip_addr: str) -> str:
    """Return the /24 prefix ('a.b.c') of an IPv4 address, or empty string if invalid."""
    parts = ip_addr.strip().split(".")
    if len(parts) == 4 and all(p.isdigit() for p in parts):
        return ".".join(parts[:3])
    return ""


class IncubatorService:
    """Provisions immutable 1:1:1 IdentityTriads, rotates Signal ratchets, and enforces ASN+/24 affinity."""

    def __init__(
        self,
        ledger: HoneycombLedger,
        vault: IdentityVault,
        settings: HiveSettings | None = None,
        remaining_sms_quota: int | None = None,
        remaining_proxy_quota: int | None = None,
        egress_probe: Callable[[str], tuple[str, str]] | None = None,
    ) -> None:
        self.ledger = ledger
        self.vault = vault
        self.settings = settings or HiveSettings()
        self.remaining_sms_quota = remaining_sms_quota
        self.remaining_proxy_quota = remaining_proxy_quota
        self.egress_probe = egress_probe
        self._provision_counter = 0

    async def provision_new_scout(
        self,
        persona: dict[str, Any] | None = None,
        created_at_override: str | None = None,
        auto_dispatch_sandbox: bool = True,
    ) -> ScoutRecord:
        """Provision a new Scout with an encrypted Baileys+Signal IdentityTriad."""
        if self.remaining_sms_quota is not None:
            if self.remaining_sms_quota <= 0:
                raise SmsBalanceExhaustedError(
                    "SMS OTP provider balance exhausted while provisioning new Scout."
                )
            self.remaining_sms_quota -= 1

        if self.remaining_proxy_quota is not None:
            if self.remaining_proxy_quota <= 0:
                raise ProxyBandwidthExceededError(
                    "Residential sticky proxy bandwidth quota exhausted."
                )
            self.remaining_proxy_quota -= 1

        self._provision_counter += 1
        short_id = uuid.uuid4().hex[:8]
        scout_id = f"scout-{short_id}"
        wa_suffix = f"{10000000 + (int(short_id, 16) % 89999999):08d}"
        wa_id = f"+55119{wa_suffix}"

        persona_payload = persona or {
            "name": f"Scout {short_id[:4].upper()}",
            "region": "SP-BR",
            "style": "colloquial_consumer",
            "interests": ["e-commerce", "tech", "daily_life"],
        }

        raw_signal_bundle = json.dumps(
            {
                "scout_id": scout_id,
                "wa_id": wa_id,
                "protocol": "baileys_md_signal_double_ratchet",
                "registration_id": int(short_id[:6], 16),
                "noise_key": uuid.uuid4().hex,
                "signed_identity_key": uuid.uuid4().hex,
                "signed_pre_key": uuid.uuid4().hex,
                "ratchet_step": 0,
            },
            sort_keys=True,
        )
        template = self.settings.proxy_sticky_template_uri
        if "{scout_id}" in template:
            raw_proxy_uri = template.format(scout_id=scout_id)
        else:
            raw_proxy_uri = f"{template.rstrip('/')}?session={scout_id}"

        encrypted_signal_blob = self.vault.encrypt_str(raw_signal_bundle)
        encrypted_proxy_uri = self.vault.encrypt_str(raw_proxy_uri)

        octet_3 = (int(short_id[:2], 16) % 250) + 1
        octet_4 = (int(short_id[2:4], 16) % 250) + 2
        verified_ip = f"177.84.{octet_3}.{octet_4}"
        verified_asn = "AS28573"

        summary_msg = str(
            persona_payload.get(
                "lastMessage",
                "Freshly incubated in Wax Cocoon; awaiting credential and route binding.",
            )
        )[:300]

        initial_scout = ScoutRecord(
            scout_id=scout_id,
            state=ScoutState.INCUBATING,
            room_id=RoomId.INCUBATOR_CHAMBER,
            persona_json=json.dumps(persona_payload, ensure_ascii=False),
            maturity_score=0.05,
            sandbox_turns=0,
            heat_score=0.0,
            checkpoint_alerts=0,
            relationship_summary=summary_msg,
            created_at=created_at_override or _utc_now_iso(),
        )
        triad = IdentityTriad(
            scout_id=scout_id,
            wa_id=wa_id,
            encrypted_signal_auth_blob=encrypted_signal_blob,
            proxy_session_uri=encrypted_proxy_uri,
            last_verified_ip=verified_ip,
            last_verified_asn=verified_asn,
            ratchet_step_count=0,
        )

        created_scout = await self.ledger.create_scout_with_triad(initial_scout, triad)
        if not auto_dispatch_sandbox:
            await self.ledger.append_work_log(
                actor="Incubator",
                event_type="SCOUT_INCUBATED",
                message=f"Scout {persona_payload.get('name', scout_id)} placed in Wax Cocoon ({scout_id}).",
                metadata={"scout_id": scout_id, "name": persona_payload.get("name", scout_id)},
            )
            return created_scout

        maturing_scout = await self.ledger.transition_scout_state(
            scout_id=scout_id,
            new_state=ScoutState.SANDBOX_MATURING,
            room_id=RoomId.SANDBOX_GARDEN,
            reason="IdentityTriad bound (1:1:1 Baileys+Signal+ASN); dispatched to Sandbox Garden.",
        )
        return maturing_scout

    async def advance_signal_ratchet(
        self,
        scout_id: str,
        turn_index: int = 0,
        message_digest: str = "",
    ) -> IdentityTriad:
        """Advance and re-encrypt the Baileys Signal Double Ratchet state after a turn."""
        triad = await self.ledger.get_identity_triad(scout_id)
        decrypted_raw = self.vault.decrypt_str(triad.encrypted_signal_auth_blob)
        try:
            bundle = json.loads(decrypted_raw)
            if not isinstance(bundle, dict):
                bundle = {"raw_auth": decrypted_raw}
        except json.JSONDecodeError:
            bundle = {"raw_auth": decrypted_raw}

        next_step = triad.ratchet_step_count + 1
        chain_seed = f"{scout_id}:{next_step}:{turn_index}:{message_digest}"
        bundle["ratchet_step"] = next_step
        bundle["ephemeral_chain_key"] = hashlib.sha256(
            chain_seed.encode("utf-8")
        ).hexdigest()
        bundle["last_turn_index"] = turn_index
        bundle["rotated_at"] = _utc_now_iso()

        new_encrypted_blob = self.vault.encrypt_str(
            json.dumps(bundle, sort_keys=True)
        )
        return await self.ledger.rotate_signal_auth_blob(
            scout_id=scout_id,
            new_encrypted_blob=new_encrypted_blob,
            increment_ratchet=True,
        )

    async def verify_proxy_affinity(
        self,
        scout_id: str,
        current_ip: str | None = None,
        current_asn: str | None = None,
    ) -> bool:
        """Execute 3-Tier Pre-Flight IP/ASN Guard (Exact IP -> Same ASN+/24 DHCP -> Abort)."""
        triad = await self.ledger.get_identity_triad(scout_id)
        # Ensure encrypted credentials can be decrypted intact before handshake
        _ = self.vault.decrypt_str(triad.encrypted_signal_auth_blob)
        _ = self.vault.decrypt_str(triad.proxy_session_uri)

        if self.egress_probe is not None and (current_ip is None or current_asn is None):
            probed_ip, probed_asn = self.egress_probe(scout_id)
            effective_ip = current_ip if current_ip is not None else probed_ip
            effective_asn = current_asn if current_asn is not None else probed_asn
        else:
            effective_ip = current_ip if current_ip is not None else triad.last_verified_ip
            effective_asn = current_asn if current_asn is not None else triad.last_verified_asn

        # Tier 1: Exact IP & ASN match
        if effective_ip == triad.last_verified_ip and effective_asn == triad.last_verified_asn:
            return True

        # Tier 2: Legitimate residential ISP DHCP rotation within the same ASN and /24 subnet
        expected_24 = _ipv4_subnet_24(triad.last_verified_ip)
        actual_24 = _ipv4_subnet_24(effective_ip)
        if (
            effective_asn == triad.last_verified_asn
            and expected_24
            and expected_24 == actual_24
        ):
            await self.ledger.update_last_verified_endpoint(
                scout_id=scout_id,
                verified_ip=effective_ip,
                verified_asn=effective_asn,
            )
            await self.ledger.append_work_log(
                actor="Incubator",
                event_type="PROXY_DHCP_RENEWAL_ACCEPTED",
                message=(
                    f"Pre-Flight Guard aceitou renovação DHCP residencial no mesmo /24 "
                    f"({triad.last_verified_ip} -> {effective_ip}, {effective_asn}) para {scout_id}."
                ),
                metadata={
                    "scout_id": scout_id,
                    "previous_ip": triad.last_verified_ip,
                    "new_ip": effective_ip,
                    "asn": effective_asn,
                    "subnet_24": f"{actual_24}.0/24",
                },
            )
            return True

        # Tier 3: ASN mismatch or subnet jump -> abort before opening Baileys WebSocket
        await self.ledger.append_work_log(
            actor="Incubator",
            event_type="PROXY_AFFINITY_MISMATCH",
            message=(
                f"Pre-Flight Guard aborted connection for {scout_id}: "
                f"expected ({triad.last_verified_ip}, {triad.last_verified_asn}), "
                f"got ({effective_ip}, {effective_asn})"
            ),
            metadata={
                "scout_id": scout_id,
                "expected_ip": triad.last_verified_ip,
                "expected_asn": triad.last_verified_asn,
                "actual_ip": effective_ip,
                "actual_asn": effective_asn,
            },
        )
        raise ProxyAffinityMismatchError(
            f"Proxy affinity mismatch for {scout_id}: "
            f"expected ({triad.last_verified_ip}, {triad.last_verified_asn}), "
            f"got ({effective_ip}, {effective_asn})"
        )
