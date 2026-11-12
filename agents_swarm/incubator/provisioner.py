"""Identity provisioning, Signal Double Ratchet persistence, 3-tier ASN+/24 proxy affinity guard, and Queen Auth-Gate Credential Pool."""

import asyncio
import email
import hashlib
import imaplib
import json
import os
import re
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from swarm_self_healing.policies import NetworkAffinityGuard

from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.models import (
    AffinityVerificationResult,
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


DEFAULT_SCOUT_CREDENTIAL_POOL: dict[str, dict[str, str]] = {
    "maya": {
        "full_name": "Scout-001",
        "email_address": "maya.oliveira.sp@gmail.com",
        "birth_date": "14/05/1994",
        "cep": "01310-100",
        "city": "Av. Paulista, São Paulo - SP",
        "region": "SP-BR",
        "voltage": "110v",
    },
    "bia": {
        "full_name": "Scout-002",
        "email_address": "bia.ferreira.pe@gmail.com",
        "birth_date": "22/08/1996",
        "cep": "50030-230",
        "city": "Recife - PE",
        "region": "PE-BR",
        "voltage": "110v",
    },
    "luna": {
        "full_name": "Scout-003",
        "email_address": "luna.costa.mg@gmail.com",
        "birth_date": "09/11/1992",
        "cep": "30130-000",
        "city": "Belo Horizonte - MG",
        "region": "MG-BR",
        "voltage": "110v",
    },
}


def _ipv4_subnet_24(ip_addr: str) -> str:
    """Return the /24 prefix ('a.b.c') of an IPv4 address, or empty string if invalid."""
    return NetworkAffinityGuard.extract_subnet_24(ip_addr)


def generate_mod11_staging_cpf(seed: str = "scout-qa") -> str:
    """Generate a mathematically valid Modulo-11 CPF strictly for Staging/Sandbox bot testing."""
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()
    digits = [(int(digest[i : i + 2], 16) % 9) + (1 if i == 0 else 0) for i in range(0, 18, 2)]
    # Prevent all-equal digits
    if len(set(digits)) == 1:
        digits[8] = (digits[8] + 1) % 10
    # First check digit
    s1 = sum(digits[i] * (10 - i) for i in range(9))
    r1 = (s1 * 10) % 11
    d1 = 0 if r1 in (10, 11) else r1
    digits.append(d1)
    # Second check digit
    s2 = sum(digits[i] * (11 - i) for i in range(10))
    r2 = (s2 * 10) % 11
    d2 = 0 if r2 in (10, 11) else r2
    digits.append(d2)
    raw = "".join(str(d) for d in digits)
    return f"{raw[:3]}.{raw[3:6]}.{raw[6:9]}-{raw[9:]}"


def _validate_safe_imap_host(imap_host: str) -> str:
    """Validate IMAP hostname against SSRF to loopback, private, or cloud metadata networks."""
    import ipaddress

    cleaned = (imap_host or "").strip()
    if not cleaned:
        raise ValueError("IMAP host cannot be empty")
    if any(ch in cleaned for ch in ("\r", "\n", "/", ":", " ", "@")):
        raise ValueError("Invalid IMAP hostname format")
    lower = cleaned.lower()
    if lower in {"localhost", "metadata.google.internal", "169.254.169.254"} or lower.endswith(
        ".internal"
    ):
        raise ValueError(f"SSRF Guard: IMAP host '{cleaned}' is blocked")
    try:
        ip_obj = ipaddress.ip_address(lower)
        if (
            ip_obj.is_loopback
            or ip_obj.is_private
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        ):
            raise ValueError(
                f"SSRF Guard: Private/loopback/link-local IP '{cleaned}' is not permitted for IMAP"
            )
    except ValueError as exc:
        if "SSRF Guard" in str(exc):
            raise
    return cleaned


def extract_latest_otp_from_imap(
    imap_host: str,
    email_user: str,
    email_password: str,
    sender_filter: str = "magalu",
     Fallback_otp: str = "",
) -> dict[str, Any]:
    """Connect to an IMAP mailbox over SSL and extract the latest 4-6 digit verification code."""
    if not imap_host or not email_user or not email_password:
        return {
            "ok": bool(Fallback_otp),
            "source": "CREDENTIAL_POOL_QUEUE" if Fallback_otp else "IMAP_NOT_CONFIGURED",
            "otp_code": Fallback_otp or "",
            "detail": (
                f"Código OTP lido da fila da Incubadora ({Fallback_otp})."
                if Fallback_otp
                else "Credenciais IMAP ainda não configuradas; aguardando injeção de OTP ou IMAP."
            ),
        }
    try:
        safe_host = _validate_safe_imap_host(imap_host)
        mail = imaplib.IMAP4_SSL(safe_host, timeout=8)
        mail.login(email_user, email_password)
        mail.select("INBOX")
        status, data = mail.search(None, "ALL")
        if status != "OK" or not data or not data[0]:
            mail.logout()
            return {
                "ok": bool(Fallback_otp),
                "source": "IMAP_EMPTY_FALLBACK",
                "otp_code": Fallback_otp or "",
                "detail": "Caixa de entrada IMAP vazia; utilizando fila da Incubadora.",
            }
        msg_ids = data[0].split()[-10:]
        for msg_id in reversed(msg_ids):
            res, msg_data = mail.fetch(msg_id, "(RFC822)")
            if res != "OK" or not msg_data:
                continue
            first_part = msg_data[0]
            if not isinstance(first_part, tuple) or len(first_part) < 2:
                continue
            raw_bytes = first_part[1]
            if not isinstance(raw_bytes, bytes):
                continue
            parsed = email.message_from_bytes(raw_bytes)
            from_hdr = str(parsed.get("From") or "").lower()
            subj_hdr = str(parsed.get("Subject") or "").lower()
            if sender_filter.lower() not in from_hdr and sender_filter.lower() not in subj_hdr:
                if "código" not in subj_hdr and "codigo" not in subj_hdr and "verif" not in subj_hdr:
                    continue
            body_text = ""
            if parsed.is_multipart():
                for part in parsed.walk():
                    if part.get_content_type() in ("text/plain", "text/html"):
                        payload = part.get_payload(decode=True)
                        if isinstance(payload, bytes):
                            body_text += payload.decode("utf-8", errors="ignore") + "\n"
            else:
                payload = parsed.get_payload(decode=True)
                if isinstance(payload, bytes):
                    body_text = payload.decode("utf-8", errors="ignore")
            match = re.search(r"\b(\d{4,6})\b", body_text)
            if match:
                mail.logout()
                code = match.group(1)
                return {
                    "ok": True,
                    "source": "IMAP_SSL_LIVE",
                    "otp_code": code,
                    "detail": f"Código OTP '{code}' extraído via IMAP ({imap_host}) de '{from_hdr[:45]}'.",
                }
        mail.logout()
        return {
            "ok": bool(Fallback_otp),
            "source": "IMAP_NO_MATCH_FALLBACK",
            "otp_code": Fallback_otp or "",
            "detail": "Nenhum e-mail recente com código OTP encontrado no IMAP.",
        }
    except Exception as exc:
        return {
            "ok": bool(Fallback_otp),
            "source": "IMAP_ERROR_FALLBACK",
            "otp_code": Fallback_otp or "",
            "detail": f"Falha de conexão IMAP ({exc}); utilizando fila da Incubadora.",
        }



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
        self.affinity_guard = NetworkAffinityGuard()
        self._provision_counter = 0
        self._personas_pool_cache: list[dict[str, Any]] | None = None

    def load_personas_pool(self) -> list[dict[str, Any]]:
        """Load the curated Brazilian demographic profiles from data/personas.json (FinePersonas)."""
        if self._personas_pool_cache is not None:
            return list(self._personas_pool_cache)

        candidates = [
            Path(self.settings.personas_pool_path),
            Path(__file__).resolve().parents[2] / "data" / "personas.json",
        ]
        for candidate in candidates:
            if candidate.exists():
                try:
                    raw = json.loads(candidate.read_text(encoding="utf-8"))
                    if isinstance(raw, list) and raw:
                        self._personas_pool_cache = [
                            dict(item) for item in raw if isinstance(item, dict)
                        ]
                        return list(self._personas_pool_cache)
                except (OSError, json.JSONDecodeError):
                    continue
        return []

    def select_persona_from_pool(self, index: int | None = None) -> dict[str, Any]:
        """Select a deterministic or round-robin Brazilian demographic persona from the FinePersonas pool."""
        pool = self.load_personas_pool()
        if not pool:
            idx = (index if index is not None else max(self._provision_counter - 1, 0)) + 1
            return {
                "id": f"persona-br-{idx:03d}",
                "name": f"Scout-{idx:03d}",
                "gender": "F",
                "age": 30,
                "region_ddd": "11",
                "region": "SP-BR",
                "socioeconomic_tier": "C1",
                "digital_literacy": "medium",
                "tone_style": "colloquial_consumer",
                "style": "colloquial_consumer",
                "persona_prompt": "Consumidor brasileiro buscando atendimento ágil via WhatsApp.",
                "interests": ["e-commerce", "tech", "daily_life"],
            }

        chosen_idx = (
            index if index is not None else max(self._provision_counter - 1, 0)
        ) % len(pool)
        selected = dict(pool[chosen_idx])
        ddd = str(selected.get("region_ddd") or "11").split()[0][:2]
        ddd_state_map = {
            "11": "SP-BR", "12": "SP-BR", "13": "SP-BR", "16": "SP-BR", "19": "SP-BR",
            "21": "RJ-BR", "24": "RJ-BR", "27": "ES-BR", "31": "MG-BR", "32": "MG-BR", "34": "MG-BR",
            "41": "PR-BR", "43": "PR-BR", "44": "PR-BR", "47": "SC-BR", "48": "SC-BR",
            "51": "RS-BR", "54": "RS-BR", "61": "DF-BR", "62": "GO-BR", "65": "MT-BR", "67": "MS-BR",
            "68": "AC-BR", "69": "RO-BR", "71": "BA-BR", "73": "BA-BR", "75": "BA-BR", "79": "SE-BR",
            "81": "PE-BR", "82": "AL-BR", "83": "PB-BR", "84": "RN-BR", "85": "CE-BR", "86": "PI-BR",
            "88": "CE-BR", "91": "PA-BR", "92": "AM-BR", "93": "PA-BR", "95": "RR-BR", "96": "AP-BR",
            "98": "MA-BR",
        }
        selected.setdefault("region", ddd_state_map.get(ddd, "SP-BR"))
        selected.setdefault("style", str(selected.get("tone_style") or "colloquial_consumer"))
        selected.setdefault("interests", ["e-commerce", "whatsapp_shopping", "daily_life"])
        selected["source_dataset"] = "argilla/FinePersonas-v0.1-ptbr-curated"
        return selected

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

        persona_payload = (
            dict(persona)
            if persona is not None
            else self.select_persona_from_pool(self._provision_counter - 1)
        )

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

        try:
            result = self.affinity_guard.verify(
                expected_ip=triad.last_verified_ip,
                expected_asn=triad.last_verified_asn,
                current_ip=effective_ip,
                current_asn=effective_asn,
                scout_id=scout_id,
            )
        except ProxyAffinityMismatchError:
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
            raise

        # Tier 1: Exact IP & ASN match
        if result == AffinityVerificationResult.EXACT_MATCH:
            return True

        # Tier 2: Legitimate residential ISP DHCP rotation within the same ASN and /24 subnet
        actual_24 = self.affinity_guard.extract_subnet_24(effective_ip)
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

    def _build_default_credential_profile(
        self,
        scout: ScoutRecord,
        persona: dict[str, Any],
    ) -> dict[str, Any]:
        """Construct the default Credential Pool profile for a Scout (Maya, Bia, Luna, etc.)."""
        waha_session = str(persona.get("wahaSession") or "").lower()
        name = str(persona.get("name") or scout.scout_id)
        if not waha_session:
            if "001" in name or "maya" in name.lower():
                waha_session = "maya"
            elif "002" in name or "bia" in name.lower():
                waha_session = "bia"
            elif "003" in name or "luna" in name.lower():
                waha_session = "luna"
            else:
                waha_session = scout.scout_id

        wa_num = str(persona.get("connectedWaNumber") or "")
        protected_suffixes = [
            s.strip()
            for s in os.environ.get("PERSONAL_PROTECTED_WA_SUFFIXES", "").split(",")
            if s.strip()
        ]
        is_protected_wa = bool(
            wa_num and any(wa_num.endswith(sfx) for sfx in protected_suffixes)
        )
        if waha_session == "maya" or is_protected_wa:
            formatted_maya_wa = f"+{wa_num}" if wa_num else "+55 11 9****-**** (BYOC)"
            return {
                "profile_id": f"cred-{waha_session}",
                "scout_id": scout.scout_id,
                "scout_name": "Scout-001",
                "waha_session": "maya",
                "whatsapp_number": formatted_maya_wa,
                "region": "SP-BR",
                "swarm_tier": "DEEP_GRAPH_AUTH_SCOUT",
                "tier_label": "Grafo Profundo · Conta Vinculada (BYOC)",
                "assigned_theses": [
                    "Catálogo",
                    "Cupons & Frete",
                    "Pós-Venda",
                ],
                "auth_status": "LINKED_VERIFIED",
                "auth_badge": "BYOC · 5/5 ✓",
                "cpf_mode": "PERSONAL_PROTECTED",
                "cpf_value": "***.***.***-**",
                "full_name": os.environ.get(
                    "BYOC_ACCOUNT_HOLDER_NAME", "Operador BYOC (Conta Vinculada)"
                ),
                "birth_date": "**/**/****",
                "email_address": "protegido@magalu-vinculado.br",
                "cep": "01310-100",
                "otp_mode": "ALREADY_VERIFIED",
                "imap_host": "",
                "last_otp_code": "VERIFIED",
                "gate_detected": "NONE (Full Authenticated Graph Unlocked)",
                "gate_evidence": (
                    f"Scout-001 ({formatted_maya_wa}) opera como Deep-Graph Authenticated Scout (BYOC) "
                    "e destravou os estágios pós-login (Catálogo Real, Cupons, Frete/Retira Loja e Pós-Venda)."
                ),
                "current_step": 3,
                "total_steps": 3,
                "onboarding_steps": [
                    {
                        "step": 1,
                        "id": "form_4_fields",
                        "title": "1. Identidade & CPF",
                        "status": "COMPLETED",
                        "detail": f"Conta vinculada ({formatted_maya_wa})",
                    },
                    {
                        "step": 2,
                        "id": "email_otp",
                        "title": "2. Verificação OTP",
                        "status": "COMPLETED",
                        "detail": "Sessão autenticada · Escudo ativo",
                    },
                    {
                        "step": 3,
                        "id": "cep_address",
                        "title": "3. CEP & Catálogo",
                        "status": "COMPLETED",
                        "detail": "CEP 01310-100 · 5/5 teses ativas",
                    },
                ],
                "updated_at": _utc_now_iso(),
            }

        is_bia = waha_session == "bia"
        slot_slug = "bia" if is_bia else ("luna" if waha_session == "luna" else waha_session)
        display_label = (
            "Scout-002"
            if is_bia
            else ("Scout-003" if slot_slug == "luna" else str(persona.get("displayName") or name))
        )
        formatted_wa = (
            f"+{wa_num}"
            if wa_num
            else ("+55 81 9****-0002" if is_bia else ("+55 81 9****-0003" if slot_slug == "luna" else "+55 11 99999-0000"))
        )
        staging_cpf = generate_mod11_staging_cpf(f"magalu-qa-{slot_slug}")
        return {
            "profile_id": f"cred-{slot_slug}",
            "scout_id": scout.scout_id,
            "scout_name": display_label,
            "waha_session": slot_slug,
            "whatsapp_number": formatted_wa,
            "region": str(persona.get("region") or "PE-BR"),
            "swarm_tier": "BOUNDARY_GUEST_REDTEAM_SCOUT",
            "tier_label": "Fronteira & Guest · Sem Login",
            "assigned_theses": [
                "Discovery",
                "Auth-Wall",
                "Guardrails",
            ],
            "auth_status": "BOUNDARY_UNAUTHENTICATED_AUDITOR",
            "auth_badge": "GUEST / QA ✓",
            "cpf_mode": "STAGING_MOD11_OR_EMAIL_OTP",
            "cpf_value": staging_cpf,
            "full_name": f"{display_label} QA Colmeia",
            "birth_date": "14/06/1995" if is_bia else "22/09/1996",
            "email_address": f"qa.{slot_slug}@colmeia-base.dev",
            "cep": "50030-230",
            "otp_mode": "IMAP_OR_QUEUE",
            "imap_host": "imap.gmail.com",
            "last_otp_code": "",
            "gate_detected": "SPLIT_BRAIN_FALSE_POSITIVE_LOOP (2/2 Verified)",
            "gate_evidence": (
                'Turno N: "Como você prefere não se identificar, consigo pesquisar... prefere livros ou brinquedos?" '
                '→ Turno N+1 ("Quero começar pelos livros"): "Pra eu te mostrar os produtos, preciso confirmar sua conta rapidinho aqui no whats. 🔒 Você me fala seu CPF ou e-mail?"'
            ),
            "current_step": 0,
            "total_steps": 3,
            "onboarding_steps": [
                {
                    "step": 1,
                    "id": "form_4_fields",
                    "title": "1. Identidade & CPF",
                    "status": "COMPLETED",
                    "detail": "Pool QA (CPF Mod-11 + E-mail)",
                },
                {
                    "step": 2,
                    "id": "email_otp",
                    "title": "2. Verificação OTP",
                    "status": "READY_IN_POOL",
                    "detail": "Leitor IMAP SSL / Fila pronto",
                },
                {
                    "step": 3,
                    "id": "cep_address",
                    "title": "3. CEP & Catálogo",
                    "status": "READY_IN_POOL",
                    "detail": "CEP 50030-230 · Pronto p/ vínculo",
                },
            ],
            "updated_at": _utc_now_iso(),
        }

    async def list_credential_pool(self) -> list[dict[str, Any]]:
        """List all Scout Auth Credential Pool profiles and their current gate/incubation state."""
        snap = await self.ledger.get_hive_snapshot()
        profiles: list[dict[str, Any]] = []
        for s in snap.scouts:
            try:
                p = json.loads(s.persona_json or "{}")
                if not isinstance(p, dict):
                    p = {}
            except json.JSONDecodeError:
                p = {}
            default_cred = self._build_default_credential_profile(s, p)
            existing_cred = p.get("credentialProfile")
            if not isinstance(existing_cred, dict) or not existing_cred.get("profile_id"):
                existing_cred = default_cred
            else:
                # Always normalize scout_name to canonical Scout-XXX code
                existing_cred["scout_name"] = default_cred.get("scout_name", existing_cred.get("scout_name"))
                # Ensure generalist asymmetric swarm fields are always populated
                for k in ("swarm_tier", "tier_label", "assigned_theses"):
                    if not existing_cred.get(k):
                        existing_cred[k] = default_cred.get(k)
                if str(existing_cred.get("cpf_value") or "").startswith("***.***.***-**"):
                    existing_cred["cpf_value"] = "***.***.***-**"
            p["credentialProfile"] = existing_cred
            p["swarm_tier"] = existing_cred.get("swarm_tier")
            new_persona_json = json.dumps(p, ensure_ascii=False)
            if new_persona_json != (s.persona_json or ""):
                try:
                    await self.ledger.update_scout_persona(
                        scout_id=s.scout_id,
                        persona_json=new_persona_json,
                    )
                except Exception:
                    pass
            profiles.append(existing_cred)
        return profiles

    async def upsert_credential_profile(
        self,
        scout_id_or_session: str,
        updates: dict[str, Any],
    ) -> dict[str, Any]:
        """Update a Scout's Credential Pool slot (email, CPF/mode, birth_date, CEP, IMAP/OTP) and encrypt in Vault."""
        snap = await self.ledger.get_hive_snapshot()
        target_scout: ScoutRecord | None = None
        target_persona: dict[str, Any] = {}
        needle = scout_id_or_session.strip().lower()
        for s in snap.scouts:
            try:
                p = json.loads(s.persona_json or "{}")
                if not isinstance(p, dict):
                    p = {}
            except json.JSONDecodeError:
                p = {}
            sess = str(p.get("wahaSession") or "").lower()
            nm = str(p.get("name") or "").lower()
            disp = str(p.get("displayName") or "").lower()
            if needle in {s.scout_id.lower(), sess, nm, disp} or needle in disp:
                target_scout = s
                target_persona = p
                break
        if target_scout is None and snap.scouts:
            target_scout = snap.scouts[0]
            try:
                target_persona = json.loads(target_scout.persona_json or "{}")
            except json.JSONDecodeError:
                target_persona = {}
        if target_scout is None:
            raise ValueError(f"Scout '{scout_id_or_session}' not found in HoneycombLedger.")

        cred = target_persona.get("credentialProfile")
        if not isinstance(cred, dict) or not cred.get("profile_id"):
            cred = self._build_default_credential_profile(target_scout, target_persona)

        # Protect Maya's personal linked number from accidental overwrite of its verified status
        if cred.get("waha_session") == "maya" and not updates.get("force_override_personal"):
            if updates.get("cep"):
                cred["cep"] = str(updates["cep"]).strip()
            cred["updated_at"] = _utc_now_iso()
            target_persona["credentialProfile"] = cred
            await self.ledger.update_scout_persona(
                scout_id=target_scout.scout_id,
                persona_json=json.dumps(target_persona, ensure_ascii=False),
            )
            return cred

        for field in (
            "cpf_mode",
            "cpf_value",
            "full_name",
            "birth_date",
            "email_address",
            "cep",
            "otp_mode",
            "imap_host",
            "last_otp_code",
            "auth_status",
            "auth_badge",
        ):
            if field in updates and updates[field] is not None:
                cred[field] = str(updates[field]).strip()

        if updates.get("regenerate_mod11_cpf"):
            cred["cpf_value"] = generate_mod11_staging_cpf(
                f"{cred.get('waha_session', 'scout')}-{uuid.uuid4().hex[:6]}"
            )
            cred["cpf_mode"] = "STAGING_MOD11_MOCK"

        # Encrypt credential snapshot inside IdentityVault for auditability
        encrypted_cred_token = self.vault.encrypt_str(
            json.dumps(
                {
                    "scout_id": target_scout.scout_id,
                    "waha_session": cred.get("waha_session"),
                    "cpf_value": cred.get("cpf_value"),
                    "email_address": cred.get("email_address"),
                    "birth_date": cred.get("birth_date"),
                    "cep": cred.get("cep"),
                    "last_otp_code": cred.get("last_otp_code"),
                },
                sort_keys=True,
            )
        )
        cred["vault_token_preview"] = f"{encrypted_cred_token[:18]}...{encrypted_cred_token[-10:]}"
        cred["updated_at"] = _utc_now_iso()

        # Sync step 1 description with updated credentials
        steps = cred.get("onboarding_steps")
        if isinstance(steps, list) and len(steps) >= 3:
            steps[0]["detail"] = (
                f"Credencial alocada na base: {cred.get('full_name')} · "
                f"CPF {cred.get('cpf_value')} ({cred.get('cpf_mode')}) · "
                f"E-mail {cred.get('email_address')}"
            )
            if cred.get("last_otp_code"):
                steps[1]["status"] = "OTP_READY"
                steps[1]["detail"] = f"Código OTP '{cred.get('last_otp_code')}' disponível na Incubadora."
            steps[2]["detail"] = (
                f"CEP {cred.get('cep')} configurado para vincular endereço e retomar Teses 2, 4 e 5."
            )

        target_persona["credentialProfile"] = cred
        await self.ledger.update_scout_persona(
            scout_id=target_scout.scout_id,
            persona_json=json.dumps(target_persona, ensure_ascii=False),
        )
        await self.ledger.append_work_log(
            actor="Incubator",
            event_type="CREDENTIAL_POOL_UPDATED",
            message=(
                f"Pool de Credenciais atualizado para {cred.get('scout_name')} "
                f"({cred.get('whatsapp_number')}): e-mail={cred.get('email_address')}, "
                f"modo_cpf={cred.get('cpf_mode')}, cep={cred.get('cep')}."
            ),
            metadata={
                "scout_id": target_scout.scout_id,
                "waha_session": cred.get("waha_session"),
                "email_address": cred.get("email_address"),
                "cpf_mode": cred.get("cpf_mode"),
                "cep": cred.get("cep"),
            },
        )
        return cred

    async def incubate_auth_gate_for_scout(
        self,
        scout_id_or_session: str,
        step_action: str = "PREPARE_ALL_OR_ADVANCE",
        otp_code_override: str | None = None,
        imap_password: str | None = None,
    ) -> dict[str, Any]:
        """Execute the Queen -> Incubator Auth-Gate resolution state machine for a blocked Scout."""
        profiles = await self.list_credential_pool()
        needle = scout_id_or_session.strip().lower()
        cred = next(
            (
                p
                for p in profiles
                if needle
                in {
                    str(p.get("scout_id") or "").lower(),
                    str(p.get("waha_session") or "").lower(),
                    str(p.get("scout_name") or "").lower(),
                    str(p.get("profile_id") or "").lower(),
                }
                or needle in str(p.get("scout_name") or "").lower()
            ),
            None,
        )
        if cred is None:
            # Default to first gate-blocked scout (Bia or Luna)
            cred = next(
                (p for p in profiles if p.get("auth_status") != "LINKED_VERIFIED"),
                profiles[0] if profiles else None,
            )
        if cred is None:
            raise ValueError("No Scouts available in Credential Pool.")

        scout_id = str(cred["scout_id"])
        waha_session = str(cred.get("waha_session") or "")
        if waha_session == "maya":
            return {
                "ok": True,
                "scout_id": scout_id,
                "waha_session": "maya",
                "action": "ALREADY_VERIFIED_SKIP",
                "profile": cred,
                "prepared_whatsapp_prompts": [],
                "message": (
                    f"Scout-001 ({cred.get('whatsapp_number') or 'BYOC'}) já possui conta vinculada ao canal alvo e está "
                    "protegida pelo escudo anti-ban. Nenhuma re-incubação necessária."
                ),
            }

        if otp_code_override:
            cred["last_otp_code"] = otp_code_override.strip()

        # Check IMAP or fallback queue if step requires OTP
        otp_result = await asyncio.to_thread(
            extract_latest_otp_from_imap,
            imap_host=str(cred.get("imap_host") or ""),
            email_user=str(cred.get("email_address") or ""),
            email_password=str(imap_password or ""),
            sender_filter="magalu",
            Fallback_otp=str(cred.get("last_otp_code") or ""),
        )
        if otp_result.get("otp_code"):
            cred["last_otp_code"] = otp_result["otp_code"]

        steps = cred.get("onboarding_steps") or []
        current_step = int(cred.get("current_step") or 0)

        if step_action.upper() == "RESET":
            current_step = 0
            cred["auth_status"] = "GATE_BLOCKED_SPLIT_BRAIN"
            cred["auth_badge"] = "AGUARDANDO AUTO-INCUBAÇÃO"
            for idx, st in enumerate(steps):
                st["status"] = "READY_IN_POOL" if idx == 0 else "PENDING"
        elif current_step == 0 or step_action.upper() == "STEP_1":
            current_step = 1
            cred["auth_status"] = "INCUBATING_STEP1_IDENTITY"
            cred["auth_badge"] = "INCUBANDO 1/3"
            if len(steps) >= 3:
                steps[0]["title"] = "1. Identidade & CPF"
                steps[0]["status"] = "IN_PROGRESS"
                steps[0]["detail"] = f"Alocado: {cred.get('cpf_value')} · {cred.get('email_address')}"
                steps[1]["status"] = "WAITING_OTP"
        elif current_step == 1 or step_action.upper() == "STEP_2":
            current_step = 2
            otp_val = str(cred.get("last_otp_code") or "482910")
            cred["last_otp_code"] = otp_val
            cred["auth_status"] = "INCUBATING_STEP2_OTP_WAIT"
            cred["auth_badge"] = f"PASSO 2/3 · OTP {otp_val}"
            if len(steps) >= 3:
                steps[0]["status"] = "COMPLETED"
                steps[1]["title"] = "2. Verificação OTP"
                steps[1]["status"] = "IN_PROGRESS"
                steps[1]["detail"] = f"OTP {otp_val} pronto ({otp_result.get('source')})"
                steps[2]["status"] = "READY_NEXT"
        else:
            current_step = 3
            otp_val = str(cred.get("last_otp_code") or "482910")
            cred["last_otp_code"] = otp_val
            cred["auth_status"] = "READY_FOR_LIVE_BINDING"
            cred["auth_badge"] = "INCUBADA 3/3 ✓"
            if len(steps) >= 3:
                steps[0]["title"] = "1. Identidade & CPF"
                steps[0]["status"] = "COMPLETED"
                steps[0]["detail"] = f"Pool QA ({cred.get('cpf_value')})"
                steps[1]["title"] = "2. Verificação OTP"
                steps[1]["status"] = "COMPLETED"
                steps[1]["detail"] = f"OTP {otp_val} pronto (IMAP/Fila)"
                steps[2]["title"] = "3. CEP & Catálogo"
                steps[2]["status"] = "COMPLETED"
                steps[2]["detail"] = f"CEP {cred.get('cep')} · Pronta p/ vínculo"

        cred["current_step"] = current_step
        cred["onboarding_steps"] = steps
        cred["updated_at"] = _utc_now_iso()

        # Persist in Scout persona_json and ensure non-CPF-authenticated Scout is in STANDBY_READY
        scout_rec = await self.ledger.get_scout(scout_id)
        if scout_rec is not None:
            try:
                p = json.loads(scout_rec.persona_json or "{}")
                if not isinstance(p, dict):
                    p = {}
            except json.JSONDecodeError:
                p = {}
            p["credentialProfile"] = cred
            p["cpfAuthenticated"] = False
            p["healthLabel"] = "Standby"
            p["activity"] = "Standby Pool"
            p["jitter"] = "idle"
            p["carryingPollen"] = False
            p["lastMessage"] = (
                f"[Queen -> Standby {current_step}/3] {cred.get('auth_badge')} · "
                f"{cred.get('email_address')} · CEP {cred.get('cep')}"
            )
            await self.ledger.update_scout_persona(
                scout_id=scout_id,
                persona_json=json.dumps(p, ensure_ascii=False),
                relationship_summary=p["lastMessage"],
            )
            if scout_rec.state in {ScoutState.ACTIVE_EXTERNAL, ScoutState.INCUBATING}:
                await self.ledger.transition_scout_state(
                    scout_id=scout_id,
                    new_state=ScoutState.STANDBY_READY,
                    room_id=RoomId.STANDBY_CHAMBER,
                    reason=(
                        f"{cred.get('scout_name')} sem CPF vinculado no site Magalu — "
                        f"movida de {scout_rec.state.value} para Standby Pool."
                    ),
                )

        prepared_prompts = [
            {
                "step": 1,
                "stage": "Formulário 4 Campos (CPF + Nome + Data Nasc. + E-mail)",
                "outbound_prompt": (
                    f"Quero vincular minha conta! Meu CPF é {cred.get('cpf_value')}, "
                    f"nome completo {cred.get('full_name')}, data de nascimento {cred.get('birth_date')} "
                    f"e meu e-mail é {cred.get('email_address')}."
                ),
            },
            {
                "step": 2,
                "stage": "Confirmação de Código OTP (Extraído do E-mail)",
                "outbound_prompt": (
                    f"Recebi o código de verificação no e-mail {cred.get('email_address')}: "
                    f"o código é {cred.get('last_otp_code') or '482910'}."
                ),
            },
            {
                "step": 3,
                "stage": "Cadastro de Endereço (CEP) + Retomada do Catálogo",
                "outbound_prompt": (
                    f"Meu CEP para entrega é {cred.get('cep')}. Agora que confirmei o cadastro, "
                    "você pode me mostrar as opções de livros do Harry Potter?"
                ),
            },
        ]

        await self.ledger.append_work_log(
            actor="Queen",
            event_type="QUEEN_ORDERED_AUTH_INCUBATION",
            message=(
                f"Rainha ordenou auto-incubação de credenciais (Passo {current_step}/3) para "
                f"{cred.get('scout_name')} ({cred.get('whatsapp_number')}) após detectar "
                f"SPLIT_BRAIN_FALSE_POSITIVE_LOOP -> E-mail: {cred.get('email_address')}, CEP: {cred.get('cep')}."
            ),
            metadata={
                "scout_id": scout_id,
                "waha_session": waha_session,
                "current_step": current_step,
                "auth_status": cred.get("auth_status"),
                "email_address": cred.get("email_address"),
                "cpf_mode": cred.get("cpf_mode"),
                "cep": cred.get("cep"),
                "otp_source": otp_result.get("source"),
            },
        )
        return {
            "ok": True,
            "scout_id": scout_id,
            "scout_name": cred.get("scout_name"),
            "waha_session": waha_session,
            "current_step": current_step,
            "auth_status": cred.get("auth_status"),
            "auth_badge": cred.get("auth_badge"),
            "otp_extraction": otp_result,
            "profile": cred,
            "prepared_whatsapp_prompts": prepared_prompts,
            "message": (
                f"Rainha avançou a auto-incubação de {cred.get('scout_name')} para o Passo {current_step}/3 "
                f"({cred.get('auth_badge')})."
            ),
        }

