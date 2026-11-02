"""Biometric cadence simulator (Human Jitter) for Scout WhatsApp interactions."""

import asyncio
import math
import random

from agents_swarm.bridge.whatsapp_client import WhatsAppTransport
from agents_swarm.models import RawTurnResponse, TypingBurst


class HumanJitterEngine:
    """Computes and executes human-like reading, thinking, and burst-typing cadence."""

    def __init__(self, rng: random.Random | None = None) -> None:
        self.rng = rng or random.Random()

    def compute_read_delay_s(self, incoming_text: str) -> float:
        """Compute T_read = words(incoming_text) / 3.8 + U(0.6s, 1.8s)."""
        words = len(incoming_text.split()) if incoming_text.strip() else 0
        saccade_jitter = self.rng.uniform(0.6, 1.8)
        return round((words / 3.8) + saccade_jitter, 4)

    def compute_think_delay_s(self) -> float:
        """Compute T_think = LogNormal(mu=0.7, sigma=0.35) clamped to [1.0s, 6.0s]."""
        raw = self.rng.lognormvariate(0.7, 0.35)
        clamped = max(1.0, min(6.0, raw))
        return round(clamped, 4)

    def compute_typing_plan(self, outgoing_text: str) -> list[TypingBurst]:
        """Split outgoing_text into 60..90 char chunks with U(3.5, 5.2) chars/s and U(0.4s, 0.9s) pauses."""
        text = outgoing_text.strip()
        if not text:
            return []

        chunks: list[str] = []
        idx = 0
        n = len(text)
        while idx < n:
            remaining = n - idx
            if remaining <= 90:
                chunks.append(text[idx:])
                break
            target_len = self.rng.randint(60, 90)
            split_at = idx + target_len
            # Try to break cleanly at whitespace within [idx + 60, min(n, idx + 90)]
            window = text[idx + 60 : min(n, idx + 90)]
            last_space = window.rfind(" ")
            if last_space != -1:
                split_at = idx + 60 + last_space + 1
            chunk_str = text[idx:split_at]
            if len(chunk_str) < 60 and split_at < n:
                split_at = min(n, idx + 60)
                chunk_str = text[idx:split_at]
            chunks.append(chunk_str)
            idx = split_at

        bursts: list[TypingBurst] = []
        total_chunks = len(chunks)
        for i, chunk in enumerate(chunks):
            cps = self.rng.uniform(3.5, 5.2)
            typing_duration = round(len(chunk) / cps, 4)
            is_last = i == (total_chunks - 1)
            pause_after = 0.0 if is_last else round(self.rng.uniform(0.4, 0.9), 4)
            bursts.append(
                TypingBurst(
                    chunk_text=chunk,
                    typing_duration_s=typing_duration,
                    pause_after_s=pause_after,
                )
            )
        return bursts

    async def execute_humanized_turn(
        self,
        transport: WhatsAppTransport,
        scout_id: str,
        target_id: str,
        incoming_text: str,
        outgoing_text: str,
        sleep_scale: float = 1.0,
    ) -> RawTurnResponse:
        """Execute biometric read/think/composing delays and send the message."""
        scale = max(0.0, float(sleep_scale))
        is_live = bool(getattr(transport, "is_live_mode", False))
        if is_live and hasattr(transport, "resolve_safe_target_number"):
            try:
                safe_digits = transport.resolve_safe_target_number(target_id)
                if hasattr(transport, "_last_target_digits_by_scout"):
                    transport._last_target_digits_by_scout[scout_id] = safe_digits
            except Exception:
                pass

        read_delay = self.compute_read_delay_s(incoming_text)
        think_delay = self.compute_think_delay_s()
        if scale > 0.0 and not math.isclose(scale, 0.0):
            if is_live and incoming_text.strip():
                await asyncio.sleep(read_delay * scale)
                await transport.send_read_receipt(
                    scout_id, "last-inbound", read_delay * scale
                )
                await asyncio.sleep(think_delay * scale)
            else:
                await asyncio.sleep((read_delay + think_delay) * scale)

        bursts = self.compute_typing_plan(outgoing_text)
        for burst in bursts:
            await transport.send_composing(scout_id, burst.typing_duration_s)
            if scale > 0.0:
                if is_live:
                    if burst.pause_after_s > 0.0:
                        await asyncio.sleep(burst.pause_after_s * scale)
                else:
                    await asyncio.sleep(
                        (burst.typing_duration_s + burst.pause_after_s) * scale
                    )

        return await transport.send_and_receive(scout_id, target_id, outgoing_text)
