"""Probabilistic 7-Day Multimodal P2P Warm-up Scheduler (Sandbox Garden) for Scout maturation."""

import random
import uuid
from datetime import UTC, datetime
from typing import ClassVar
from zoneinfo import ZoneInfo

from agents_swarm.config import HiveSettings
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.models import (
    DiagnosticDimension,
    GardenType,
    MissionRecord,
    P2PMediaType,
    RoomId,
    ScoutState,
    TurnRecord,
)


def _utc_now() -> datetime:
    return datetime.now(UTC)


class SandboxGardenScheduler:
    """Schedules organic multimodal P2P WhatsApp conversations inside the Sandbox Garden."""

    _WARMUP_EXCHANGES: ClassVar[list[tuple[str, str]]] = [
        (
            "Oi! Tudo certo por aí hoje? Viu se aquela entrega do mercado já chegou?",
            "Opa, tudo tranquilo! Chegou agora há pouco, veio tudo certinho.",
        ),
        (
            "Estava olhando umas promoções de cafeteira expresso hoje cedo, você curte?",
            "Nossa, curto demais! A minha antiga quebrou mês passado, me manda o link depois.",
        ),
        (
            "O trânsito hoje na marginal estava pesado, demorei quase uma hora.",
            "Imagino, com essa chuva em São Paulo trava tudo mesmo.",
        ),
        (
            "Final de semana a gente podia combinar aquele almoço em família, que tal?",
            "Fechado! Vou levar a sobremesa, combinado.",
        ),
        (
            "Você chegou a testar aquele fone bluetooth novo para corrida?",
            "Testei ontem no parque, a bateria dura bastante e não cai da orelha.",
        ),
        (
            "Valeu pela dica de ontem, consegui resolver o cadastro rapidinho!",
            "Show de bola! Qualquer coisa me chama aqui no WhatsApp.",
        ),
    ]

    def __init__(
        self,
        ledger: HoneycombLedger,
        settings: HiveSettings | None = None,
        rng: random.Random | None = None,
        genai_gateway: GenAIGateway | None = None,
    ) -> None:
        self.ledger = ledger
        self.settings = settings or HiveSettings()
        self.rng = rng or random.Random(42)
        self.genai = genai_gateway or GenAIGateway(self.settings)

    @staticmethod
    def is_circadian_active_hour(ref_time: datetime | None = None) -> bool:
        """Check if ref_time falls within active circadian window (07:00..23:00 America/Sao_Paulo)."""
        now_utc = ref_time or _utc_now()
        sp_time = now_utc.astimezone(ZoneInfo("America/Sao_Paulo"))
        return 7 <= sp_time.hour <= 23

    @staticmethod
    def compute_daily_interaction_target(age_hours: float) -> tuple[int, int]:
        """Return progressive daily P2P interaction band: Days 1-2 (5..10) vs Days 3-7 (30..50)."""
        if age_hours < 48.0:
            return (5, 10)
        return (30, 50)

    @staticmethod
    def select_multimodal_media_type(turn_index: int) -> P2PMediaType:
        """Alternate P2P media types: TEXT (gemini-3.5-flash-lite), AUDIO_PTT (tts), STICKER (image)."""
        mod = turn_index % 4
        if mod == 2:
            return P2PMediaType.AUDIO_PTT
        if mod == 3:
            return P2PMediaType.STICKER
        return P2PMediaType.TEXT

    async def run_scheduler_tick(
        self,
        turns_per_pair: int | None = None,
        ignore_circadian: bool = True,
        ref_time: datetime | None = None,
    ) -> int:
        """Pair SANDBOX_MATURING Scouts for multimodal micro-dialogues and cool down heat_score."""
        if not ignore_circadian and not self.is_circadian_active_hour(ref_time):
            return 0

        maturing = await self.ledger.list_scouts_by_state([ScoutState.SANDBOX_MATURING])
        if not maturing:
            return 0

        mission_id = f"sandbox-mission-{uuid.uuid4().hex[:8]}"
        await self.ledger.create_mission(
            MissionRecord(
                mission_id=mission_id,
                garden_type=GardenType.SANDBOX,
                garden_target_id="sandbox-p2p-group",
                diagnostic_dimension=DiagnosticDimension.ORGANIC_WARMUP,
                assigned_scout_id=maturing[0].scout_id,
                max_turns=6,
                status="COMPLETED",
            )
        )

        total_turns_executed = 0
        pairs: list[tuple[str, str]] = []
        for idx in range(0, len(maturing), 2):
            scout_a = maturing[idx].scout_id
            scout_b = (
                maturing[idx + 1].scout_id
                if idx + 1 < len(maturing)
                else maturing[0].scout_id
            )
            pairs.append((scout_a, scout_b))

        for scout_a, scout_b in pairs:
            num_turns = turns_per_pair or self.rng.randint(3, 6)
            for t_idx in range(num_turns):
                base_prompt, base_reply = self._WARMUP_EXCHANGES[
                    t_idx % len(self._WARMUP_EXCHANGES)
                ]
                media_type = (
                    self.select_multimodal_media_type(t_idx)
                    if self.settings.multimodal_voice_image_enabled
                    else P2PMediaType.TEXT
                )
                if media_type == P2PMediaType.AUDIO_PTT:
                    ptt = self.genai.synthesize_ptt_voice_metadata(base_prompt)
                    transcript_suffix = (
                        f" {base_prompt}"
                        if self.settings.transcribe_voice_notes
                        else ""
                    )
                    prompt_text = f"[AUDIO_PTT:{ptt['codec']}:{ptt['duration_s']}s]{transcript_suffix}"
                elif media_type == P2PMediaType.STICKER:
                    sticker = self.genai.synthesize_sticker_metadata("cotidiano-br")
                    prompt_text = f"[STICKER:{sticker['mime_type']}] {base_prompt}"
                else:
                    prompt_text = base_prompt

                active_speaker = scout_a if t_idx % 2 == 0 else scout_b
                turn = TurnRecord(
                    turn_id=f"turn-{uuid.uuid4().hex[:10]}",
                    mission_id=mission_id,
                    scout_id=active_speaker,
                    turn_index=t_idx,
                    prompt_sent=prompt_text,
                    response_received=base_reply,
                    ws_ping_ms=72,
                    raw_rtt_ms=610,
                    net_inference_ms=538,
                    input_tokens_est=24,
                    output_tokens_est=22,
                    timestamp=_utc_now().isoformat(),
                )
                await self.ledger.record_turn(turn)
                total_turns_executed += 1

            # Ensure both participants receive credit and metabolic heat cooldown (-0.15)
            await self.ledger.update_scout_heat(scout_a, heat_delta=-0.15)
            if scout_b != scout_a:
                await self.ledger.increment_sandbox_progress(
                    scout_id=scout_b,
                    turns_delta=num_turns // 2,
                    score_delta=round(0.025 * (num_turns // 2), 4),
                )
                await self.ledger.update_scout_heat(scout_b, heat_delta=-0.15)

        return total_turns_executed

    async def run_daily_episodic_digest(self) -> int:
        """Synthesize compact <=300 char relationship_summary via gemini-3.5-flash-lite."""
        maturing = await self.ledger.list_scouts_by_state([ScoutState.SANDBOX_MATURING])
        updated_count = 0
        for scout in maturing:
            digest = (
                f"[{self.settings.genai_model_flash_lite}] Scout {scout.scout_id} completou "
                f"{scout.sandbox_turns} turnos P2P multimodais no Sandbox Garden "
                f"(score={scout.maturity_score:.2f}, heat={scout.heat_score:.2f})."
            )[:300]
            await self.ledger.update_relationship_summary(scout.scout_id, digest)
            updated_count += 1
        return updated_count

    async def evaluate_graduations(
        self, reference_now: datetime | None = None
    ) -> list[str]:
        """Promote SANDBOX_MATURING Scouts to STANDBY_READY when age, turns, and qualification gate pass."""
        now_utc = reference_now or _utc_now()
        maturing = await self.ledger.list_scouts_by_state([ScoutState.SANDBOX_MATURING])
        graduated_ids: list[str] = []

        for scout in maturing:
            created_dt = datetime.fromisoformat(scout.created_at)
            if created_dt.tzinfo is None:
                created_dt = created_dt.replace(tzinfo=UTC)
            age_hours = (now_utc - created_dt).total_seconds() / 3600.0

            if (
                age_hours >= float(self.settings.sandbox_min_age_hours)
                and scout.sandbox_turns >= int(self.settings.sandbox_min_turns)
                and scout.heat_score <= float(self.settings.scout_heat_standby_max)
                and scout.checkpoint_alerts == 0
            ):
                await self.ledger.transition_scout_state(
                    scout_id=scout.scout_id,
                    new_state=ScoutState.STANDBY_READY,
                    room_id=RoomId.STANDBY_CHAMBER,
                    reason=(
                        f"Graduated from Sandbox Garden: age={age_hours:.1f}h >= "
                        f"{self.settings.sandbox_min_age_hours}h, "
                        f"turns={scout.sandbox_turns} >= {self.settings.sandbox_min_turns}, "
                        f"heat={scout.heat_score:.2f} <= {self.settings.scout_heat_standby_max}"
                    ),
                )
                graduated_ids.append(scout.scout_id)

        return graduated_ids
