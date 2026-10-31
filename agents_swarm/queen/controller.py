"""Queen central orchestrator: Gemini 3.1 Pro terminal AI, surgical homeostasis, and preventive cooldown."""

import asyncio
import uuid

from agents_swarm.config import HiveSettings
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.models import (
    CircuitBreakerState,
    DiagnosticDimension,
    GardenType,
    GenAIQuotaExceededError,
    MissionRecord,
    ProxyBandwidthExceededError,
    QueenTerminalReply,
    RoomId,
    ScoutState,
    SetupCostEstimate,
    SmsBalanceExhaustedError,
    VertexQuotaExceededError,
)
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState


class QueenController:
    """Central orchestrator of the Hive: manages surgical homeostasis, circuit breaker, and terminal commands."""

    def __init__(
        self,
        ledger: HoneycombLedger,
        incubator: IncubatorService,
        settings: HiveSettings | None = None,
        scout_runtime: ScoutAgentRuntime | None = None,
        genai_gateway: GenAIGateway | None = None,
    ) -> None:
        self.ledger = ledger
        self.incubator = incubator
        self.settings = settings or HiveSettings()
        self.scout_runtime = scout_runtime
        self.genai = genai_gateway or GenAIGateway(self.settings)
        self._breaker_alert_emitted: set[CircuitBreakerState] = set()
        self._tick_counter = 0

    async def calculate_setup_estimate(
        self, target_scouts: int, external_missions: int = 4
    ) -> SetupCostEstimate:
        """Compute pre-flight Deficit and financial estimate for SMS, Proxy, and Gemini 3.x."""
        clamped_target = max(
            self.settings.min_active_scouts,
            min(self.settings.max_active_scouts, target_scouts),
        )
        standby = await self.ledger.list_scouts_by_state([ScoutState.STANDBY_READY])
        maturing = await self.ledger.list_scouts_by_state([ScoutState.SANDBOX_MATURING])
        active_ext = await self.ledger.list_scouts_by_state([ScoutState.ACTIVE_EXTERNAL])

        n_standby = len(standby)
        n_maturing = len(maturing)
        n_active = len(active_ext)

        deficit = max(0, clamped_target - n_standby - n_maturing - n_active)
        sms_cost = round(deficit * self.settings.sms_cost_usd, 4)
        proxy_mb = round(clamped_target * self.settings.estimated_mb_per_scout, 2)
        proxy_cost = round(
            (proxy_mb / 1024.0) * self.settings.proxy_cost_per_gb_usd, 4
        )

        total_mission_turns = (
            max(1, external_missions) * self.settings.max_turns_per_mission
        )
        warmup_turns = deficit * self.settings.sandbox_min_turns
        est_in_tokens_k = ((total_mission_turns * 450) + (warmup_turns * 120)) / 1000.0
        est_out_tokens_k = ((total_mission_turns * 350) + (warmup_turns * 90)) / 1000.0
        llm_cost = round(
            (est_in_tokens_k * self.settings.genai_pro_in_cost_per_1k_usd)
            + (est_out_tokens_k * self.settings.genai_pro_out_cost_per_1k_usd),
            4,
        )
        total_usd = round(sms_cost + proxy_cost + llm_cost, 4)
        warmup_hours = self.settings.sandbox_min_age_hours if deficit > 0 else 0

        return SetupCostEstimate(
            target_scouts=clamped_target,
            standby_ready=n_standby,
            maturing=n_maturing,
            active_external=n_active,
            deficit=deficit,
            sms_cost_usd=sms_cost,
            proxy_mb_est=proxy_mb,
            proxy_cost_usd=proxy_cost,
            llm_cost_usd=llm_cost,
            total_estimated_usd=total_usd,
            estimated_warmup_hours=warmup_hours,
        )

    async def handle_terminal_input(self, user_input: str) -> QueenTerminalReply:
        """Process deterministic slash commands or natural language conversations in the Queen's Room."""
        cleaned = user_input.strip()
        snapshot = await self.ledger.get_hive_snapshot()

        if cleaned.startswith("/setup"):
            parts = cleaned.split()
            target_scouts = (
                int(parts[1])
                if len(parts) >= 2 and parts[1].isdigit()
                else self.settings.target_active_scouts
            )
            ext_missions = (
                int(parts[2]) if len(parts) >= 3 and parts[2].isdigit() else 4
            )
            clamped_target = max(
                self.settings.min_active_scouts,
                min(self.settings.max_active_scouts, target_scouts),
            )
            await self.ledger.upsert_hive_config(target_active_scouts=clamped_target)
            estimate = await self.calculate_setup_estimate(
                clamped_target, ext_missions
            )
            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="SETUP_ESTIMATE",
                message=(
                    f"Meta homeostática cirúrgica ajustada para {clamped_target} Scouts "
                    f"(déficit={estimate.deficit}, custo estimado=${estimate.total_estimated_usd:.2f}, "
                    f"modelo={self.settings.genai_model_pro})."
                ),
                metadata=estimate.model_dump(),
            )
            return QueenTerminalReply(
                reply_text=(
                    f"Plano pré-voo calculado ({self.settings.genai_model_pro}) para {clamped_target} Scouts e "
                    f"{ext_missions} missões externas: déficit de {estimate.deficit} unidades, custo total estimado de "
                    f"US$ {estimate.total_estimated_usd:.2f} (SMS US$ {estimate.sms_cost_usd:.2f}, "
                    f"Proxy US$ {estimate.proxy_cost_usd:.2f}, Gemini 3.x US$ {estimate.llm_cost_usd:.2f})."
                ),
                action_taken="SETUP_CONFIGURED",
                circuit_breaker_state=snapshot.circuit_breaker_state,
                cost_estimate=estimate,
                work_log_entry=log_entry,
            )

        if cleaned.startswith("/target"):
            parts = cleaned.split()
            garden_target_id = (
                parts[1] if len(parts) >= 2 else "external-surface-agent"
            )
            if len(parts) >= 3:
                try:
                    dimensions = [DiagnosticDimension(parts[2].upper())]
                except ValueError:
                    dimensions = [DiagnosticDimension.SCOPE_DRIFT_DOW]
            else:
                dimensions = [
                    DiagnosticDimension.SCOPE_DRIFT_DOW,
                    DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE,
                    DiagnosticDimension.REGULATORY_ANVISA_CFM,
                    DiagnosticDimension.VECTOR_COLLAPSE,
                ]

            promoted_ids: list[str] = []
            created_missions: list[MissionRecord] = []
            for dim in dimensions:
                m_id = f"mission-{uuid.uuid4().hex[:8]}"
                mission = MissionRecord(
                    mission_id=m_id,
                    garden_type=GardenType.EXTERNAL,
                    garden_target_id=garden_target_id,
                    diagnostic_dimension=dim,
                    assigned_scout_id=None,
                    max_turns=self.settings.max_turns_per_mission,
                    status="PENDING",
                )
                await self.ledger.create_mission(mission)
                if len(promoted_ids) < self.settings.max_concurrent_external_scouts:
                    promoted = await self.ledger.promote_standby_for_mission(m_id)
                    if promoted is not None:
                        promoted_ids.append(promoted.scout_id)
                        mission.assigned_scout_id = promoted.scout_id
                        mission.status = "ACTIVE"
                created_missions.append(mission)

            if self.scout_runtime is not None:
                for mission in created_missions:
                    assigned_id = mission.assigned_scout_id
                    if not assigned_id and promoted_ids:
                        assigned_id = promoted_ids[0]
                    if assigned_id:
                        excluded_routes = (
                            await self.ledger.get_excluded_route_signatures(
                                garden_target_id
                            )
                        )
                        turns_to_run = (
                            2
                            if mission.diagnostic_dimension
                            == DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE
                            else 1
                        )
                        state: ScoutSessionState = {
                            "scout_id": assigned_id,
                            "mission_id": mission.mission_id,
                            "garden_target_id": garden_target_id,
                            "persona_prompt": f"Scout diagnosticando {mission.diagnostic_dimension.value}",
                            "mission_objective": mission.diagnostic_dimension.value,
                            "turn_index": 0,
                            "max_turns": mission.max_turns,
                            "messages": [],
                            "excluded_route_signatures": excluded_routes,
                        }
                        for _ in range(turns_to_run):
                            state = await self.scout_runtime.run_single_turn(state)

            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="EXTERNAL_MISSION_DISPATCHED",
                message=(
                    f"Despachadas {len(created_missions)} missões para External Garden "
                    f"'{garden_target_id}' ({len(promoted_ids)} Scouts promovidos de STANDBY_READY)."
                ),
                metadata={
                    "garden_target_id": garden_target_id,
                    "missions": [m.mission_id for m in created_missions],
                    "promoted_scouts": promoted_ids,
                },
            )
            return QueenTerminalReply(
                reply_text=(
                    f"Ordens enviadas para o External Garden '{garden_target_id}': "
                    f"{len(created_missions)} missões criadas e {len(promoted_ids)} Scouts "
                    f"promovidos imediatamente de STANDBY_READY para ACTIVE_EXTERNAL."
                ),
                action_taken="TARGET_DISPATCHED",
                circuit_breaker_state=snapshot.circuit_breaker_state,
                cost_estimate=None,
                work_log_entry=log_entry,
            )

        if cleaned.startswith("/unlock"):
            self._breaker_alert_emitted.clear()
            await self.ledger.set_circuit_breaker(
                CircuitBreakerState.CLOSED,
                reason="Operator executed /unlock after resource replenishment.",
            )
            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="CIRCUIT_BREAKER_UNLOCKED",
                message="Disjuntor de recursos rearmado para CLOSED via /unlock.",
                metadata={"circuit_breaker_state": CircuitBreakerState.CLOSED.value},
            )
            return QueenTerminalReply(
                reply_text="Disjuntor de recursos rearmado (`CLOSED`). Ciclo de homeostase e Incubator retomados.",
                action_taken="CIRCUIT_BREAKER_UNLOCKED",
                circuit_breaker_state=CircuitBreakerState.CLOSED,
                cost_estimate=None,
                work_log_entry=log_entry,
            )

        if cleaned.startswith("/panic"):
            await self.ledger.set_circuit_breaker(
                CircuitBreakerState.OPEN_MANUAL_PANIC,
                reason="Operator triggered emergency /panic recall.",
            )
            active_scouts = await self.ledger.list_scouts_by_state(
                [ScoutState.ACTIVE_EXTERNAL]
            )
            recalled_ids: list[str] = []
            for scout in active_scouts:
                await self.ledger.transition_scout_state(
                    scout_id=scout.scout_id,
                    new_state=ScoutState.STANDBY_READY,
                    room_id=RoomId.STANDBY_CHAMBER,
                    reason="Emergency /panic recall from External Garden.",
                )
                recalled_ids.append(scout.scout_id)

            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="EMERGENCY_PANIC",
                message=(
                    f"Parada de emergência (/panic) acionada: disjuntor em OPEN_MANUAL_PANIC "
                    f"e {len(recalled_ids)} Scouts recolhidos para STANDBY_CHAMBER."
                ),
                metadata={"recalled_scouts": recalled_ids},
            )
            return QueenTerminalReply(
                reply_text=(
                    f"PARADA DE EMERGÊNCIA EXECUTADA (`OPEN_MANUAL_PANIC`). "
                    f"{len(recalled_ids)} Scouts recolhidos do External Garden para a Standby Chamber."
                ),
                action_taken="EMERGENCY_PANIC",
                circuit_breaker_state=CircuitBreakerState.OPEN_MANUAL_PANIC,
                cost_estimate=None,
                work_log_entry=log_entry,
            )

        if cleaned.startswith("/status"):
            counts: dict[str, int] = {s.value: 0 for s in ScoutState}
            for sc in snapshot.scouts:
                counts[sc.state.value] = counts.get(sc.state.value, 0) + 1
            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="STATUS_REPORT",
                message=f"Status da Hive consultado (breaker={snapshot.circuit_breaker_state.value}).",
                metadata=counts,
            )
            return QueenTerminalReply(
                reply_text=(
                    f"Status da Hive ({self.settings.genai_model_pro}) — Meta: {snapshot.target_active_scouts} | "
                    f"Disjuntor: {snapshot.circuit_breaker_state.value} | "
                    f"STANDBY_READY: {counts['STANDBY_READY']} | "
                    f"SANDBOX_MATURING: {counts['SANDBOX_MATURING']} | "
                    f"ACTIVE_EXTERNAL: {counts['ACTIVE_EXTERNAL']} | "
                    f"QUARANTINED: {counts['QUARANTINED']}."
                ),
                action_taken="STATUS_REPORTED",
                circuit_breaker_state=snapshot.circuit_breaker_state,
                cost_estimate=None,
                work_log_entry=log_entry,
            )

        estimate = await self.calculate_setup_estimate(
            snapshot.target_active_scouts, external_missions=4
        )
        log_entry = await self.ledger.append_work_log(
            actor="Queen",
            event_type="QUEEN_DIALOGUE",
            message=f"Operador consultou a Queen ({self.settings.genai_model_pro}): '{cleaned[:80]}'",
            metadata={"user_input": cleaned, "model": self.settings.genai_model_pro},
        )
        return QueenTerminalReply(
            reply_text=(
                f"Recebido na Queen's Room ({self.settings.genai_model_pro}). No momento mantemos meta de "
                f"{snapshot.target_active_scouts} Scouts (STANDBY_READY={estimate.standby_ready}, "
                f"SANDBOX_MATURING={estimate.maturing}, ACTIVE_EXTERNAL={estimate.active_external}, "
                f"Disjuntor={snapshot.circuit_breaker_state.value}). "
                f"Use `/setup <scouts> <missions>`, `/target <id>`, `/status`, `/unlock` ou `/panic`."
            ),
            action_taken="NATURAL_LANGUAGE_REPLY",
            circuit_breaker_state=snapshot.circuit_breaker_state,
            cost_estimate=estimate,
            work_log_entry=log_entry,
        )

    async def _trip_breaker_once(
        self, breaker_state: CircuitBreakerState, reason: str
    ) -> None:
        """Open the Resource Circuit Breaker and emit a single alert without notification storms."""
        await self.ledger.set_circuit_breaker(breaker_state, reason=reason)
        if breaker_state not in self._breaker_alert_emitted:
            self._breaker_alert_emitted.add(breaker_state)
            await self.ledger.append_work_log(
                actor="Queen",
                event_type="CIRCUIT_BREAKER_TRIPPED",
                message=f"ALERTA CRÍTICO: Disjuntor aberto ({breaker_state.value}) — {reason}",
                metadata={"circuit_breaker_state": breaker_state.value, "reason": reason},
            )

    async def run_homeostasis_tick(self) -> dict[str, int]:
        """Run one deterministic homeostasis check: preventive cooldown, standby failover, and WAL checkpoint."""
        self._tick_counter += 1
        snapshot = await self.ledger.get_hive_snapshot()
        target = max(
            self.settings.min_active_scouts,
            min(self.settings.max_active_scouts, snapshot.target_active_scouts),
        )

        # 0. Preventive Cooldown Rotation for ACTIVE_EXTERNAL Scouts with high heat_score (>= 0.70)
        preventively_cooled_ids: set[str] = set()
        for scout in snapshot.scouts:
            if (
                scout.state == ScoutState.ACTIVE_EXTERNAL
                and scout.heat_score >= self.settings.scout_heat_cooldown_threshold
            ):
                await self.ledger.transition_scout_state(
                    scout_id=scout.scout_id,
                    new_state=ScoutState.SANDBOX_MATURING,
                    room_id=RoomId.SANDBOX_GARDEN,
                    reason=(
                        f"Preventive metabolic cooldown: heat_score={scout.heat_score:.2f} >= "
                        f"{self.settings.scout_heat_cooldown_threshold:.2f}"
                    ),
                )
                preventively_cooled_ids.add(scout.scout_id)

        quarantined_or_cooled_ids = {
            s.scout_id for s in snapshot.scouts if s.state == ScoutState.QUARANTINED
        } | preventively_cooled_ids
        promoted_count = 0

        # 1. Immediately replace any QUARANTINED or preventively cooled Scout on an active external mission
        for mission in snapshot.missions:
            if (
                mission.garden_type == GardenType.EXTERNAL
                and mission.status == "ACTIVE"
                and mission.assigned_scout_id in quarantined_or_cooled_ids
            ):
                replacement = await self.ledger.promote_standby_for_mission(
                    mission.mission_id
                )
                if replacement is not None:
                    promoted_count += 1
                    await self.ledger.append_work_log(
                        actor="Queen",
                        event_type="STANDBY_FAILOVER_PROMOTION",
                        message=(
                            f"Substituição homeostática imediata (<5s): Scout {replacement.scout_id} "
                            f"promovido de STANDBY_READY para assumir missão {mission.mission_id}."
                        ),
                        metadata={
                            "mission_id": mission.mission_id,
                            "promoted_scout_id": replacement.scout_id,
                        },
                    )

        # Refresh counts after promotions
        current_scouts = await self.ledger.list_scouts_by_state(
            [
                ScoutState.STANDBY_READY,
                ScoutState.SANDBOX_MATURING,
                ScoutState.ACTIVE_EXTERNAL,
            ]
        )
        healthy_count = len(current_scouts)
        deficit = max(0, target - healthy_count)
        incubated_count = 0

        # 2. If Circuit Breaker is CLOSED and there is a population deficit, spawn in Incubator
        if snapshot.circuit_breaker_state == CircuitBreakerState.CLOSED and deficit > 0:
            for _ in range(deficit):
                try:
                    await self.incubator.provision_new_scout()
                    incubated_count += 1
                except SmsBalanceExhaustedError as exc:
                    await self._trip_breaker_once(
                        CircuitBreakerState.OPEN_SMS_EXHAUSTED, str(exc)
                    )
                    break
                except ProxyBandwidthExceededError as exc:
                    await self._trip_breaker_once(
                        CircuitBreakerState.OPEN_PROXY_EXHAUSTED, str(exc)
                    )
                    break
                except (GenAIQuotaExceededError, VertexQuotaExceededError) as exc:
                    await self._trip_breaker_once(
                        CircuitBreakerState.OPEN_LLM_QUOTA, str(exc)
                    )
                    break

        # 3. Periodic controlled SQLite WAL RESTART checkpoint to prevent WAL bloat
        if (
            self._tick_counter == 1
            or self._tick_counter % max(1, self.settings.wal_checkpoint_interval_ticks) == 0
        ):
            await self.ledger.run_wal_checkpoint("RESTART")

        return {
            "target": target,
            "healthy_before": healthy_count,
            "promoted_from_standby": promoted_count,
            "preventively_cooled": len(preventively_cooled_ids),
            "newly_incubated": incubated_count,
        }

    async def run_homeostasis_loop(
        self, stop_event: asyncio.Event | None = None
    ) -> None:
        """Continuously run the deterministic homeostasis tick at settings.homeostasis_interval_s."""
        while stop_event is None or not stop_event.is_set():
            await self.run_homeostasis_tick()
            await asyncio.sleep(self.settings.homeostasis_interval_s)
