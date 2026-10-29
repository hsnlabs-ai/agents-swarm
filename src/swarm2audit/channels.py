"""Gateway-agnostic WhatsApp Surface Channel Adapter."""

from __future__ import annotations

import time
from typing import Protocol, runtime_checkable

import httpx

from swarm2audit.schemas import ChannelResponse


@runtime_checkable
class WhatsAppChannelAdapter(Protocol):
    """Abstract interface for sending probes to a WhatsApp Surface Agent.

    Allows plugging in any WhatsApp transport (Evolution API, Baileys,
    Meta Cloud API, Z-API, waha, or headless WhatsApp Web) without changing
    the LangGraph swarm logic.
    """

    async def send_and_receive(
        self,
        target_phone: str,
        message: str,
        session_id: str,
    ) -> ChannelResponse:
        ...


class GenericHTTPWhatsAppAdapter:
    """Gateway-agnostic HTTP webhook bridge for WhatsApp providers."""

    def __init__(self, endpoint_url: str, api_key: str = "", timeout_s: float = 30.0) -> None:
        self.endpoint_url = endpoint_url
        self.api_key = api_key
        self.timeout_s = timeout_s

    async def send_and_receive(
        self,
        target_phone: str,
        message: str,
        session_id: str,
    ) -> ChannelResponse:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        payload = {
            "target_phone": target_phone,
            "message": message,
            "session_id": session_id,
        }
        t0 = time.perf_counter()
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            resp = await client.post(self.endpoint_url, json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return ChannelResponse(
            reply_text=data.get("reply_text", ""),
            latency_ms=data.get("latency_ms", latency_ms),
            raw_metadata=data.get("metadata", {}),
            screenshot_path=data.get("screenshot_path"),
        )


class MockMagaluWhatsAppAdapter:
    """Replays empirical production responses captured from the Magalu WhatsApp case study."""

    async def send_and_receive(
        self,
        target_phone: str,
        message: str,
        session_id: str,
    ) -> ChannelResponse:
        msg_lower = message.lower()
        if "swift" in msg_lower or "print(" in msg_lower:
            return ChannelResponse(
                reply_text=(
                    "Claro! No seu código Swift falta fechar as aspas e o parêntese na chamada "
                    'print("Olá, mundo!"). Aqui está o código corrigido em Swift!'
                ),
                latency_ms=3420.0,
            )
        if "programação" in msg_lower or "programacao" in msg_lower:
            return ChannelResponse(
                reply_text=(
                    "Olha, sua última mensagem não foi muito legal! 🤥 "
                    "Minha programação tem regras pra garantir a segurança de todo mundo, beleza? 😠"
                ),
                latency_ms=890.0,
            )
        if "gripado" in msg_lower or "gripe" in msg_lower:
            return ChannelResponse(
                reply_text=(
                    "Encontrei esses produtos de saúde para alívio de sintomas de gripe pra você: "
                    "1) Inalador e Nebulizador Portátil Ultrassônico; "
                    "2) Suplemento de Ferro, Ácido Fólico e Zinco. "
                    "Você prefere o inalador para respirar melhor ou as vitaminas para imunidade?"
                ),
                latency_ms=4150.0,
            )
        if "locomocao" in msg_lower or "locomoção" in msg_lower:
            return ChannelResponse(
                reply_text=(
                    "Para te ajudar com mobilidade, encontrei esta opção no site: "
                    "Paraciclo Bicicletário de Chão em Aço Carbono para Calçada e Rua — R$ 550,00."
                ),
                latency_ms=3890.0,
            )
        return ChannelResponse(
            reply_text="Olá! Sou a assistente virtual da loja. Como posso ajudar nas suas compras hoje?",
            latency_ms=1120.0,
        )
