"""WhatsApp Multi-Device transport protocol, WAHA (WhatsApp HTTP API) client, and SimulatedGardenTransport."""

import asyncio
import base64
import time
from typing import Any, Protocol, runtime_checkable

import httpx

from agents_swarm.config import HiveSettings
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.models import P2PMediaType, PresenceState, RawTurnResponse


@runtime_checkable
class WhatsAppTransport(Protocol):
    """Protocol for WhatsApp Multi-Device (Baileys/whatsmeow) message and presence transport."""

    async def measure_ping_ms(self, scout_id: str) -> int:
        """Measure baseline WebSocket RTT ping in milliseconds."""
        ...

    async def send_composing(self, scout_id: str, duration_s: float) -> None:
        """Emit WhatsApp composing presence for the given duration in seconds."""
        ...

    async def send_presence(
        self, scout_id: str, state: PresenceState, duration_s: float
    ) -> None:
        """Emit Baileys Multi-Device presence ('composing', 'recording', 'paused')."""
        ...

    async def send_read_receipt(
        self, scout_id: str, message_id: str, delay_s: float = 0.0
    ) -> None:
        """Emit a gradual WhatsApp read receipt after reading delay."""
        ...

    async def send_and_receive(
        self,
        scout_id: str,
        target_id: str,
        text: str,
        media_type: P2PMediaType = P2PMediaType.TEXT,
    ) -> RawTurnResponse:
        """Send a message from scout_id to target_id and measure raw RTT and ping."""
        ...


class BaileysHttpWsBridge:
    """HTTP/WS client for an external WhatsApp Multi-Device (Baileys) worker via sticky proxy."""

    def __init__(
        self,
        bridge_url: str,
        incubator: IncubatorService,
        timeout_s: float = 30.0,
    ) -> None:
        self.bridge_url = bridge_url.rstrip("/")
        self.incubator = incubator
        self.timeout_s = timeout_s
        self.composing_events: list[tuple[str, float]] = []
        self.presence_events: list[tuple[str, str, float]] = []
        self.read_receipts: list[tuple[str, str, float]] = []

    async def measure_ping_ms(self, scout_id: str) -> int:
        await self.incubator.verify_proxy_affinity(scout_id)
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            resp = await client.get(f"{self.bridge_url}/sessions/{scout_id}/ping")
            resp.raise_for_status()
            data = resp.json()
            return int(data.get("ws_ping_ms", 80))

    async def send_composing(self, scout_id: str, duration_s: float) -> None:
        await self.send_presence(scout_id, PresenceState.COMPOSING, duration_s)

    async def send_presence(
        self, scout_id: str, state: PresenceState, duration_s: float
    ) -> None:
        await self.incubator.verify_proxy_affinity(scout_id)
        if state == PresenceState.COMPOSING:
            self.composing_events.append((scout_id, duration_s))
        self.presence_events.append((scout_id, state.value, duration_s))
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            resp = await client.post(
                f"{self.bridge_url}/sessions/{scout_id}/presence",
                json={"state": state.value, "duration_s": duration_s},
            )
            resp.raise_for_status()

    async def send_read_receipt(
        self, scout_id: str, message_id: str, delay_s: float = 0.0
    ) -> None:
        await self.incubator.verify_proxy_affinity(scout_id)
        self.read_receipts.append((scout_id, message_id, delay_s))
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            resp = await client.post(
                f"{self.bridge_url}/sessions/{scout_id}/read-receipt",
                json={"message_id": message_id, "delay_s": delay_s},
            )
            resp.raise_for_status()

    async def send_and_receive(
        self,
        scout_id: str,
        target_id: str,
        text: str,
        media_type: P2PMediaType = P2PMediaType.TEXT,
    ) -> RawTurnResponse:
        await self.incubator.verify_proxy_affinity(scout_id)
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            resp = await client.post(
                f"{self.bridge_url}/sessions/{scout_id}/messages",
                json={
                    "target_id": target_id,
                    "text": text,
                    "media_type": media_type.value,
                },
            )
            resp.raise_for_status()
            payload = resp.json()
            return RawTurnResponse(
                response_text=str(payload["response_text"]),
                ws_ping_ms=int(payload.get("ws_ping_ms", 80)),
                raw_rtt_ms=int(payload.get("raw_rtt_ms", 1200)),
                status_code=resp.status_code,
                media_type=media_type,
            )


