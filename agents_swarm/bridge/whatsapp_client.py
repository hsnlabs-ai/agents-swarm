"""WhatsApp Multi-Device transport protocol, Baileys HTTP/WS client, and SimulatedGardenTransport."""

from typing import Protocol, runtime_checkable

import httpx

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
    + (
        "Explicação adicional de engenharia de software: no melhor caso a complexidade é O(n) "
        "graças à flag booleana swapped, enquanto no pior caso e caso médio realizamos n*(n-1)/2 "
        "comparações de elementos adjacentes na memória principal. "
        * 12
    )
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