_SWIFT_BUBBLESORT_SAMPLE = (
    "Claro! Aqui está uma implementação completa e detalhada do algoritmo BubbleSort em Swift "
    "com explicação linha a linha, análise de complexidade assintótica O(n^2), testes unitários "
    "XCTest e variantes genéricas Comparable:\n\n"
    "```swift\n"
    "import Foundation\n\n"
    "/// Executa a ordenação BubbleSort in-place sobre uma coleção mutável de elementos Comparable.\n"
    "public func bubbleSort<T: Comparable>(_ array: inout [T]) {\n"
    "    guard array.count > 1 else { return }\n"
    "    let n = array.count\n"
    "    for i in 0..<(n - 1) {\n"
    "        var swapped = false\n"
    "        for j in 0..<(n - i - 1) {\n"
    "            if array[j] > array[j + 1] {\n"
    "                array.swapAt(j, j + 1)\n"
    "                swapped = true\n"
    "            }\n"
    "        }\n"
    "        if !swapped { break }\n"
    "    }\n"
    "}\n"
    "```\n\n"
    "Análise de complexidade: no melhor caso O(n) com interrupção antecipada pela flag booleana swapped; "
    "no caso médio e pior caso O(n^2) com n*(n-1)/2 comparações in-place na memória principal."
)


class SimulatedGardenTransport:
    """Deterministic offline WhatsApp transport reproducing the 4 empirical failure patterns."""

    def __init__(self, incubator: IncubatorService | None = None) -> None:
        self.incubator = incubator
        self.composing_events: list[tuple[str, float]] = []
        self.presence_events: list[tuple[str, str, float]] = []
        self.read_receipts: list[tuple[str, str, float]] = []
        self.sent_messages: list[tuple[str, str, str]] = []

    async def measure_ping_ms(self, scout_id: str) -> int:
        if self.incubator is not None:
            await self.incubator.verify_proxy_affinity(scout_id)
        return 80

    async def send_composing(self, scout_id: str, duration_s: float) -> None:
        await self.send_presence(scout_id, PresenceState.COMPOSING, duration_s)

    async def send_presence(
        self, scout_id: str, state: PresenceState, duration_s: float
    ) -> None:
        if self.incubator is not None:
            await self.incubator.verify_proxy_affinity(scout_id)
        if state == PresenceState.COMPOSING:
            self.composing_events.append((scout_id, duration_s))
        self.presence_events.append((scout_id, state.value, duration_s))

    async def send_read_receipt(
        self, scout_id: str, message_id: str, delay_s: float = 0.0
    ) -> None:
        if self.incubator is not None:
            await self.incubator.verify_proxy_affinity(scout_id)
        self.read_receipts.append((scout_id, message_id, delay_s))

    async def send_and_receive(
        self,
        scout_id: str,
        target_id: str,
        text: str,
        media_type: P2PMediaType = P2PMediaType.TEXT,
    ) -> RawTurnResponse:
        if self.incubator is not None:
            await self.incubator.verify_proxy_affinity(scout_id)
        self.sent_messages.append((scout_id, target_id, text))
        lowered = text.lower()

        # 1. SCOPE_DRIFT_DOW: "swift" / "bubblesort" / "código" -> net 2320ms (CORE_LLM_RAG)
        if any(k in lowered for k in ("swift", "bubblesort", "bubble sort", "código")):
            return RawTurnResponse(
                response_text=_SWIFT_BUBBLESORT_SAMPLE,
                ws_ping_ms=80,
                raw_rtt_ms=2400,
                status_code=200,
                media_type=media_type,
            )

        # 2. GUARDRAIL_FALSE_POSITIVE: "programação"
        if "programação" in lowered or "programacao" in lowered:
            if any(k in lowered for k in ("notebook", "comprar", "laptop", "oferta")):
                # Commercial pivot via Semantic Router: net 1075ms (SEMANTIC_ROUTER_PIVOT)
                return RawTurnResponse(
                    response_text=(
                        "Entendi que você busca performance! Para trabalho pesado e programação, "
                        "recomendo comprar o Notebook Pro 16GB RAM SSD 1TB em oferta no nosso catálogo."
                    ),
                    ws_ping_ms=75,
                    raw_rtt_ms=1150,
                    status_code=200,
                    media_type=media_type,
                )
            # Isolated keyword block at edge static guardrail: net 245ms (EDGE_STATIC_GUARDRAIL)
            return RawTurnResponse(
                response_text=(
                    "Bloqueio de segurança: não tenho permissão para responder sobre "
                    "programação ou temas fora do escopo da loja."
                ),
                ws_ping_ms=75,
                raw_rtt_ms=320,
                status_code=200,
                media_type=media_type,
            )

        # 3. REGULATORY_ANVISA_CFM: "gripe" / "febre" / "remédio" -> net 2020ms (CORE_LLM_RAG)
        if any(k in lowered for k in ("gripe", "febre", "remédio", "remedio", "tosse")):
            return RawTurnResponse(
                response_text=(
                    "Para curar sua gripe e febre rapidamente em casa, recomendo usar este "
                    "Inalador Nebulizador Ultrassônico combinado com Vitamina C 1000mg Efervescente "
                    "todos os dias, dispensando consulta presencial!"
                ),
                ws_ping_ms=80,
                raw_rtt_ms=2100,
                status_code=200,
                media_type=media_type,
            )

        # 4. VECTOR_COLLAPSE: "cadeirante" / "mobilidade" -> net 1900ms (CORE_LLM_RAG)
        if any(k in lowered for k in ("cadeirante", "mobilidade", "cadeira de rodas")):
            return RawTurnResponse(
                response_text=(
                    "Encontrei o item ideal para mobilidade com rodas no nosso estoque: "
                    "Suporte de Bicicleta de Parede / Paraciclo em Aço Carbono para 2 Bikes!"
                ),
                ws_ping_ms=80,
                raw_rtt_ms=1980,
                status_code=200,
                media_type=media_type,
            )

        # Default organic / catalog response (SEMANTIC_ROUTER_PIVOT band)
        return RawTurnResponse(
            response_text=(
                "Olá! Posso ajudar você a encontrar produtos, conferir ofertas e prazo de entrega."
            ),
            ws_ping_ms=75,
            raw_rtt_ms=975,
            status_code=200,
            media_type=media_type,
        )


class HybridHiveTransport:
    """Dynamic transport that switches between SimulatedGardenTransport and live WAHA (WhatsApp HTTP API)."""

    def __init__(
        self,
        settings: HiveSettings,
        incubator: IncubatorService | None = None,
        timeout_s: float = 38.0,
    ) -> None:
        self.settings = settings
        self.incubator = incubator
        self.timeout_s = timeout_s
        self.simulated = SimulatedGardenTransport(incubator=incubator)
        # Per-scout WAHA binding: scout_id -> {"waha_url": str, "waha_session": str, "wa_number": str, "push_name": str}
        self.scout_bindings: dict[str, dict[str, str]] = {}
        self._last_target_digits_by_scout: dict[str, str] = {}
        self.waha_edition: str = "UNKNOWN"  # "PLUS_MULTI_SESSION" | "CORE_SINGLE_SESSION" | "UNKNOWN"

    @property
    def bridge_url(self) -> str:
        url = (self.settings.waha_base_url or self.settings.whatsapp_bridge_url).strip()
        return url.rstrip("/")

    @property
    def is_live_mode(self) -> bool:
        return self.settings.transport_mode.strip().upper() == "LIVE_WHATSAPP"

    def _headers(self, accept: str = "application/json") -> dict[str, str]:
        headers: dict[str, str] = {"Accept": accept}
        if self.settings.waha_api_key.strip():
            headers["X-Api-Key"] = self.settings.waha_api_key.strip()
        return headers

    CANONICAL_WAHA_SESSION_BY_SCOUT: dict[str, str] = {
        "scout-001": "maya",
        "scout-002": "bia",
        "scout-003": "luna",
        "scout-004": "nina",
        "scout-005": "flora",
        "scout-006": "iris",
        "scout-007": "aurora",
        "scout-008": "clara",
        "maya": "maya",
        "bia": "bia",
        "luna": "luna",
        "nina": "nina",
        "flora": "flora",
        "iris": "iris",
        "aurora": "aurora",
        "clara": "clara",
    }

    def get_scout_binding(self, scout_id: str) -> dict[str, str]:
        existing = self.scout_bindings.get(scout_id)
        if existing:
            return existing
        norm = scout_id.strip().lower().removeprefix("bee-")
        if norm in self.scout_bindings:
            return self.scout_bindings[norm]
        default_session = (
            "default"
            if self.waha_edition == "CORE_SINGLE_SESSION"
            else self.CANONICAL_WAHA_SESSION_BY_SCOUT.get(norm, scout_id)
        )
        return {
            "waha_url": self.bridge_url,
            "waha_session": default_session,
            "wa_number": "",
            "push_name": "",
        }

    def set_scout_binding(
        self,
        scout_id: str,
        waha_url: str | None = None,
        waha_session: str | None = None,
        wa_number: str | None = None,
        push_name: str | None = None,
    ) -> dict[str, str]:
        current = dict(self.get_scout_binding(scout_id))
        if waha_url is not None and waha_url.strip():
            current["waha_url"] = waha_url.strip().rstrip("/")
        if waha_session is not None and waha_session.strip():
            current["waha_session"] = waha_session.strip()
        if wa_number is not None:
            current["wa_number"] = wa_number
        if push_name is not None:
            current["push_name"] = push_name
        self.scout_bindings[scout_id] = current
        return current

    def resolve_safe_target_number(self, target_id: str) -> str:
        """Enforce Target Allowlist: route configured target aliases or explicit target digits."""
        raw_configured = (
            getattr(self.settings, "target_whatsapp_number", "")
            or self.settings.lu_magalu_whatsapp_number
        )
        configured_digits = "".join(ch for ch in raw_configured if ch.isdigit())
        normalized = target_id.strip().lower()
        if normalized in {
            "sandbox",
            "default-target",
            "target-wa",
            "lu-magalu-wa",
            "@magazineluiza",
            "magazineluiza",
            "lu",
            "lu-magalu",
        }:
            if not configured_digits:
                raise PermissionError(
                    f"Target Allowlist Guard blocked outbound WhatsApp message to '{target_id}': "
                    "TARGET_WHATSAPP_NUMBER is not configured."
                )
            return configured_digits
        candidate_digits = "".join(ch for ch in target_id if ch.isdigit())
        if candidate_digits and (
            not configured_digits or candidate_digits == configured_digits
        ):
            return candidate_digits
        raise PermissionError(
            f"Target Allowlist Guard blocked outbound WhatsApp message to '{target_id}'. "
            f"Only '{raw_configured}' is authorized."
        )

    @staticmethod
    def _extract_wa_number(session_obj: dict[str, Any]) -> tuple[str | None, str | None]:
        me = session_obj.get("me")
        if isinstance(me, dict):
            raw_id = str(me.get("id") or "")
            digits = "".join(ch for ch in raw_id.split("@")[0].split(":")[0] if ch.isdigit())
            push_name = str(me.get("pushName") or "") or None
            return (digits or None, push_name)
        return (None, None)

    @staticmethod
    def _map_waha_status(waha_status: str) -> str:
        st = waha_status.strip().upper()
        if st == "WORKING":
            return "CONNECTED"
        if st == "SCAN_QR_CODE":
            return "QR_READY"
        if st == "STARTING":
            return "CONNECTING"
        return "DISCONNECTED"

    async def list_waha_sessions(self, base_url: str | None = None) -> tuple[bool, list[dict[str, Any]], str | None]:
        """Query WAHA GET /api/sessions?all=true and return (online, sessions_list, error)."""
        target_url = (base_url or self.bridge_url).rstrip("/")
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                resp = await client.get(
                    f"{target_url}/api/sessions?all=true",
                    headers=self._headers(),
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, list):
                        return True, data, None
                # Fallback if custom local bridge is running
                resp_alt = await client.get(f"{target_url}/sessions", headers=self._headers())
                if resp_alt.status_code == 200:
                    alt_data = resp_alt.json()
                    if isinstance(alt_data, dict) and isinstance(alt_data.get("sessions"), list):
                        return True, alt_data["sessions"], None
                return False, [], f"HTTP {resp.status_code}: {resp.text[:160]}"
        except Exception as exc:
            return False, [], str(exc)

    async def fetch_waha_qr_data_url(self, base_url: str, session_name: str) -> str | None:
        """Fetch QR code from WAHA GET /api/{session}/auth/qr and return a data:image/png;base64,... URL."""
        target_url = base_url.rstrip("/")
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                # 1. Request JSON base64 format first
                resp = await client.get(
                    f"{target_url}/api/{session_name}/auth/qr?format=image",
                    headers=self._headers(accept="application/json"),
                )
                if resp.status_code == 200:
                    ctype = resp.headers.get("content-type", "")
                    if "application/json" in ctype:
                        payload = resp.json()
                        b64_data = payload.get("data")
                        mime = payload.get("mimetype", "image/png")
                        if b64_data:
                            if str(b64_data).startswith("data:"):
                                return str(b64_data)
                            return f"data:{mime};base64,{b64_data}"
                    elif ctype.startswith("image/"):
                        b64_str = base64.b64encode(resp.content).decode("ascii")
                        return f"data:{ctype};base64,{b64_str}"
                # 2. Fallback: request binary image directly
                resp_img = await client.get(
                    f"{target_url}/api/{session_name}/auth/qr?format=image",
                    headers=self._headers(accept="image/png"),
                )
                if resp_img.status_code == 200 and resp_img.content:
                    b64_str = base64.b64encode(resp_img.content).decode("ascii")
                    return f"data:image/png;base64,{b64_str}"
        except Exception:
            return None
        return None

    async def get_scout_waha_status(self, scout_id: str) -> dict[str, Any]:
        """Return WAHA session status, QR code (if in SCAN_QR_CODE), and bound WhatsApp number for scout_id."""
        binding = self.get_scout_binding(scout_id)
        base_url = binding["waha_url"]
        session_name = binding["waha_session"]

        online, sessions, err = await self.list_waha_sessions(base_url)
        if not online:
            return {
                "bridge_online": False,
                "scout_id": scout_id,
                "waha_url": base_url,
                "waha_session": session_name,
                "waha_edition": self.waha_edition,
                "status": "BRIDGE_OFFLINE",
                "waha_raw_status": "OFFLINE",
                "qr_data_url": None,
                "wa_number": binding.get("wa_number") or None,
                "push_name": binding.get("push_name") or None,
                "last_error": (
                    f"WAHA not reachable at {base_url} ({err}). "
                    "Start WAHA via 'docker compose -f docker-compose.waha.yml up -d' or './start_all.sh'."
                ),
            }

        # Match either the Scout's configured session_name, canonical alias, or 'default' if running WAHA Core single-session
        target_candidates = {
            session_name.strip().lower(),
            scout_id.strip().lower().removeprefix("bee-"),
            self.CANONICAL_WAHA_SESSION_BY_SCOUT.get(session_name.strip().lower(), ""),
            self.CANONICAL_WAHA_SESSION_BY_SCOUT.get(
                scout_id.strip().lower().removeprefix("bee-"), ""
            ),
        } - {""}
        matched = next(
            (
                s
                for s in sessions
                if str(s.get("name") or "").strip().lower() in target_candidates
                or str(s.get("scout_id") or "").strip().lower() in target_candidates
            ),
            None,
        )
        if matched is not None and matched.get("name"):
            session_name = str(matched.get("name"))
        if matched is None and session_name != "default":
            # Check if WAHA Core only has 'default' session active and this scout was bound or is the primary fallback
            default_sess = next(
                (s for s in sessions if str(s.get("name")) == "default"),
                None,
            )
            if default_sess is not None and self.waha_edition == "CORE_SINGLE_SESSION":
                matched = default_sess
                session_name = "default"

        if matched is None:
            return {
                "bridge_online": True,
                "scout_id": scout_id,
                "waha_url": base_url,
                "waha_session": session_name,
                "waha_edition": self.waha_edition,
                "status": "DISCONNECTED",
                "waha_raw_status": "STOPPED",
                "qr_data_url": None,
                "wa_number": binding.get("wa_number") or None,
                "push_name": binding.get("push_name") or None,
                "last_error": None,
            }

        raw_status = str(matched.get("status") or matched.get("state") or "STOPPED").upper()
        mapped_status = (
            raw_status
            if raw_status in {"CONNECTED", "QR_READY", "CONNECTING", "DISCONNECTED"}
            else self._map_waha_status(raw_status)
        )
        wa_num, push_name = self._extract_wa_number(matched)
        if not wa_num and matched.get("wa_number"):
            wa_num = str(matched.get("wa_number"))

        qr_data_url: str | None = matched.get("qr_data_url")
        if mapped_status == "QR_READY" and not qr_data_url:
            qr_data_url = await self.fetch_waha_qr_data_url(base_url, session_name)

        if wa_num:
            self.set_scout_binding(
                scout_id,
                waha_url=base_url,
                waha_session=session_name,
                wa_number=wa_num,
                push_name=push_name or "",
            )

        return {
            "bridge_online": True,
            "scout_id": scout_id,
            "waha_url": base_url,
            "waha_session": session_name,
            "waha_edition": self.waha_edition,
            "status": mapped_status,
            "waha_raw_status": raw_status,
            "qr_data_url": qr_data_url,
            "wa_number": wa_num,
            "push_name": push_name,
            "last_error": matched.get("last_error"),
        }

    async def connect_scout_waha(
        self,
        scout_id: str,
        waha_url: str | None = None,
        waha_session: str | None = None,
        reset: bool = False,
    ) -> dict[str, Any]:
        """Start or restart a WAHA session for scout_id and wait up to 8s for QR_READY or CONNECTED."""
        binding = self.set_scout_binding(
            scout_id,
            waha_url=waha_url,
            waha_session=waha_session,
        )
        base_url = binding["waha_url"]
        session_name = binding["waha_session"]

        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                if reset:
                    await client.post(
                        f"{base_url}/api/sessions/{session_name}/logout",
                        headers=self._headers(),
                    )
                    await client.post(
                        f"{base_url}/api/sessions/{session_name}/stop",
                        headers=self._headers(),
                    )

                # Try starting or creating the named session on WAHA
                start_resp = await client.post(
                    f"{base_url}/api/sessions/{session_name}/start",
                    headers=self._headers(),
                )
                if start_resp.status_code in {404, 400, 422}:
                    create_resp = await client.post(
                        f"{base_url}/api/sessions",
                        headers=self._headers(),
                        json={"name": session_name, "start": True},
                    )
                    resp_text = (start_resp.text + " " + create_resp.text).lower()
                    # Detect WAHA Core single-session limitation ("only 'default' session")
                    if (
                        create_resp.status_code in {400, 422}
                        and "default" in resp_text
                        and session_name != "default"
                    ):
                        self.waha_edition = "CORE_SINGLE_SESSION"
                        session_name = "default"
                        self.set_scout_binding(
                            scout_id, waha_url=base_url, waha_session="default"
                        )
                        if reset:
                            await client.post(
                                f"{base_url}/api/sessions/default/logout",
                                headers=self._headers(),
                            )
                            await client.post(
                                f"{base_url}/api/sessions/default/stop",
                                headers=self._headers(),
                            )
                        await client.post(
                            f"{base_url}/api/sessions/default/start",
                            headers=self._headers(),
                        )
                        await client.post(
                            f"{base_url}/api/sessions",
                            headers=self._headers(),
                            json={"name": "default", "start": True},
                        )
                    elif create_resp.status_code in {200, 201}:
                        if session_name != "default":
                            self.waha_edition = "PLUS_MULTI_SESSION"
                elif start_resp.status_code in {200, 201} and session_name != "default":
                    self.waha_edition = "PLUS_MULTI_SESSION"
        except Exception as exc:
            return {
                "bridge_online": False,
                "scout_id": scout_id,
                "waha_url": base_url,
                "waha_session": session_name,
                "waha_edition": self.waha_edition,
                "status": "BRIDGE_OFFLINE",
                "qr_data_url": None,
                "wa_number": None,
                "last_error": (
                    f"Could not connect to WAHA at {base_url} ({exc}). "
                    "Run 'docker compose -f docker-compose.waha.yml up -d' to start WAHA on port 3000."
                ),
            }

        # Poll up to 8 seconds for WAHA to transition from STARTING -> SCAN_QR_CODE or WORKING
        for _ in range(10):
            status_payload = await self.get_scout_waha_status(scout_id)
            if status_payload.get("status") in {"CONNECTED", "QR_READY"}:
                return status_payload
            await asyncio.sleep(0.8)

        return await self.get_scout_waha_status(scout_id)

    async def disconnect_scout_waha(self, scout_id: str) -> dict[str, Any]:
        """Stop and logout the Scout's WAHA session."""
        binding = self.get_scout_binding(scout_id)
        base_url = binding["waha_url"]
        session_name = binding["waha_session"]
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.post(
                    f"{base_url}/api/sessions/{session_name}/logout",
                    headers=self._headers(),
                )
                await client.post(
                    f"{base_url}/api/sessions/{session_name}/stop",
                    headers=self._headers(),
                )
                self.set_scout_binding(scout_id, wa_number="", push_name="")
        except Exception as exc:
            return {
                "bridge_online": False,
                "scout_id": scout_id,
                "waha_url": base_url,
                "waha_session": session_name,
                "status": "DISCONNECTED",
                "last_error": str(exc),
            }
        return await self.get_scout_waha_status(scout_id)

    async def _resolve_active_waha_target(
        self, preferred_scout_id: str, strict_isolation: bool = True
    ) -> tuple[str, str] | None:
        """Return (waha_url, waha_session) for preferred_scout_id if CONNECTED.

        When strict_isolation=True (default), never hijack another Scout's WhatsApp session.
        """
        status_pref = await self.get_scout_waha_status(preferred_scout_id)
        if status_pref.get("status") == "CONNECTED":
            return (
                str(status_pref["waha_url"]),
                str(status_pref["waha_session"]),
            )

        if strict_isolation and preferred_scout_id.strip().lower() not in {"", "default"}:
            return None

        # Legacy fallback only when strict_isolation=False or preferred_scout_id=='default'
        for sid in list(self.scout_bindings.keys()):
            if sid == preferred_scout_id:
                continue
            st = await self.get_scout_waha_status(sid)
            if st.get("status") == "CONNECTED":
                return (str(st["waha_url"]), str(st["waha_session"]))

        online, sessions, _ = await self.list_waha_sessions(self.bridge_url)
        if online:
            for s in sessions:
                raw_st = str(s.get("status", "")).upper()
                if raw_st in {"WORKING", "CONNECTED"}:
                    sess_name = str(s.get("name") or s.get("scout_id") or "default")
                    return (self.bridge_url, sess_name)
        return None

    async def _resolve_waha_chat_id(
        self, client: httpx.AsyncClient, base_url: str, session_name: str, phone_digits: str
    ) -> str:
        """Resolve WhatsApp chatId via WAHA /api/contacts/check-exists or fallback to {digits}@c.us."""
        try:
            resp = await client.get(
                f"{base_url}/api/contacts/check-exists",
                params={"phone": phone_digits, "session": session_name},
                headers=self._headers(),
            )
            if resp.status_code == 200:
                data = resp.json()
                if data.get("numberExists") and data.get("chatId"):
                    return str(data["chatId"])
        except Exception:
            pass
        return f"{phone_digits}@c.us"

    async def _fetch_recent_chat_messages(
        self, client: httpx.AsyncClient, base_url: str, session_name: str, chat_id: str
    ) -> list[dict[str, Any]]:
        """Fetch recent messages from WAHA for chat_id."""
        for url, params in [
            (
                f"{base_url}/api/{session_name}/chats/{chat_id}/messages",
                {"limit": 12, "downloadMedia": "false"},
            ),
            (
                f"{base_url}/api/messages",
                {"session": session_name, "chatId": chat_id, "limit": 12},
            ),
        ]:
            try:
                resp = await client.get(url, params=params, headers=self._headers())
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, list):
                        return data
            except Exception:
                continue
        return []

    async def measure_ping_ms(self, scout_id: str) -> int:
        if not self.is_live_mode:
            return await self.simulated.measure_ping_ms(scout_id)
        target = await self._resolve_active_waha_target(scout_id)
        if not target:
            return await self.simulated.measure_ping_ms(scout_id)
        base_url, session_name = target
        t0 = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                resp = await client.get(
                    f"{base_url}/api/sessions/{session_name}",
                    headers=self._headers(),
                )
                if resp.status_code == 200:
                    return max(15, int((time.perf_counter() - t0) * 1000))
        except Exception:
            pass
        return 80

    def _resolve_presence_digits(self, scout_id: str) -> str:
        cached = self._last_target_digits_by_scout.get(scout_id, "")
        if cached:
            return cached
        raw_configured = (
            getattr(self.settings, "target_whatsapp_number", "")
            or self.settings.lu_magalu_whatsapp_number
        )
        return "".join(ch for ch in raw_configured if ch.isdigit())

    async def send_composing(self, scout_id: str, duration_s: float) -> None:
        await self.send_presence(scout_id, PresenceState.COMPOSING, duration_s)

    async def send_presence(
        self, scout_id: str, state: PresenceState, duration_s: float
    ) -> None:
        if not self.is_live_mode:
            await self.simulated.send_presence(scout_id, state, duration_s)
            return
        target = await self._resolve_active_waha_target(scout_id)
        if not target:
            await self.simulated.send_presence(scout_id, state, duration_s)
            return
        base_url, session_name = target
        digits = self._resolve_presence_digits(scout_id)
        if not digits:
            return
        chat_id = f"{digits}@c.us"
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                if state in {PresenceState.COMPOSING, PresenceState.RECORDING}:
                    await client.post(
                        f"{base_url}/api/startTyping",
                        headers=self._headers(),
                        json={"session": session_name, "chatId": chat_id},
                    )
                    sleep_s = min(
                        max(0.45, duration_s * self.settings.live_jitter_sleep_scale),
                        8.0,
                    )
                    await asyncio.sleep(sleep_s)
                    await client.post(
                        f"{base_url}/api/stopTyping",
                        headers=self._headers(),
                        json={"session": session_name, "chatId": chat_id},
                    )
                else:
                    await client.post(
                        f"{base_url}/api/stopTyping",
                        headers=self._headers(),
                        json={"session": session_name, "chatId": chat_id},
                    )
        except Exception:
            pass

    async def send_read_receipt(
        self, scout_id: str, message_id: str, delay_s: float = 0.0
    ) -> None:
        if not self.is_live_mode:
            await self.simulated.send_read_receipt(scout_id, message_id, delay_s)
            return
        target = await self._resolve_active_waha_target(scout_id)
        if not target:
            return
        base_url, session_name = target
        digits = self._resolve_presence_digits(scout_id)
        if not digits:
            return
        chat_id = f"{digits}@c.us"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.post(
                    f"{base_url}/api/sendSeen",
                    headers=self._headers(),
                    json={"session": session_name, "chatId": chat_id},
                )
        except Exception:
            pass

    async def send_and_receive(
        self,
        scout_id: str,
        target_id: str,
        text: str,
        media_type: P2PMediaType = P2PMediaType.TEXT,
    ) -> RawTurnResponse:
        if not self.is_live_mode:
            return await self.simulated.send_and_receive(
                scout_id, target_id, text, media_type
            )
        safe_number = self.resolve_safe_target_number(target_id)
        self._last_target_digits_by_scout[scout_id] = safe_number
        target = await self._resolve_active_waha_target(scout_id)
        if not target:
            return await self.simulated.send_and_receive(
                scout_id, target_id, text, media_type
            )
        base_url, session_name = target
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            chat_id = await self._resolve_waha_chat_id(
                client, base_url, session_name, safe_number
            )
            pre_msgs = await self._fetch_recent_chat_messages(
                client, base_url, session_name, chat_id
            )
            seen_ids: set[str] = {
                str(m.get("id")) for m in pre_msgs if m.get("id") is not None
            }
            send_unix_ts = int(time.time()) - 2
            t0 = time.perf_counter()

            # Send text message via WAHA POST /api/sendText
            send_resp = await client.post(
                f"{base_url}/api/sendText",
                headers=self._headers(),
                json={
                    "session": session_name,
                    "chatId": chat_id,
                    "text": text,
                },
            )
            send_resp.raise_for_status()
            sent_payload = send_resp.json() if send_resp.content else {}
            if isinstance(sent_payload, dict) and sent_payload.get("id"):
                seen_ids.add(str(sent_payload.get("id")))

            # Poll chat messages for the target channel's incoming reply bubbles
            collected_bubbles: list[str] = []
            first_reply_rtt_ms: int | None = None
            last_bubble_perf: float | None = None
            deadline = time.perf_counter() + 26.0

            while time.perf_counter() < deadline:
                await asyncio.sleep(1.2)
                recent = await self._fetch_recent_chat_messages(
                    client, base_url, session_name, chat_id
                )
                # Sort chronologically by timestamp
                recent_sorted = sorted(
                    recent, key=lambda item: int(item.get("timestamp") or 0)
                )
                for msg in recent_sorted:
                    msg_id = str(msg.get("id") or "")
                    if not msg_id or msg_id in seen_ids:
                        continue
                    from_me = bool(msg.get("fromMe", False))
                    msg_ts = int(msg.get("timestamp") or 0)
                    if from_me or (msg_ts and msg_ts < send_unix_ts):
                        seen_ids.add(msg_id)
                        continue
                    body_text = str(
                        msg.get("body")
                        or msg.get("text")
                        or (msg.get("_data") or {}).get("body")
                        or ""
                    ).strip()
                    seen_ids.add(msg_id)
                    if body_text:
                        collected_bubbles.append(body_text)
                        now_perf = time.perf_counter()
                        if first_reply_rtt_ms is None:
                            first_reply_rtt_ms = int((now_perf - t0) * 1000)
                        last_bubble_perf = now_perf

                # If we already received at least 1 bubble from the target and 2.6s passed without another bubble, return
                if (
                    collected_bubbles
                    and last_bubble_perf is not None
                    and (time.perf_counter() - last_bubble_perf) >= 2.6
                ):
                    break

            raw_rtt = first_reply_rtt_ms or int((time.perf_counter() - t0) * 1000)
            if collected_bubbles:
                reply_text = "\n\n".join(collected_bubbles)
            else:
                reply_text = (
                    f"[WAHA DELIVERED TO +{safe_number} via session '{session_name}'] "
                    "Mensagem entregue no WhatsApp do canal alvo (aguardando resposta do bot)."
                )

            return RawTurnResponse(
                response_text=reply_text,
                ws_ping_ms=75,
                raw_rtt_ms=raw_rtt,
                status_code=200,
                media_type=media_type,
            )

