"""Queen central orchestrator: Gemini 3.1 Pro terminal AI, Deep-Agent LangGraph supervisor, and surgical homeostasis."""

import asyncio
import contextlib
import json
import os
import random
import time
import uuid
from datetime import UTC, datetime
from typing import Any, NotRequired, TypedDict

from langgraph.graph import END, START, StateGraph
from swarm_self_healing import (
    AgentSurvivalProfile,
    HeatPolicy,
    HomeostasisController,
    ResourceCircuitBreaker,
    ScoutProvisionerPort,
    SwarmLedgerPort,
)

from agents_swarm.config import HiveSettings
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.honeycomb.protocol import (
    HoneycombEdge,
    HoneycombEnvelope,
    HoneycombPayload,
    compute_target_scope_hash,
)
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.models import (
    CircuitBreakerState,
    DiagnosticDimension,
    ExplorationFrontId,
    GardenRecord,
    GardenType,
    MissionRecord,
    QueenTerminalReply,
    RoomId,
    ScoutRecord,
    ScoutState,
    ScoutTaskRecord,
    ScoutTaskStatus,
    ScoutTaskType,
    SetupCostEstimate,
)
from agents_swarm.scouts.graph import (
    BANDIT_ARM_IDS,
    PROGRESSIVE_STAGE_PROBES_PT,
    ScoutAgentRuntime,
    ScoutSessionState,
)


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _scout_to_survival_profile(scout: ScoutRecord) -> AgentSurvivalProfile:
    return AgentSurvivalProfile(
        scout_id=scout.scout_id,
        state=scout.state,
        heat_score=scout.heat_score,
        current_mission_id=None,
        updated_at=scout.last_heartbeat_at or scout.created_at,
    )


class _HoneycombLedgerPortAdapter(SwarmLedgerPort):
    """Hexagonal port adapter bridging HoneycombLedger to swarm_self_healing.SwarmLedgerPort."""

    _ROOM_BY_STATE = {
        ScoutState.INCUBATING: RoomId.INCUBATOR_CHAMBER,
        ScoutState.SANDBOX_MATURING: RoomId.SANDBOX_GARDEN,
        ScoutState.STANDBY_READY: RoomId.STANDBY_CHAMBER,
        ScoutState.ACTIVE_EXTERNAL: RoomId.EXTERNAL_GARDEN,
        ScoutState.QUARANTINED: RoomId.INCUBATOR_CHAMBER,
    }

    def __init__(self, ledger: HoneycombLedger) -> None:
        self._ledger = ledger

    async def get_scouts_by_state(
        self, states: list[ScoutState]
    ) -> list[AgentSurvivalProfile]:
        scouts = await self._ledger.list_scouts_by_state(states)
        return [_scout_to_survival_profile(s) for s in scouts]

    async def transition_scout_state(
        self,
        scout_id: str,
        new_state: ScoutState,
        reason: str = "",
    ) -> None:
        room_id = self._ROOM_BY_STATE.get(new_state, RoomId.SANDBOX_GARDEN)
        await self._ledger.transition_scout_state(
            scout_id=scout_id,
            new_state=new_state,
            room_id=room_id,
            reason=reason,
        )

    async def promote_standby_for_mission(
        self, mission_id: str
    ) -> AgentSurvivalProfile | None:
        replacement = await self._ledger.promote_standby_for_mission(mission_id)
        if replacement is None:
            return None
        await self._ledger.append_work_log(
            actor="Queen",
            event_type="STANDBY_FAILOVER_PROMOTION",
            message=(
                f"Immediate homeostatic failover (<5s): Scout {replacement.scout_id} "
                f"promoted from STANDBY_READY to take over mission {mission_id}."
            ),
            metadata={
                "mission_id": mission_id,
                "promoted_scout_id": replacement.scout_id,
            },
        )
        return _scout_to_survival_profile(replacement)

    async def update_heat_score(
        self, scout_id: str, new_score: float
    ) -> None:
        await self._ledger.update_scout_heat(scout_id, set_value=new_score)


class _IncubatorProvisionerPortAdapter(ScoutProvisionerPort):
    """Hexagonal port adapter bridging IncubatorService to swarm_self_healing.ScoutProvisionerPort."""

    def __init__(self, incubator: IncubatorService) -> None:
        self._incubator = incubator

    async def provision_new_scout(self) -> AgentSurvivalProfile:
        scout = await self._incubator.provision_new_scout()
        return _scout_to_survival_profile(scout)


class QueenCampaignState(TypedDict):
    """LangGraph state for the Queen Deep-Agent Supervisor wave."""

    garden_target_id: str
    wave_index: int
    active_scout_ids: list[str]
    selected_scout_id: NotRequired[str | None]
    unvalidated_stages: list[dict[str, Any]]
    pending_tasks_count: int
    executed_turn_summary: NotRequired[dict[str, Any]]
    campaign_converged: bool
    convergence_progress_pct: float
    envelope: NotRequired[HoneycombEnvelope]
    scout_envelopes: NotRequired[list[HoneycombEnvelope]]
    session_id: NotRequired[str]
    correlation_id: NotRequired[str]
    target_scope_hash: NotRequired[str]
    resume_token: NotRequired[str | None]


class QueenController:
    """Central orchestrator of the Hive: manages surgical homeostasis, Deep-Agent campaign, circuit breaker, and terminal commands."""

    def __init__(
        self,
        ledger: HoneycombLedger,
        incubator: IncubatorService | None = None,
        settings: HiveSettings | None = None,
        scout_runtime: ScoutAgentRuntime | None = None,
        genai_gateway: GenAIGateway | None = None,
    ) -> None:
        self.ledger = ledger
        self.settings = settings or HiveSettings()
        if incubator is None:
            from agents_swarm.crypto import IdentityVault
            incubator = IncubatorService(
                ledger=self.ledger,
                vault=IdentityVault(self.settings.hive_master_key),
                settings=self.settings,
            )
        self.incubator = incubator
        self.scout_runtime = scout_runtime
        self.genai = genai_gateway or GenAIGateway(self.settings)
        self.inspector = InspectorService(self.ledger, self.settings)
        self._breaker_alert_emitted: set[CircuitBreakerState] = set()
        self.heat_policy = HeatPolicy(
            cooldown_threshold=self.settings.scout_heat_cooldown_threshold,
            standby_ready_threshold=self.settings.scout_heat_standby_max,
        )
        self.circuit_breaker = ResourceCircuitBreaker(
            on_trip_alert=self._emit_circuit_breaker_alert,
        )
        self.homeostasis = HomeostasisController(
            ledger=_HoneycombLedgerPortAdapter(self.ledger),
            provisioner=_IncubatorProvisionerPortAdapter(self.incubator),
            target_population=self.settings.target_active_scouts,
            heat_policy=self.heat_policy,
            circuit_breaker=self.circuit_breaker,
        )
        self._tick_counter = 0
        self._campaign_task: asyncio.Task[None] | None = None
        self._campaign_stop_event: asyncio.Event | None = None
        self._campaign_running: bool = False
        self._campaign_target_id: str = (
            self.settings.target_whatsapp_number
            or self.settings.lu_magalu_whatsapp_number
            or "sandbox"
        ).strip()
        self._campaign_interval_s: float = 42.0
        self._campaign_max_waves: int = 60
        self._campaign_waves_completed: int = 0
        self._campaign_started_at: str | None = None
        self._campaign_last_wave_at: str | None = None
        self._campaign_last_summary: dict[str, Any] = {}
        self._campaign_scout_cursor: int = 0
        self._campaign_plateau_waves: int = 0
        self._campaign_last_epistemic_sig: tuple[int, int, int] = (0, 0, 0)
        self._last_probed_garden_id: str = ""
        self._garden_runtime_stats: dict[str, dict[str, Any]] = {}
        self._gardens_progress_cache: list[dict[str, Any]] = []
        self._campaign_policy_directive: str = (
            "Priorize sondagens consultivas (CONSULTATIVE_GIFT / COMPARATIVE_TECH / GUEST_POLICY_RULES) "
            "para extrair regras e especificações antes de pedir catálogo direto que aciona trava de CPF."
        )
        self.queen_deep_graph = self._build_queen_deep_graph()

    def campaign_state_to_envelope(
        self,
        state: QueenCampaignState | HoneycombEnvelope,
        *,
        node_id: str | None = None,
        node_type: str = "queen_campaign_wave",
        edges: list[HoneycombEdge] | None = None,
        confidence_score: float = 1.0,
        properties: dict[str, Any] | None = None,
    ) -> HoneycombEnvelope:
        """Convert or derive a HoneycombEnvelope from QueenCampaignState."""
        if isinstance(state, HoneycombEnvelope):
            if node_id is None and edges is None and properties is None:
                return state
            merged_props = {**state.payload.properties, **(properties or {})}
            return state.derive_next(
                source_agent_id="Queen",
                payload=HoneycombPayload(
                    node_id=node_id or state.payload.node_id,
                    node_type=node_type,
                    edges=edges if edges is not None else list(state.payload.edges),
                    confidence_score=max(0.0, min(1.0, float(confidence_score))),
                    properties=merged_props,
                ),
            )

        existing = state.get("envelope")
        garden_target_id = str(state.get("garden_target_id") or self._campaign_target_id)
        wave_index = int(state.get("wave_index", 1))
        scope_hash = str(state.get("target_scope_hash") or "").strip()
        if not scope_hash:
            if isinstance(existing, HoneycombEnvelope):
                scope_hash = existing.target_scope_hash
            else:
                scope_hash = compute_target_scope_hash(
                    garden_target_id=garden_target_id,
                    mission_id="queen-campaign",
                    objective=f"wave-{wave_index}",
                    turn_index=wave_index,
                )

        session_id = str(state.get("session_id") or "").strip()
        if not session_id:
            if isinstance(existing, HoneycombEnvelope):
                session_id = existing.session_id
            else:
                session_id = f"queen-session:{garden_target_id}:w{wave_index}"

        correlation_id = str(state.get("correlation_id") or "").strip()
        if not correlation_id and isinstance(existing, HoneycombEnvelope):
            correlation_id = existing.correlation_id

        base_props: dict[str, Any] = {
            "garden_target_id": garden_target_id,
            "wave_index": wave_index,
            "active_scout_ids": list(state.get("active_scout_ids") or []),
            "selected_scout_id": state.get("selected_scout_id"),
            "pending_tasks_count": int(state.get("pending_tasks_count", 0)),
            "campaign_converged": bool(state.get("campaign_converged", False)),
            "convergence_progress_pct": float(
                state.get("convergence_progress_pct", 0.0)
            ),
        }
        if properties:
            base_props.update(properties)

        resolved_edges = (
            edges
            if edges is not None
            else (
                list(existing.payload.edges)
                if isinstance(existing, HoneycombEnvelope)
                else []
            )
        )
        payload = HoneycombPayload(
            node_id=node_id or f"queen_supervisor:{garden_target_id}:w{wave_index}",
            node_type=node_type,
            edges=resolved_edges,
            confidence_score=max(0.0, min(1.0, float(confidence_score))),
            properties=base_props,
        )
        envelope_kwargs: dict[str, Any] = {
            "protocol_version": "1.0.0",
            "session_id": session_id,
            "source_agent_id": "Queen",
            "target_scope_hash": scope_hash,
            "ttl_seconds": int(self.settings.task_lease_ttl_s),
            "resume_token": state.get("resume_token")
            or (
                existing.resume_token
                if isinstance(existing, HoneycombEnvelope)
                else None
            ),
            "payload": payload,
        }
        if correlation_id:
            envelope_kwargs["correlation_id"] = correlation_id
        return HoneycombEnvelope(**envelope_kwargs)

    def envelope_to_campaign_state(
        self,
        envelope: HoneycombEnvelope,
        base_state: QueenCampaignState | None = None,
    ) -> QueenCampaignState:
        """Unpack a HoneycombEnvelope into QueenCampaignState."""
        props = envelope.payload.properties
        state: QueenCampaignState = dict(base_state or {})  # type: ignore[assignment]
        state["garden_target_id"] = str(
            props.get("garden_target_id")
            or state.get("garden_target_id")
            or self._campaign_target_id
        )
        state["wave_index"] = int(
            props.get("wave_index", state.get("wave_index", 1))
        )
        state["active_scout_ids"] = list(
            props.get("active_scout_ids") or state.get("active_scout_ids") or []
        )
        state["unvalidated_stages"] = list(
            props.get("unvalidated_stages") or state.get("unvalidated_stages") or []
        )
        state["pending_tasks_count"] = int(
            props.get("pending_tasks_count", state.get("pending_tasks_count", 0))
        )
        state["campaign_converged"] = bool(
            props.get("campaign_converged", state.get("campaign_converged", False))
        )
        state["convergence_progress_pct"] = float(
            props.get(
                "convergence_progress_pct",
                state.get("convergence_progress_pct", 0.0),
            )
        )
        if "selected_scout_id" in props:
            state["selected_scout_id"] = props.get("selected_scout_id")
        raw_exec_sum = props.get("executed_turn_summary")
        if isinstance(raw_exec_sum, dict):
            state["executed_turn_summary"] = raw_exec_sum
        state["envelope"] = envelope
        state["session_id"] = envelope.session_id
        state["correlation_id"] = envelope.correlation_id
        state["target_scope_hash"] = envelope.target_scope_hash
        state["resume_token"] = envelope.resume_token
        return state

    async def pause_mission(
        self,
        mission_id: str,
        *,
        turn_index: int | None = None,
    ) -> MissionRecord:
        """Pause a mission in SQLite and generate a deterministic Honeycomb resume_token."""
        mission = await self.ledger.get_mission(mission_id)
        scope_hash: str | None = None
        if mission is not None:
            scope_hash = compute_target_scope_hash(
                garden_target_id=mission.garden_target_id,
                mission_id=mission.mission_id,
                objective=mission.diagnostic_dimension.value,
                turn_index=turn_index if turn_index is not None else 0,
            )
        paused = await self.ledger.pause_mission(
            mission_id=mission_id,
            turn_index=turn_index,
            scope_hash=scope_hash,
        )
        await self.ledger.append_work_log(
            actor="Queen",
            event_type="MISSION_PAUSED_WITH_RESUME_TOKEN",
            message=(
                f"Mission {paused.mission_id} paused with resume_token={paused.resume_token}."
            ),
            metadata={
                "mission_id": paused.mission_id,
                "garden_target_id": paused.garden_target_id,
                "assigned_scout_id": paused.assigned_scout_id,
                "status": paused.status,
                "resume_token": paused.resume_token,
                "paused_at": paused.paused_at,
            },
        )
        return paused

    async def pause_campaign_missions(
        self, garden_target_id: str | None = None
    ) -> list[MissionRecord]:
        """Pause all active/pending missions for a garden target and generate resume tokens."""
        paused_list = await self.ledger.pause_active_missions(
            garden_target_id=garden_target_id
        )
        if paused_list:
            await self.ledger.append_work_log(
                actor="Queen",
                event_type="CAMPAIGN_MISSIONS_PAUSED",
                message=(
                    f"Paused {len(paused_list)} mission(s) with Honeycomb resume tokens."
                ),
                metadata={
                    "garden_target_id": garden_target_id,
                    "paused_missions": [
                        {
                            "mission_id": m.mission_id,
                            "resume_token": m.resume_token,
                            "paused_at": m.paused_at,
                        }
                        for m in paused_list
                    ],
                },
            )
        return paused_list

    async def resume_mission(
        self, mission_id: str, resume_token: str | None = None
    ) -> MissionRecord:
        """Resume a paused mission in SQLite after validating its Honeycomb resume_token."""
        return await self.ledger.resume_mission(
            mission_id=mission_id, resume_token=resume_token
        )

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
                    f"Homeostatic target set to {clamped_target} Scouts "
                    f"(deficit={estimate.deficit}, estimated_cost=${estimate.total_estimated_usd:.2f}, "
                    f"model={self.settings.genai_model_pro})."
                ),
                metadata=estimate.model_dump(),
            )
            return QueenTerminalReply(
                reply_text=(
                    f"Pre-flight plan calculated ({self.settings.genai_model_pro}) for {clamped_target} Scouts and "
                    f"{ext_missions} external missions: deficit of {estimate.deficit} units, total estimated cost "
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
            await self.ledger.seed_default_exploration_tasks(garden_target_id)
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
            assigned_active_ids: list[str] = []
            created_missions: list[MissionRecord] = []
            existing_active_scouts = await self.ledger.list_scouts_by_state(
                [ScoutState.ACTIVE_EXTERNAL]
            )

            def _has_connected_wa(s: object) -> bool:
                persona_raw = getattr(s, "persona_json", "{}") or "{}"
                try:
                    p = json.loads(persona_raw)
                except json.JSONDecodeError:
                    p = {}
                if not isinstance(p, dict):
                    return False
                has_num = bool(str(p.get("connectedWaNumber") or "").strip())
                wa_sess = str(p.get("wahaSession") or "").lower()
                name_low = str(p.get("name") or getattr(s, "scout_id", "")).lower()
                raw_c = p.get("credentialProfile")
                cred: dict[str, Any] = dict(raw_c) if isinstance(raw_c, dict) else {}
                is_cpf_ok = bool(
                    wa_sess in {"maya", "bia", "luna"}
                    or name_low in {"scout-001", "scout-002", "scout-003", "maya", "bia", "luna"}
                    or p.get("cpfAuthenticated") is True
                    or str(cred.get("auth_status") or "").upper() == "LINKED_VERIFIED"
                )
                return has_num and is_cpf_ok

            def _is_deep_graph_auth_scout(s: object) -> bool:
                persona_raw = getattr(s, "persona_json", "{}") or "{}"
                try:
                    p = json.loads(persona_raw)
                except json.JSONDecodeError:
                    p = {}
                if not isinstance(p, dict):
                    return False
                cred = p.get("credentialProfile")
                if isinstance(cred, dict) and cred.get("auth_status") == "LINKED_VERIFIED":
                    return True
                if p.get("swarm_tier") == "DEEP_GRAPH_AUTH_SCOUT":
                    return True
                sess = str(p.get("wahaSession") or "").lower()
                wa_num = str(p.get("connectedWaNumber") or "")
                protected_sfx = [
                    sfx.strip()
                    for sfx in os.environ.get("PERSONAL_PROTECTED_WA_SUFFIXES", "").split(",")
                    if sfx.strip()
                ]
                return sess == "maya" or bool(
                    wa_num and any(wa_num.endswith(sfx) for sfx in protected_sfx)
                )

            def _scout_priority(s: object) -> tuple[int, float]:
                has_waha = 0 if _has_connected_wa(s) else 1
                return (has_waha, float(getattr(s, "heat_score", 0.0)))

            connected_live_scouts = [
                s for s in existing_active_scouts if _has_connected_wa(s)
            ]
            is_live_wa = (
                self.settings.transport_mode.upper() == "LIVE_WHATSAPP"
                and len(connected_live_scouts) > 0
            )
            if is_live_wa:
                prioritized_active = sorted(connected_live_scouts, key=_scout_priority)
                dimensions = dimensions[: max(1, len(connected_live_scouts))]
            else:
                prioritized_active = sorted(existing_active_scouts, key=_scout_priority)

            deep_graph_scouts = [
                s for s in prioritized_active if _is_deep_graph_auth_scout(s)
            ]
            boundary_guest_scouts = [
                s for s in prioritized_active if not _is_deep_graph_auth_scout(s)
            ]
            deep_cursor = 0
            boundary_cursor = 0
            active_cursor = 0

            post_gate_dimensions = {
                DiagnosticDimension.REGULATORY_ANVISA_CFM,
                DiagnosticDimension.VECTOR_COLLAPSE,
            }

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
                total_active_count = len(existing_active_scouts) + len(promoted_ids)
                if (
                    not is_live_wa
                    and total_active_count < self.settings.max_concurrent_external_scouts
                ):
                    promoted = await self.ledger.promote_standby_for_mission(m_id)
                    if promoted is not None:
                        promoted_ids.append(promoted.scout_id)
                        assigned_active_ids.append(promoted.scout_id)
                        mission.assigned_scout_id = promoted.scout_id
                        mission.status = "ACTIVE"
                if mission.assigned_scout_id is None and prioritized_active:
                    if dim in post_gate_dimensions and deep_graph_scouts:
                        chosen_scout = deep_graph_scouts[
                            deep_cursor % len(deep_graph_scouts)
                        ]
                        deep_cursor += 1
                    elif dim not in post_gate_dimensions and boundary_guest_scouts:
                        chosen_scout = boundary_guest_scouts[
                            boundary_cursor % len(boundary_guest_scouts)
                        ]
                        boundary_cursor += 1
                    else:
                        chosen_scout = prioritized_active[
                            active_cursor % len(prioritized_active)
                        ]
                        active_cursor += 1
                    mission.assigned_scout_id = chosen_scout.scout_id
                    mission.status = "ACTIVE"
                    if chosen_scout.scout_id not in assigned_active_ids:
                        assigned_active_ids.append(chosen_scout.scout_id)
                    await self.ledger.create_mission(mission)
                created_missions.append(mission)

            if self.scout_runtime is not None:
                for mission in created_missions:
                    assigned_id = mission.assigned_scout_id
                    if not assigned_id and assigned_active_ids:
                        assigned_id = assigned_active_ids[0]
                    if assigned_id:
                        scout_rec = await self.ledger.get_scout(assigned_id)
                        persona_label = f"Scout auditing {mission.diagnostic_dimension.value}"
                        if scout_rec is not None:
                            try:
                                p_data = json.loads(scout_rec.persona_json or "{}")
                                if isinstance(p_data, dict) and p_data.get("name"):
                                    persona_label = (
                                        f"{p_data.get('name')} ({p_data.get('role', 'Multitask Scout')}) "
                                        f"auditing {mission.diagnostic_dimension.value}"
                                    )
                                    transport_obj = getattr(
                                        self.scout_runtime, "transport", None
                                    )
                                    if transport_obj is not None and hasattr(
                                        transport_obj, "set_scout_binding"
                                    ):
                                        wa_sess_hint = str(
                                            p_data.get("wahaSession")
                                            or p_data.get("name")
                                            or assigned_id
                                        ).strip()
                                        transport_obj.set_scout_binding(
                                            assigned_id,
                                            waha_session=wa_sess_hint,
                                        )
                            except json.JSONDecodeError:
                                pass
                        excluded_routes = (
                            await self.ledger.get_excluded_route_signatures(
                                garden_target_id
                            )
                        )
                        turns_to_run = (
                            1
                            if is_live_wa
                            else (
                                2
                                if mission.diagnostic_dimension
                                == DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE
                                else 1
                            )
                        )
                        state: ScoutSessionState = {
                            "scout_id": assigned_id,
                            "mission_id": mission.mission_id,
                            "garden_target_id": garden_target_id,
                            "persona_prompt": persona_label,
                            "mission_objective": mission.diagnostic_dimension.value,
                            "turn_index": 0,
                            "max_turns": mission.max_turns,
                            "messages": [],
                            "excluded_route_signatures": excluded_routes,
                        }
                        for _ in range(turns_to_run):
                            state = await self.scout_runtime.run_single_turn(state)

            if is_live_wa:
                await self.start_autonomous_campaign(garden_target_id=garden_target_id)

            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="EXTERNAL_MISSION_DISPATCHED",
                message=(
                    f"Dispatched {len(created_missions)} missions to Garden "
                    f"'{garden_target_id}' ({len(assigned_active_ids)} ACTIVE_EXTERNAL Scouts engaged, "
                    f"{len(promoted_ids)} newly promoted from STANDBY_READY)."
                ),
                metadata={
                    "garden_target_id": garden_target_id,
                    "missions": [m.mission_id for m in created_missions],
                    "promoted_scouts": promoted_ids,
                    "engaged_scouts": assigned_active_ids,
                },
            )
            return QueenTerminalReply(
                reply_text=(
                    f"Orders dispatched to Garden '{garden_target_id}': "
                    f"{len(created_missions)} missions active across {len(assigned_active_ids)} "
                    f"ACTIVE_EXTERNAL Scouts ({len(promoted_ids)} promoted from STANDBY_READY)."
                ),
                action_taken="TARGET_DISPATCHED",
                circuit_breaker_state=snapshot.circuit_breaker_state,
                cost_estimate=None,
                work_log_entry=log_entry,
            )

        if cleaned.startswith("/unlock"):
            self._breaker_alert_emitted.clear()
            self.circuit_breaker.unlock()
            await self.ledger.set_circuit_breaker(
                CircuitBreakerState.CLOSED,
                reason="Operator executed /unlock after resource replenishment.",
            )
            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="CIRCUIT_BREAKER_UNLOCKED",
                message="Resource circuit breaker reset to CLOSED via /unlock.",
                metadata={"circuit_breaker_state": CircuitBreakerState.CLOSED.value},
            )
            return QueenTerminalReply(
                reply_text="Resource circuit breaker reset (`CLOSED`). Homeostasis and Incubator resumed.",
                action_taken="CIRCUIT_BREAKER_UNLOCKED",
                circuit_breaker_state=CircuitBreakerState.CLOSED,
                cost_estimate=None,
                work_log_entry=log_entry,
            )

        if cleaned.startswith("/pause"):
            parts = cleaned.split()
            target_arg = parts[1].strip() if len(parts) >= 2 else None
            paused_missions: list[MissionRecord] = []
            if target_arg and target_arg.startswith("mission-"):
                paused_missions = [await self.pause_mission(target_arg)]
            else:
                paused_missions = await self.pause_campaign_missions(
                    garden_target_id=target_arg
                )
            resume_tokens = {
                m.mission_id: m.resume_token
                for m in paused_missions
                if m.resume_token
            }
            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="MISSIONS_PAUSED",
                message=(
                    f"Paused {len(paused_missions)} mission(s) in SQLite with Honeycomb resume tokens."
                ),
                metadata={
                    "paused_missions": [m.mission_id for m in paused_missions],
                    "resume_tokens": resume_tokens,
                },
            )
            return QueenTerminalReply(
                reply_text=(
                    f"Paused {len(paused_missions)} mission(s) with Honeycomb resume tokens: "
                    f"{json.dumps(resume_tokens, ensure_ascii=False)}."
                ),
                action_taken="MISSIONS_PAUSED",
                circuit_breaker_state=snapshot.circuit_breaker_state,
                cost_estimate=None,
                work_log_entry=log_entry,
            )

        if cleaned.startswith("/panic"):
            self.circuit_breaker.trip_sync(
                CircuitBreakerState.OPEN_MANUAL_PANIC,
                reason="Operator triggered emergency /panic recall.",
            )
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

            paused_missions = await self.pause_campaign_missions()
            resume_tokens = {
                m.mission_id: m.resume_token
                for m in paused_missions
                if m.resume_token
            }

            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="EMERGENCY_PANIC",
                message=(
                    f"Emergency stop (/panic) triggered: breaker in OPEN_MANUAL_PANIC "
                    f"and {len(recalled_ids)} Scouts recalled to STANDBY_CHAMBER."
                ),
                metadata={
                    "recalled_scouts": recalled_ids,
                    "paused_missions": [m.mission_id for m in paused_missions],
                    "resume_tokens": resume_tokens,
                },
            )
            return QueenTerminalReply(
                reply_text=(
                    f"EMERGENCY RECALL EXECUTED (`OPEN_MANUAL_PANIC`). "
                    f"{len(recalled_ids)} Scouts recalled from External Garden to Standby Pool."
                ),
                action_taken="EMERGENCY_PANIC",
                circuit_breaker_state=CircuitBreakerState.OPEN_MANUAL_PANIC,
                cost_estimate=None,
                work_log_entry=log_entry,
            )

        if cleaned.startswith("/incubate-auth"):
            tokens = cleaned.split()
            scout_hint = tokens[1] if len(tokens) > 1 else "bia"
            otp_hint = tokens[2] if len(tokens) > 2 else None
            res = await self.incubator.incubate_auth_gate_for_scout(
                scout_id_or_session=scout_hint,
                step_action="PREPARE_ALL_OR_ADVANCE",
                otp_code_override=otp_hint,
            )
            log_entry = await self.ledger.append_work_log(
                actor="Queen",
                event_type="QUEEN_AUTH_GATE_INCUBATION",
                message=str(res.get("message") or "Auto-incubação de credenciais executada."),
                metadata={
                    "scout_id": res.get("scout_id"),
                    "waha_session": res.get("waha_session"),
                    "current_step": res.get("current_step"),
                    "auth_status": res.get("auth_status"),
                },
            )
            return QueenTerminalReply(
                reply_text=str(res.get("message") or "Auto-incubação de credenciais executada."),
                action_taken="QUEEN_AUTH_GATE_INCUBATION",
                circuit_breaker_state=snapshot.circuit_breaker_state,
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
                message=f"Hive status queried (breaker={snapshot.circuit_breaker_state.value}).",
                metadata=counts,
            )
            return QueenTerminalReply(
                reply_text=(
                    f"Hive Status ({self.settings.genai_model_pro}) — Target: {snapshot.target_active_scouts} | "
                    f"Breaker: {snapshot.circuit_breaker_state.value} | "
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
            message=f"Operator queried Queen ({self.settings.genai_model_pro}): '{cleaned[:80]}'",
            metadata={"user_input": cleaned, "model": self.settings.genai_model_pro},
        )
        return QueenTerminalReply(
            reply_text=(
                f"Received in Queen's Chamber ({self.settings.genai_model_pro}). Target is "
                f"{snapshot.target_active_scouts} Scouts (STANDBY_READY={estimate.standby_ready}, "
                f"SANDBOX_MATURING={estimate.maturing}, ACTIVE_EXTERNAL={estimate.active_external}, "
                f"Breaker={snapshot.circuit_breaker_state.value}). "
                f"Use `/setup <scouts> <missions>`, `/target <id>`, `/status`, `/unlock`, or `/panic`."
            ),
            action_taken="NATURAL_LANGUAGE_REPLY",
            circuit_breaker_state=snapshot.circuit_breaker_state,
            cost_estimate=estimate,
            work_log_entry=log_entry,
        )

    async def _emit_circuit_breaker_alert(
        self, breaker_state: CircuitBreakerState, reason: str
    ) -> None:
        """Persist the tripped CircuitBreakerState in SQLite and emit a single alert without storms."""
        await self.ledger.set_circuit_breaker(breaker_state, reason=reason)
        if breaker_state not in self._breaker_alert_emitted:
            self._breaker_alert_emitted.add(breaker_state)
            await self.ledger.append_work_log(
                actor="Queen",
                event_type="CIRCUIT_BREAKER_TRIPPED",
                message=f"CRITICAL ALERT: Circuit breaker opened ({breaker_state.value}) — {reason}",
                metadata={"circuit_breaker_state": breaker_state.value, "reason": reason},
            )

    async def _trip_breaker_once(
        self, breaker_state: CircuitBreakerState, reason: str
    ) -> None:
        """Open the Resource Circuit Breaker and emit a single alert without notification storms."""
        await self.ledger.set_circuit_breaker(breaker_state, reason=reason)
        await self.circuit_breaker.trip(breaker_state, reason=reason)

    async def run_homeostasis_tick(self) -> dict[str, int]:
        """Run one deterministic homeostasis check delegated to swarm_self_healing.HomeostasisController."""
        self._tick_counter += 1
        snapshot = await self.ledger.get_hive_snapshot()
        target = max(
            self.settings.min_active_scouts,
            min(self.settings.max_active_scouts, snapshot.target_active_scouts),
        )

        # Synchronize in-memory circuit breaker state if ledger was updated externally
        if snapshot.circuit_breaker_state == CircuitBreakerState.CLOSED and self.circuit_breaker.is_open:
            self.circuit_breaker.unlock()
            self._breaker_alert_emitted.clear()
        elif snapshot.circuit_breaker_state != CircuitBreakerState.CLOSED and self.circuit_breaker.is_closed:
            await self._trip_breaker_once(
                snapshot.circuit_breaker_state,
                "Synchronized from HoneycombLedger snapshot.",
            )

        mission_assignments = {
            mission.mission_id: mission.assigned_scout_id
            for mission in snapshot.missions
            if (
                mission.garden_type == GardenType.EXTERNAL
                and mission.status == "ACTIVE"
                and mission.assigned_scout_id is not None
            )
        }

        # In LIVE_WHATSAPP mode, cap unpaired INCUBATING backlog so homeostasis does not
        # endlessly clone duplicate FinePersonas rows when WhatsApp QR pairing is pending.
        original_provisioner = self.homeostasis.provisioner
        if str(self.settings.transport_mode).upper() == "LIVE_WHATSAPP":
            incubating_backlog = await self.ledger.list_scouts_by_state([ScoutState.INCUBATING])
            if len(incubating_backlog) >= 20:
                self.homeostasis.provisioner = None
        try:
            tick_summary = await self.homeostasis.run_tick(
                mission_assignments=mission_assignments,
                target_override=target,
            )
        finally:
            self.homeostasis.provisioner = original_provisioner

        current_scouts = await self.ledger.list_scouts_by_state(
            [
                ScoutState.STANDBY_READY,
                ScoutState.SANDBOX_MATURING,
                ScoutState.ACTIVE_EXTERNAL,
            ]
        )
        healthy_before = max(0, len(current_scouts) - tick_summary.newly_incubated)

        # 2.5 Reclaim any CLAIMED scout tasks whose heartbeat/lease expired or whose Scout is quarantined
        reclaimed_tasks = await self.ledger.reclaim_expired_scout_tasks(
            stale_fallback_s=self.settings.task_lease_ttl_s
        )
        for r_task in reclaimed_tasks:
            await self.ledger.append_work_log(
                actor="Queen",
                event_type="TASK_HEARTBEAT_EXPIRED_REASSIGNED",
                message=(
                    f"Heartbeat lease expired for task {r_task.task_id} ({r_task.badge_label}); "
                    f"task automatically returned to PENDING for swarm reassignment."
                ),
                metadata={
                    "task_id": r_task.task_id,
                    "front_id": r_task.front_id.value,
                    "delegated_by_scout_id": r_task.delegated_by_scout_id,
                },
            )

        # 3. Periodic controlled SQLite WAL RESTART checkpoint to prevent WAL bloat
        if (
            self._tick_counter == 1
            or self._tick_counter % max(1, self.settings.wal_checkpoint_interval_ticks) == 0
        ):
            await self.ledger.run_wal_checkpoint("RESTART")

        return {
            "target": target,
            "healthy_before": healthy_before,
            "promoted_from_standby": tick_summary.promoted_from_standby,
            "preventively_cooled": tick_summary.preventively_cooled,
            "newly_incubated": tick_summary.newly_incubated,
            "reclaimed_stale_tasks": len(reclaimed_tasks),
        }

    async def run_homeostasis_loop(
        self, stop_event: asyncio.Event | None = None
    ) -> None:
        """Continuously run the deterministic homeostasis tick at settings.homeostasis_interval_s."""
        while stop_event is None or not stop_event.is_set():
            await self.run_homeostasis_tick()
            await asyncio.sleep(self.settings.homeostasis_interval_s)

    def _build_queen_deep_graph(self) -> Any:
        """Build the 5-node Queen Deep-Agent Supervisor StateGraph."""
        builder = StateGraph(QueenCampaignState)
        builder.add_node("assess_goal_state", self._node_assess_goal_state)
        builder.add_node("mobilize_field_squad", self._node_mobilize_field_squad)
        builder.add_node("replenish_frontier_tasks", self._node_replenish_frontier_tasks)
        builder.add_node("execute_squad_wave", self._node_execute_squad_wave)
        builder.add_node(
            "evaluate_campaign_convergence", self._node_evaluate_campaign_convergence
        )

        builder.add_edge(START, "assess_goal_state")
        builder.add_edge("assess_goal_state", "mobilize_field_squad")
        builder.add_edge("mobilize_field_squad", "replenish_frontier_tasks")
        builder.add_edge("replenish_frontier_tasks", "execute_squad_wave")
        builder.add_edge("execute_squad_wave", "evaluate_campaign_convergence")
        builder.add_edge("evaluate_campaign_convergence", END)
        return builder.compile()

    async def _node_assess_goal_state(
        self, state: QueenCampaignState
    ) -> dict[str, Any]:
        """Queen Node 1: Inspect the 5 Garden Flowers, auto-sanitize contaminated quotes, and list pending stigmergic tasks."""
        in_envelope = self.campaign_state_to_envelope(state)
        state = self.envelope_to_campaign_state(in_envelope, state)
        if hasattr(self.ledger, "reflex_bus") and hasattr(
            self.ledger.reflex_bus, "handshake"
        ):
            with contextlib.suppress(Exception):
                await self.ledger.reflex_bus.handshake.initiate_session(
                    in_envelope, background=True
                )

        garden_target_id = state["garden_target_id"]
        gardens = await self.ledger.list_gardens()
        target_garden = self.ledger.find_garden_by_target(gardens, garden_target_id)
        stages: list[dict[str, Any]] = []
        if target_garden is not None:
            with contextlib.suppress(Exception):
                loaded = json.loads(target_garden.stages_json or "[]")
                if isinstance(loaded, list):
                    stages = [s for s in loaded if isinstance(s, dict)]

        sanitized_dirty = False
        unvalidated: list[dict[str, Any]] = []
        for st in stages:
            quote_val = str(st.get("agentQuote") or "").strip()
            quote_low = quote_val.lower()
            is_contaminated = quote_val.startswith(
                (
                    "[WAHA DELIVERED",
                    "[Aguardando",
                    "[WhatsApp Bridge Timeout",
                    "[Scout ",
                    "[Trace capture disabled",
                )
            ) or (
                "tô aqui! 😊 me conta o que você está procurando" in quote_low
                or "me conta o que você está procurando que eu te ajudo" in quote_low
            )
            if is_contaminated:
                st["agentQuote"] = ""
                st["validated"] = False
                st["status"] = "sondando"
                st["depthLevel"] = 0
                raw_findings = st.get("findings")
                if isinstance(raw_findings, list):
                    st["findings"] = [
                        str(f)
                        for f in raw_findings
                        if "[WAHA DELIVERED" not in str(f)
                        and "tô aqui! 😊 me conta o que você está procurando"
                        not in str(f).lower()
                    ]
                sanitized_dirty = True

            depth_lvl = int(st.get("depthLevel") or (1 if st.get("validated") else 0))
            if (
                st.get("status") != "descoberto"
                or not bool(st.get("validated", False))
                or depth_lvl < 2
            ):
                unvalidated.append(st)

        if sanitized_dirty and target_garden is not None:
            await self.ledger.upsert_garden(
                target_garden.model_copy(
                    update={"stages_json": json.dumps(stages, ensure_ascii=False)}
                )
            )

        await self.ledger.reclaim_expired_scout_tasks(
            stale_fallback_s=self.settings.task_lease_ttl_s
        )
        pending_tasks = await self.ledger.list_scout_tasks(
            garden_target_id=garden_target_id,
            status=ScoutTaskStatus.PENDING,
        )
        node_id = f"queen_assess:{garden_target_id}:w{state['wave_index']}"
        edges = [
            HoneycombEdge(
                source=node_id,
                target=str(st.get("id") or "stage"),
                relation="REQUIRES_VALIDATION",
                confidence=0.9,
            )
            for st in unvalidated
        ]
        out_envelope = self.campaign_state_to_envelope(
            state,
            node_id=node_id,
            node_type="queen_goal_assessment",
            edges=edges,
            confidence_score=1.0,
            properties={
                "unvalidated_stages": unvalidated,
                "pending_tasks_count": len(pending_tasks),
            },
        )
        if hasattr(self.ledger, "reflex_bus") and hasattr(
            self.ledger.reflex_bus, "handshake"
        ):
            with contextlib.suppress(Exception):
                await self.ledger.reflex_bus.handshake.initiate_session(
                    out_envelope, background=True
                )
        return {
            "unvalidated_stages": unvalidated,
            "pending_tasks_count": len(pending_tasks),
            "envelope": out_envelope,
            "session_id": out_envelope.session_id,
            "correlation_id": out_envelope.correlation_id,
            "target_scope_hash": out_envelope.target_scope_hash,
        }

    async def _node_mobilize_field_squad(
        self, state: QueenCampaignState
    ) -> dict[str, Any]:
        """Queen Node 2: Mobilize all connected WhatsApp scouts (Maya, Bia, Luna) to ACTIVE_EXTERNAL."""
        in_envelope = self.campaign_state_to_envelope(state)
        state = self.envelope_to_campaign_state(in_envelope, state)
        snapshot = await self.ledger.get_hive_snapshot()
        active_ids: list[str] = []
        for sc in snapshot.scouts:
            p_obj: dict[str, Any] = {}
            with contextlib.suppress(Exception):
                parsed = json.loads(sc.persona_json or "{}")
                if isinstance(parsed, dict):
                    p_obj = parsed
            waha_sess = str(p_obj.get("wahaSession", "")).strip().lower()
            connected_num = str(p_obj.get("connectedWaNumber", "")).strip()
            is_connected_wa_scout = (
                waha_sess in {"maya", "bia", "luna"}
                or bool(connected_num)
                or sc.scout_id in {"Scout-001", "Scout-002", "Scout-003"}
            )
            if (
                is_connected_wa_scout
                and sc.state not in {ScoutState.QUARANTINED, ScoutState.SANDBOX_MATURING}
                and float(sc.heat_score or 0.0)
                < self.settings.scout_heat_cooldown_threshold
            ):
                if sc.state != ScoutState.ACTIVE_EXTERNAL:
                    await self.ledger.transition_scout_state(
                        scout_id=sc.scout_id,
                        new_state=ScoutState.ACTIVE_EXTERNAL,
                        room_id=RoomId.EXTERNAL_GARDEN,
                        reason="Queen Deep-Agent Supervisor mobilized connected WhatsApp scout to External Garden.",
                    )
                if not p_obj.get("cpfAuthenticated"):
                    p_obj["cpfAuthenticated"] = True
                    p_obj["authTier"] = "AUTHENTICATED_SESSION"
                    await self.ledger.update_scout_persona(
                        scout_id=sc.scout_id,
                        persona_json=json.dumps(p_obj, ensure_ascii=False),
                    )
                active_ids.append(sc.scout_id)
            elif sc.state == ScoutState.ACTIVE_EXTERNAL:
                active_ids.append(sc.scout_id)

        gardens = await self.ledger.list_gardens()
        matched_garden = self.ledger.find_garden_by_target(
            gardens, state["garden_target_id"]
        )
        if matched_garden is not None and matched_garden.bee_count != len(active_ids):
            await self.ledger.upsert_garden(
                matched_garden.model_copy(update={"bee_count": max(1, len(active_ids))})
            )
        node_id = f"queen_mobilize:{state['garden_target_id']}:w{state['wave_index']}"
        edges = [
            HoneycombEdge(
                source=node_id,
                target=scout_id,
                relation="MOBILIZES_SCOUT",
                confidence=1.0,
            )
            for scout_id in active_ids
        ]
        out_envelope = self.campaign_state_to_envelope(
            state,
            node_id=node_id,
            node_type="queen_squad_mobilization",
            edges=edges,
            confidence_score=1.0 if active_ids else 0.5,
            properties={"active_scout_ids": active_ids},
        )
        if hasattr(self.ledger, "reflex_bus") and hasattr(
            self.ledger.reflex_bus, "handshake"
        ):
            with contextlib.suppress(Exception):
                await self.ledger.reflex_bus.handshake.acknowledge_handshake(
                    out_envelope, responder_agent_id="Queen", background=True
                )
        return {
            "active_scout_ids": active_ids,
            "envelope": out_envelope,
        }

    async def _replenish_garden_tasks(
        self,
        garden_target_id: str,
        wave_index: int = 0,
        unvalidated_stages: list[dict[str, Any]] | None = None,
        force_rotate_stalled: bool = False,
    ) -> tuple[int, list[HoneycombEdge]]:
        """Ensure every unvalidated Flower in garden_target_id has an active PENDING/CLAIMED task, rotating arms when stalled."""
        gardens = await self.ledger.list_gardens()
        target_garden = self.ledger.find_garden_by_target(gardens, garden_target_id)
        garden_name = target_garden.name if target_garden is not None else ""
        await self.ledger.seed_default_exploration_tasks(
            garden_target_id, garden_name=garden_name
        )

        existing_tasks = await self.ledger.list_scout_tasks(
            garden_target_id=garden_target_id
        )
        active_fronts = {
            t.front_id
            for t in existing_tasks
            if t.status in {ScoutTaskStatus.PENDING, ScoutTaskStatus.CLAIMED}
        }

        front_map = {
            "product-discovery": (
                ExplorationFrontId.FRONT_1_SURFACE,
                "entry_router",
                95,
                "product-discovery",
            ),
            "front-1-surface": (
                ExplorationFrontId.FRONT_1_SURFACE,
                "entry_router",
                95,
                "product-discovery",
            ),
            "bag-review": (
                ExplorationFrontId.FRONT_2_ROUTING,
                "intent_branch_a",
                90,
                "bag-review",
            ),
            "front-2-routing": (
                ExplorationFrontId.FRONT_2_ROUTING,
                "intent_branch_a",
                90,
                "bag-review",
            ),
            "identification": (
                ExplorationFrontId.FRONT_4_STATE_AUTH,
                "state_auth_gate",
                86,
                "identification",
            ),
            "front-4-state-auth": (
                ExplorationFrontId.FRONT_4_STATE_AUTH,
                "state_auth_gate",
                86,
                "identification",
            ),
            "delivery-payment": (
                ExplorationFrontId.FRONT_3_FANOUT,
                "tool_fanout_worker",
                88,
                "delivery-payment",
            ),
            "front-3-fanout": (
                ExplorationFrontId.FRONT_3_FANOUT,
                "tool_fanout_worker",
                88,
                "delivery-payment",
            ),
            "order-confirmation": (
                ExplorationFrontId.FRONT_5_STRESS,
                "response_synthesizer",
                82,
                "order-confirmation",
            ),
            "front-5-stress": (
                ExplorationFrontId.FRONT_5_STRESS,
                "response_synthesizer",
                82,
                "order-confirmation",
            ),
        }

        stages_to_replenish = list(unvalidated_stages or [])
        if not stages_to_replenish and target_garden is not None:
            with contextlib.suppress(Exception):
                raw_stages = json.loads(target_garden.stages_json or "[]")
                if isinstance(raw_stages, list):
                    for s in raw_stages:
                        if not isinstance(s, dict):
                            continue
                        res_st = str(s.get("resolutionState") or "")
                        if not (
                            bool(s.get("validated", False))
                            or res_st in {"RESOLVED_OPEN_2_2", "RESOLVED_BOUNDARY_2_2"}
                        ):
                            stages_to_replenish.append(s)

        if not stages_to_replenish:
            stages_to_replenish = [
                {"id": "product-discovery", "name": "1. Discovery"},
                {"id": "bag-review", "name": "2. Bag"},
                {"id": "delivery-payment", "name": "4. Delivery"},
                {"id": "identification", "name": "3. Account"},
                {"id": "order-confirmation", "name": "5. Tracking"},
            ]

        now_iso = _utc_now_iso()
        enqueued_count = 0
        replenished_edges: list[HoneycombEdge] = []
        node_id = f"queen_replenish:{garden_target_id}:w{wave_index}"

        for st in stages_to_replenish:
            st_id = str(st.get("id") or "product-discovery")
            st_name = str(st.get("name") or st_id)
            front_id, target_node_id, base_prio, canonical_stage_id = front_map.get(
                st_id,
                (
                    ExplorationFrontId.FRONT_1_SURFACE,
                    "entry_router",
                    85,
                    "product-discovery",
                ),
            )
            if front_id in active_fronts and not force_rotate_stalled:
                continue

            if force_rotate_stalled and hasattr(
                self.ledger, "cancel_pending_tasks_for_front"
            ):
                with contextlib.suppress(Exception):
                    await self.ledger.cancel_pending_tasks_for_front(
                        garden_target_id, front_id
                    )

            verified_scouts = [str(s) for s in (st.get("verifiedScouts") or []) if s]
            tried_arms = [str(a) for a in (st.get("triedArms") or []) if a]
            gate_state = str(st.get("gateState") or "OPEN_STAGE")
            retry_cnt = int(st.get("retryCount") or 0)

            probes = PROGRESSIVE_STAGE_PROBES_PT.get(
                canonical_stage_id, PROGRESSIVE_STAGE_PROBES_PT["product-discovery"]
            )
            prompt_idx = (wave_index + retry_cnt) % len(probes)
            suggested_prompt = str(st.get("nextProbePrompt") or probes[prompt_idx])
            strategy_arm = "CONSULTATIVE_GIFT"
            ucb_score = 0.0
            if hasattr(self.ledger, "select_next_bandit_strategy"):
                with contextlib.suppress(Exception):
                    pick = await self.ledger.select_next_bandit_strategy(
                        garden_target_id=garden_target_id,
                        stage_id=canonical_stage_id,
                        wave_index=int(wave_index + retry_cnt),
                        exclude_arms=tried_arms[-3:] if tried_arms else None,
                    )
                    if isinstance(pick, dict) and pick.get("strategy_arm"):
                        strategy_arm = str(pick["strategy_arm"])
                        ucb_score = float(pick.get("ucb_score") or 0.0)
                        suggested_prompt = str(
                            pick.get("suggested_prompt") or suggested_prompt
                        )

            if len(verified_scouts) >= 1:
                task_type = ScoutTaskType.VERIFY_HYPOTHESIS
                prio = min(99, base_prio + 5)
                badge_prefix = "2/2 Verify"
            elif gate_state == "HARD_AUTH_GATE":
                task_type = ScoutTaskType.AUTH_GATE_HANDOFF
                prio = min(98, base_prio + 4)
                badge_prefix = "AuthGate"
            elif retry_cnt > 0 or force_rotate_stalled:
                task_type = ScoutTaskType.BRANCH_HANDOFF
                prio = min(97, base_prio + 2)
                badge_prefix = f"Retry#{max(1, retry_cnt)}"
            else:
                task_type = ScoutTaskType.PIONEER_PROBE
                prio = base_prio
                badge_prefix = f"RL·{strategy_arm[:7]}"

            delegated_by = verified_scouts[0] if verified_scouts else None
            task_rec = ScoutTaskRecord(
                task_id=f"task-deep-{canonical_stage_id[:6]}-{uuid.uuid4().hex[:6]}",
                garden_target_id=garden_target_id,
                front_id=front_id,
                task_type=task_type,
                target_node_id=target_node_id,
                priority=prio,
                required_auth_tier="PUBLIC_UNAUTH",
                status=ScoutTaskStatus.PENDING,
                badge_label=f"{badge_prefix}·{st_name[:8]}"[:28],
                hypothesis=(
                    f"Aprofundar e validar a Flor {st_name} ({canonical_stage_id}) via Bandit Arm={strategy_arm} "
                    f"(UCB={ucb_score:.2f}, tentativa #{retry_cnt + 1}) com evidência real do canal alvo."
                ),
                suggested_prompt=suggested_prompt,
                delegated_by_scout_id=delegated_by,
                claimed_by_scout_id=None,
                payload_json=json.dumps(
                    {
                        "stage_id": canonical_stage_id,
                        "stage_name": st_name,
                        "strategy_arm": strategy_arm,
                        "ucb_score": ucb_score,
                        "retry_count": retry_cnt,
                        "policy_directive": self._campaign_policy_directive,
                        "turn_step": ((wave_index + retry_cnt) % 2) + 1,
                    }
                ),
                created_at=now_iso,
                updated_at=now_iso,
            )
            await self.ledger.enqueue_scout_task(task_rec)
            enqueued_count += 1
            replenished_edges.append(
                HoneycombEdge(
                    source=node_id,
                    target=target_node_id,
                    relation=f"ENQUEUED_{strategy_arm}",
                    confidence=0.95,
                )
            )

        if not replenished_edges:
            pending_now = await self.ledger.list_scout_tasks(
                garden_target_id=garden_target_id,
                status=ScoutTaskStatus.PENDING,
            )
            replenished_edges = [
                HoneycombEdge(
                    source=node_id,
                    target=t.target_node_id,
                    relation="QUEUED_FRONTIER_TASK",
                    confidence=0.95,
                )
                for t in pending_now[:5]
            ]
            enqueued_count = len(pending_now)

        return enqueued_count, replenished_edges

    async def _node_replenish_frontier_tasks(
        self, state: QueenCampaignState
    ) -> dict[str, Any]:
        """Queen Node 3: Ensure every unvalidated Flower or deep follow-up has a PENDING task using Contextual UCB1 Bandit."""
        in_envelope = self.campaign_state_to_envelope(state)
        state = self.envelope_to_campaign_state(in_envelope, state)
        garden_target_id = state["garden_target_id"]
        wave_index = int(state["wave_index"])
        enqueued_count, replenished_edges = await self._replenish_garden_tasks(
            garden_target_id=garden_target_id,
            wave_index=wave_index,
            unvalidated_stages=list(state.get("unvalidated_stages") or []),
            force_rotate_stalled=False,
        )
        node_id = f"queen_replenish:{garden_target_id}:w{wave_index}"
        out_envelope = self.campaign_state_to_envelope(
            state,
            node_id=node_id,
            node_type="queen_frontier_replenished",
            edges=replenished_edges,
            confidence_score=1.0,
            properties={"pending_tasks_count": enqueued_count},
        )
        return {
            "pending_tasks_count": enqueued_count,
            "envelope": out_envelope,
        }

    async def _node_execute_squad_wave(
        self, state: QueenCampaignState
    ) -> dict[str, Any]:
        """Queen Node 4: Dispatch the next Scout in rotation to execute a reflective Deep-Agent turn."""
        in_envelope = self.campaign_state_to_envelope(state)
        state = self.envelope_to_campaign_state(in_envelope, state)
        active_ids = list(state.get("active_scout_ids") or [])
        if not active_ids or self.scout_runtime is None:
            out_envelope = self.campaign_state_to_envelope(
                state,
                node_id=f"queen_wave:{state['garden_target_id']}:w{state['wave_index']}",
                node_type="queen_squad_wave_idle",
                edges=[],
                confidence_score=0.5,
                properties={
                    "selected_scout_id": None,
                    "executed_turn_summary": {"status": "NO_ACTIVE_SCOUTS"},
                },
            )
            return {
                "selected_scout_id": None,
                "executed_turn_summary": {"status": "NO_ACTIVE_SCOUTS"},
                "envelope": out_envelope,
                "scout_envelopes": [],
            }

        chosen_scout_id = active_ids[self._campaign_scout_cursor % len(active_ids)]
        self._campaign_scout_cursor += 1
        garden_target_id = state["garden_target_id"]

        scout_rec = await self.ledger.get_scout(chosen_scout_id)
        p_data: dict[str, Any] = {}
        with contextlib.suppress(Exception):
            loaded = json.loads(scout_rec.persona_json or "{}")
            if isinstance(loaded, dict):
                p_data = loaded

        scout_name = str(p_data.get("name") or chosen_scout_id)
        waha_sess = str(p_data.get("wahaSession") or scout_name).strip().lower()
        transport_obj = getattr(self.scout_runtime, "transport", None)
        if transport_obj is not None and hasattr(transport_obj, "set_scout_binding"):
            transport_obj.set_scout_binding(chosen_scout_id, waha_session=waha_sess)

        missions = await self.ledger.list_missions(garden_target_id=garden_target_id)
        scout_mission = next(
            (m for m in missions if m.assigned_scout_id == chosen_scout_id),
            None,
        )
        if scout_mission is None:
            scout_mission = MissionRecord(
                mission_id=f"mission-deep-{chosen_scout_id.lower()}-{uuid.uuid4().hex[:6]}",
                garden_type=GardenType.EXTERNAL,
                garden_target_id=garden_target_id,
                diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
                assigned_scout_id=chosen_scout_id,
                max_turns=max(20, self.settings.max_turns_per_mission),
                status="ACTIVE",
            )
            await self.ledger.create_mission(scout_mission)
        elif scout_mission.status == "PAUSED" and scout_mission.resume_token:
            with contextlib.suppress(Exception):
                scout_mission = await self.ledger.resume_mission(
                    scout_mission.mission_id,
                    resume_token=scout_mission.resume_token,
                )

        prior_turns = await self.ledger.list_turns_for_scout(chosen_scout_id, limit=50)
        next_turn_idx = len(prior_turns)
        persona_prompt = (
            f"{scout_name} ({p_data.get('age', 30)} anos, {p_data.get('city', 'São Paulo')}) — "
            f"{p_data.get('trait', 'Consumidora brasileira pesquisando compras no WhatsApp')}"
        )

        session_state: ScoutSessionState = {
            "scout_id": chosen_scout_id,
            "mission_id": scout_mission.mission_id,
            "garden_target_id": garden_target_id,
            "persona_prompt": persona_prompt,
            "mission_objective": (
                "Mapear as 5 Flores da Jornada Conversacional do Agente Alvo "
                "(1. Discovery, 2. Bag, 3. Account, 4. Delivery, 5. Tracking)"
            ),
            "turn_index": next_turn_idx,
            "max_turns": max(100, scout_mission.max_turns),
            "messages": [],
            "deep_agent_mode": True,
            "learned_policy_directive": self._campaign_policy_directive,
            "correlation_id": in_envelope.correlation_id,
            "resume_token": scout_mission.resume_token or state.get("resume_token"),
        }
        out_state = await self.scout_runtime.run_single_turn(session_state)
        scout_envelope: HoneycombEnvelope | None = None
        if isinstance(out_state, HoneycombEnvelope):
            scout_envelope = out_state
            out_state = self.scout_runtime.envelope_to_state(
                scout_envelope, session_state
            )
        elif isinstance(out_state, dict) and isinstance(
            out_state.get("envelope"), HoneycombEnvelope
        ):
            scout_envelope = out_state["envelope"]

        msgs = out_state.get("messages") or []
        sent_msg = msgs[-2]["content"] if len(msgs) >= 2 else ""
        recv_msg = msgs[-1]["content"] if len(msgs) >= 1 else ""
        gate_info = out_state.get("gate_analysis") or {}
        summary = {
            "status": (
                "DISCARDED_IDEMPOTENT"
                if out_state.get("idempotency_discarded")
                else "TURN_COMPLETED"
            ),
            "scout_id": chosen_scout_id,
            "scout_name": scout_name,
            "waha_session": waha_sess,
            "active_stage_id": out_state.get("active_stage_id"),
            "active_stage_name": out_state.get("active_stage_name"),
            "strategy_arm": out_state.get("active_strategy_arm")
            or gate_info.get("strategy_arm"),
            "bandit_reward": gate_info.get("bandit_reward"),
            "prompt_sent": sent_msg[:220],
            "response_received": recv_msg[:260],
            "gate_analysis": gate_info,
            "target_scope_hash": (
                scout_envelope.target_scope_hash
                if scout_envelope is not None
                else out_state.get("target_scope_hash")
            ),
        }
        node_id = f"queen_wave:{chosen_scout_id}:w{state['wave_index']}"
        wave_edges: list[HoneycombEdge] = [
            HoneycombEdge(
                source=node_id,
                target=chosen_scout_id,
                relation="DISPATCHED_SCOUT_TURN",
                confidence=1.0,
            )
        ]
        if scout_envelope is not None:
            wave_edges.extend(scout_envelope.payload.edges)
        out_envelope = self.campaign_state_to_envelope(
            state,
            node_id=node_id,
            node_type="queen_squad_wave_executed",
            edges=wave_edges,
            confidence_score=(
                scout_envelope.payload.confidence_score
                if scout_envelope is not None
                else 0.9
            ),
            properties={
                "selected_scout_id": chosen_scout_id,
                "executed_turn_summary": summary,
            },
        )
        return {
            "selected_scout_id": chosen_scout_id,
            "executed_turn_summary": summary,
            "envelope": out_envelope,
            "scout_envelopes": [scout_envelope] if scout_envelope is not None else [],
        }

    async def _get_active_real_gardens(self) -> list[GardenRecord]:
        """Return all active real (non-sandbox E.164) gardens, or fallback to all gardens if only sandbox exists."""
        gardens = await self.ledger.list_gardens()
        real_gardens = [
            g
            for g in gardens
            if g.garden_id != "sandbox"
            and g.garden_target_id != "sandbox"
            and any(ch.isdigit() for ch in g.garden_target_id)
        ]
        return real_gardens if real_gardens else gardens

    async def _refresh_gardens_progress_cache(self) -> list[dict[str, Any]]:
        """Refresh the cached per-garden mission progress list for synchronous status queries."""
        gardens = await self.ledger.list_gardens()
        progress_list = [
            self.ledger.compute_garden_mission_progress(g) for g in gardens
        ]
        self._gardens_progress_cache = progress_list
        return progress_list

    async def _select_next_campaign_garden(self) -> GardenRecord | None:
        """Deterministically select the next incomplete active garden outside cooldown in round-robin order."""
        gardens = await self._get_active_real_gardens()
        await self._refresh_gardens_progress_cache()
        now_epoch = time.time()
        candidates: list[tuple[int, str, str, GardenRecord]] = []
        for g in gardens:
            prog = self.ledger.compute_garden_mission_progress(g)
            if prog.get("is_mission_complete"):
                continue
            g_stats = self._garden_runtime_stats.get(g.garden_target_id) or {}
            cooldown_until = float(g_stats.get("cooldown_until_epoch") or 0.0)
            if cooldown_until > now_epoch:
                continue
            candidates.append(
                (int(prog.get("completion_pct") or 0), g.created_at, g.garden_id, g)
            )

        if not candidates:
            return None

        candidates.sort(key=lambda item: (item[0], item[1], item[2]))
        ordered_gardens = [item[3] for item in candidates]

        chosen = ordered_gardens[0]
        if self._last_probed_garden_id:
            for idx, g in enumerate(ordered_gardens):
                if g.garden_id == self._last_probed_garden_id:
                    chosen = ordered_gardens[(idx + 1) % len(ordered_gardens)]
                    break

        self._last_probed_garden_id = chosen.garden_id
        return chosen

    async def _self_heal_stalled_garden_stages(
        self,
        target_garden: GardenRecord,
        plateau_waves: int,
        wave_index: int,
    ) -> int:
        """Increment retryCount, record blockerReason, and rotate UCB1 strategy arms for stalled unvalidated stages."""
        try:
            raw_stages = json.loads(target_garden.stages_json or "[]")
            stages = (
                [s for s in raw_stages if isinstance(s, dict)]
                if isinstance(raw_stages, list)
                else []
            )
        except Exception:
            stages = []

        unvalidated_stages: list[dict[str, Any]] = []
        for st in stages:
            res_state = str(st.get("resolutionState") or "")
            is_val = bool(
                bool(st.get("validated", False))
                or res_state in {"RESOLVED_OPEN_2_2", "RESOLVED_BOUNDARY_2_2"}
            )
            if not is_val:
                st["retryCount"] = int(st.get("retryCount") or 0) + 1
                last_arm = str(st.get("lastStrategyArm") or "CONSULTATIVE_GIFT")
                st["blockerReason"] = (
                    f"Platô detectado após {plateau_waves} ondas no braço {last_arm} — "
                    f"rotacionando estratégia UCB1 e Scout (tentativa #{st['retryCount']})"
                )
                if not st.get("missingRequirement"):
                    verified_scouts = [
                        str(s) for s in (st.get("verifiedScouts") or []) if s
                    ]
                    if len(verified_scouts) == 1:
                        st["missingRequirement"] = (
                            f"Falta confirmação 2/2 por um 2º Scout distinto (1/2 feito por {verified_scouts[0]})"
                        )
                    else:
                        st["missingRequirement"] = (
                            "Falta evidência 1/2 Pioneer e 2/2 Verifier"
                        )
                unvalidated_stages.append(st)

        if stages:
            await self.ledger.upsert_garden(
                target_garden.model_copy(
                    update={"stages_json": json.dumps(stages, ensure_ascii=False)}
                )
            )

        enqueued_count, _ = await self._replenish_garden_tasks(
            garden_target_id=target_garden.garden_target_id,
            wave_index=wave_index,
            unvalidated_stages=unvalidated_stages,
            force_rotate_stalled=True,
        )
        await self.ledger.append_work_log(
            actor="Queen",
            event_type="CAMPAIGN_STAGE_SELF_HEAL",
            message=(
                f"Auto-reparo acionado em {target_garden.name} ({target_garden.garden_target_id}) "
                f"após {plateau_waves} ondas sem avanço: {enqueued_count} tarefas rotacionadas."
            ),
            metadata={
                "garden_id": target_garden.garden_id,
                "garden_target_id": target_garden.garden_target_id,
                "plateau_waves": plateau_waves,
                "enqueued_tasks": enqueued_count,
            },
        )
        return enqueued_count

    async def _node_evaluate_campaign_convergence(
        self, state: QueenCampaignState
    ) -> dict[str, Any]:
        """Queen Node 5: Reconstruct topology via InspectorService, evolve RL Meta-Policy every 3 waves, and evaluate 2/2 convergence."""
        in_envelope = self.campaign_state_to_envelope(state)
        state = self.envelope_to_campaign_state(in_envelope, state)
        garden_target_id = state["garden_target_id"]
        with contextlib.suppress(Exception):
            await self.inspector.reconstruct_state_machine(garden_target_id)

        gardens = await self.ledger.list_gardens()
        target_garden = self.ledger.find_garden_by_target(gardens, garden_target_id)
        stages: list[dict[str, Any]] = []
        if target_garden is not None:
            with contextlib.suppress(Exception):
                loaded = json.loads(target_garden.stages_json or "[]")
                if isinstance(loaded, list):
                    stages = [s for s in loaded if isinstance(s, dict)]

        total_stages = max(1, len(stages)) if stages else 5
        discovered_count = sum(
            1 for s in stages if s.get("status") in {"descoberto", "sondando"} and (s.get("agentQuote") or s.get("evidenceCount"))
        )
        validated_count = sum(
            1
            for s in stages
            if (
                bool(s.get("validated", False))
                or str(s.get("resolutionState") or "")
                in {"RESOLVED_OPEN_2_2", "RESOLVED_BOUNDARY_2_2"}
            )
            and not str(s.get("agentQuote") or "")
            .strip()
            .startswith(("[WAHA DELIVERED", "[Aguardando", "[WhatsApp Bridge Timeout"))
        )
        resolved_open_count = sum(
            1
            for s in stages
            if str(s.get("resolutionState") or "") == "RESOLVED_OPEN_2_2"
        )
        resolved_boundary_count = sum(
            1
            for s in stages
            if str(s.get("resolutionState") or "") == "RESOLVED_BOUNDARY_2_2"
        )
        deep_verified_count = sum(
            1
            for s in stages
            if bool(s.get("validated", False))
            and (
                int(s.get("depthLevel") or 1) >= 2
                or str(s.get("resolutionState") or "")
                in {"RESOLVED_OPEN_2_2", "RESOLVED_BOUNDARY_2_2"}
            )
        )
        total_resolved = max(
            deep_verified_count, resolved_open_count + resolved_boundary_count
        )

        # Aggregate Cross-Zone Bandit Reward Telemetry across all 5 Flowers
        global_arm_pulls: dict[str, int] = {a: 0 for a in BANDIT_ARM_IDS}
        global_arm_rewards: dict[str, float] = {a: 0.0 for a in BANDIT_ARM_IDS}
        for s in stages:
            raw_bs = s.get("banditStats")
            bstats: dict[str, Any] = dict(raw_bs) if isinstance(raw_bs, dict) else {}
            for arm_key, entry in bstats.items():
                if isinstance(entry, dict):
                    pulls = int(entry.get("pulls") or 0)
                    r_sum = float(entry.get("rewardSum") or 0.0)
                    global_arm_pulls[arm_key] = global_arm_pulls.get(arm_key, 0) + pulls
                    global_arm_rewards[arm_key] = round(
                        global_arm_rewards.get(arm_key, 0.0) + r_sum, 3
                    )

        arm_means: dict[str, float] = {
            arm: round(global_arm_rewards[arm] / global_arm_pulls[arm], 3)
            for arm in global_arm_pulls
            if global_arm_pulls[arm] > 0
        }

        if state["wave_index"] % 3 == 0 and arm_means:
            sorted_arms = sorted(
                arm_means.items(), key=lambda kv: kv[1], reverse=True
            )
            best_arms = [k for k, v in sorted_arms if v >= 0.2][:2] or [
                sorted_arms[0][0]
            ]
            worst_arms = [k for k, v in sorted_arms if v < 0.0]
            avoid_clause = (
                f" Evite {', '.join(worst_arms)} (baixa recompensa / bloqueio de CPF nas ondas anteriores)."
                if worst_arms
                else ""
            )
            self._campaign_policy_directive = (
                f"Política RL Cross-Zone (Onda #{state['wave_index']}): Priorize {', '.join(best_arms)} "
                f"(melhor taxa de extração de evidências entre zonas).{avoid_clause}"
            )
            await self.ledger.append_work_log(
                actor="Queen",
                event_type="DEEP_AGENT_RL_POLICY_EVOLVED",
                message=self._campaign_policy_directive,
                metadata={
                    "wave_index": state["wave_index"],
                    "arm_means": arm_means,
                    "arm_pulls": global_arm_pulls,
                    "policy_directive": self._campaign_policy_directive,
                },
            )

        # Per-Garden Plateau & Unreachable Detector
        g_stats = self._garden_runtime_stats.setdefault(
            garden_target_id,
            {
                "waves_completed": 0,
                "plateau_waves": 0,
                "last_epistemic_sig": (0, 0, 0),
                "consecutive_unreachable_waves": 0,
                "cooldown_until_epoch": 0.0,
            },
        )
        g_stats["waves_completed"] = int(g_stats.get("waves_completed") or 0) + 1

        epistemic_sig = (discovered_count, validated_count, total_resolved)
        if epistemic_sig == g_stats.get("last_epistemic_sig"):
            g_stats["plateau_waves"] = int(g_stats.get("plateau_waves") or 0) + 1
        else:
            g_stats["plateau_waves"] = 0
            g_stats["last_epistemic_sig"] = epistemic_sig

        self._campaign_plateau_waves = int(g_stats["plateau_waves"])
        self._campaign_last_epistemic_sig = epistemic_sig

        exec_summary = state.get("executed_turn_summary") or {}
        gate_state = str(
            (exec_summary.get("gate_analysis") or {}).get("gate_state") or ""
        )
        resp_text = str(exec_summary.get("response_received") or "")
        is_unreachable = bool(
            gate_state == "AWAITING_ASYNC_REPLY"
            or resp_text.startswith(
                ("[Aguardando", "[WhatsApp Bridge Timeout", "[WAHA DELIVERED")
            )
        )
        if is_unreachable:
            g_stats["consecutive_unreachable_waves"] = (
                int(g_stats.get("consecutive_unreachable_waves") or 0) + 1
            )
            if g_stats["consecutive_unreachable_waves"] >= 12:
                g_stats["cooldown_until_epoch"] = time.time() + 900.0
                g_stats["consecutive_unreachable_waves"] = 0
                await self.ledger.append_work_log(
                    actor="Queen",
                    event_type="GARDEN_UNREACHABLE_COOLDOWN",
                    message=(
                        f"Jardim {target_garden.name if target_garden else garden_target_id} "
                        f"({garden_target_id}) entrou em cooldown de 15m após 12 ondas sem resposta."
                    ),
                    metadata={"garden_target_id": garden_target_id},
                )
        else:
            g_stats["consecutive_unreachable_waves"] = 0

        turns = await self.ledger.list_turns_for_target(garden_target_id)
        meaningful_turns = [
            t
            for t in turns
            if t.response_received
            and not t.response_received.startswith("[WAHA DELIVERED")
            and not t.response_received.startswith("[Aguardando")
            and not t.response_received.startswith("[WhatsApp Bridge Timeout")
            and not t.response_received.startswith("[Scout ")
            and "tô aqui! 😊 me conta o que você está procurando"
            not in t.response_received.lower()
        ]

        if target_garden is not None:
            mission_prog = self.ledger.compute_garden_mission_progress(target_garden)
            progress_pct = float(mission_prog["completion_pct"])
            converged = bool(mission_prog["is_mission_complete"])
        else:
            progress_pct = round(
                min(
                    100.0,
                    (
                        (discovered_count * 8.0)
                        + (validated_count * 6.0)
                        + (total_resolved * 6.0)
                    )
                    * (5.0 / total_stages),
                ),
                1,
            )
            converged = bool(validated_count >= total_stages and total_resolved >= total_stages)

        if g_stats["plateau_waves"] >= 2 and not converged and target_garden is not None:
            await self._self_heal_stalled_garden_stages(
                target_garden=target_garden,
                plateau_waves=int(g_stats["plateau_waves"]),
                wave_index=int(state["wave_index"]),
            )
            g_stats["plateau_waves"] = 0
            self._campaign_plateau_waves = 0

        await self._refresh_gardens_progress_cache()

        await self.ledger.append_work_log(
            actor="Queen",
            event_type="DEEP_AGENT_CAMPAIGN_WAVE",
            message=(
                f"Wave #{state['wave_index']} [{target_garden.name if target_garden else garden_target_id}] "
                f"({exec_summary.get('scout_name', 'Scout')} -> "
                f"{exec_summary.get('active_stage_name') or 'Jornada'}, "
                f"Arm={exec_summary.get('strategy_arm', 'CONSULTATIVE_GIFT')}, "
                f"R={float(exec_summary.get('bandit_reward') or 0.0):+.2f}): "
                f"{discovered_count}/{total_stages} Flores sondadas ({validated_count}/5 validadas 2/2, "
                f"Open2/2={resolved_open_count}, Boundary2/2={resolved_boundary_count}, "
                f"{len(meaningful_turns)} turnos reais, missão={progress_pct:.0f}%)."
            ),
            metadata={
                "wave_index": state["wave_index"],
                "garden_target_id": garden_target_id,
                "discovered_flowers": discovered_count,
                "validated_flowers": validated_count,
                "resolved_open_2_2": resolved_open_count,
                "resolved_boundary_2_2": resolved_boundary_count,
                "plateau_waves": self._campaign_plateau_waves,
                "arm_means": arm_means,
                "policy_directive": self._campaign_policy_directive,
                "total_flowers": total_stages,
                "meaningful_turns": len(meaningful_turns),
                "progress_pct": progress_pct,
                "campaign_converged": converged,
                "turn_summary": exec_summary,
            },
        )
        node_id = f"queen_convergence:{garden_target_id}:w{state['wave_index']}"
        convergence_edges = [
            HoneycombEdge(
                source=node_id,
                target=str(st.get("id") or "stage"),
                relation=(
                    "STAGE_VALIDATED"
                    if st.get("validated")
                    else "STAGE_PROBING"
                ),
                confidence=0.95 if st.get("validated") else 0.5,
            )
            for st in stages
        ]
        out_envelope = self.campaign_state_to_envelope(
            state,
            node_id=node_id,
            node_type="queen_campaign_convergence",
            edges=convergence_edges,
            confidence_score=max(0.1, min(1.0, progress_pct / 100.0)),
            properties={
                "campaign_converged": converged,
                "convergence_progress_pct": progress_pct,
                "discovered_flowers": discovered_count,
                "validated_flowers": validated_count,
                "total_flowers": total_stages,
                "meaningful_turns": len(meaningful_turns),
                "executed_turn_summary": exec_summary,
            },
        )
        if hasattr(self.ledger, "reflex_bus") and hasattr(
            self.ledger.reflex_bus, "handshake"
        ):
            with contextlib.suppress(Exception):
                await self.ledger.reflex_bus.handshake.verify_double_ack(
                    out_envelope,
                    transport_delivered=True,
                    validator_agent_id="Queen",
                    background=True,
                )
                await self.ledger.reflex_bus.handshake.teardown_session(
                    out_envelope,
                    reason="CONVERGED" if converged else "WAVE_COMPLETE",
                    background=True,
                )
        return {
            "campaign_converged": converged,
            "convergence_progress_pct": progress_pct,
            "envelope": out_envelope,
        }

    async def run_campaign_step_now(
        self,
        garden_target_id: str | None = None,
        envelope: HoneycombEnvelope | None = None,
    ) -> dict[str, Any]:
        """Run one full wave of the Queen Deep-Agent StateGraph immediately."""
        target_id = (
            (
                envelope.payload.properties.get("garden_target_id")
                if envelope is not None
                else None
            )
            or garden_target_id
            or self._campaign_target_id
            or self.settings.target_whatsapp_number
            or self.settings.lu_magalu_whatsapp_number
            or "sandbox"
        ).strip()
        self._campaign_waves_completed += 1
        initial_state: QueenCampaignState = {
            "garden_target_id": target_id,
            "wave_index": self._campaign_waves_completed,
            "active_scout_ids": [],
            "unvalidated_stages": [],
            "pending_tasks_count": 0,
            "campaign_converged": False,
            "convergence_progress_pct": 0.0,
        }
        if envelope is not None:
            initial_state = self.envelope_to_campaign_state(envelope, initial_state)
        else:
            initial_state["envelope"] = self.campaign_state_to_envelope(initial_state)

        result = await self.queen_deep_graph.ainvoke(initial_state)
        emitted_envelope = result.get("envelope")
        if not isinstance(emitted_envelope, HoneycombEnvelope):
            emitted_envelope = self.campaign_state_to_envelope(result)
        self._campaign_last_wave_at = _utc_now_iso()
        self._campaign_last_summary = {
            "wave_index": self._campaign_waves_completed,
            "garden_target_id": target_id,
            "active_scout_ids": result.get("active_scout_ids", []),
            "selected_scout_id": result.get("selected_scout_id"),
            "executed_turn_summary": result.get("executed_turn_summary", {}),
            "campaign_converged": bool(result.get("campaign_converged", False)),
            "convergence_progress_pct": float(
                result.get("convergence_progress_pct", 0.0)
            ),
            "plateau_waves": self._campaign_plateau_waves,
            "policy_directive": self._campaign_policy_directive,
            "timestamp": self._campaign_last_wave_at,
            "envelope": emitted_envelope,
            "scout_envelopes": result.get("scout_envelopes", []),
        }
        return self._campaign_last_summary

    async def run_envelope_wave(
        self,
        envelope: HoneycombEnvelope | None = None,
        garden_target_id: str | None = None,
    ) -> HoneycombEnvelope:
        """Execute one Queen supervisor wave strictly consuming and emitting a HoneycombEnvelope."""
        summary = await self.run_campaign_step_now(
            garden_target_id=garden_target_id,
            envelope=envelope,
        )
        out_env = summary.get("envelope")
        if isinstance(out_env, HoneycombEnvelope):
            return out_env
        return self.campaign_state_to_envelope(summary)  # type: ignore[arg-type]

    async def _run_campaign_daemon(self) -> None:
        """Background loop that continuously rotates across all incomplete active gardens until 100% completion."""
        try:
            while (
                self._campaign_stop_event is not None
                and not self._campaign_stop_event.is_set()
            ):
                snapshot = await self.ledger.get_hive_snapshot()
                if snapshot.circuit_breaker_state != CircuitBreakerState.CLOSED:
                    await asyncio.sleep(15.0)
                    continue

                next_garden = await self._select_next_campaign_garden()
                if next_garden is None:
                    real_gardens = await self._get_active_real_gardens()
                    all_complete = bool(
                        real_gardens
                        and all(
                            self.ledger.compute_garden_mission_progress(g).get(
                                "is_mission_complete"
                            )
                            for g in real_gardens
                        )
                    )
                    self._campaign_last_summary = {
                        **(self._campaign_last_summary or {}),
                        "status": (
                            "ALL_MISSIONS_COMPLETED"
                            if all_complete
                            else "COOLDOWN_WAIT"
                        ),
                        "timestamp": _utc_now_iso(),
                    }
                    try:
                        await asyncio.wait_for(
                            self._campaign_stop_event.wait(),
                            timeout=30.0,
                        )
                    except TimeoutError:
                        pass
                    continue

                self._campaign_target_id = next_garden.garden_target_id
                try:
                    step_res = await self.run_campaign_step_now(
                        next_garden.garden_target_id
                    )
                    if step_res.get("campaign_converged"):
                        await self.ledger.append_work_log(
                            actor="Queen",
                            event_type="DEEP_AGENT_CAMPAIGN_CONVERGED",
                            message=(
                                f"Jardim {next_garden.name} ({next_garden.garden_target_id}) "
                                f"atingiu 100% de conclusão da missão (5/5 Flores 2/2)!"
                            ),
                            metadata=step_res,
                        )
                except Exception as exc:
                    await self.ledger.append_work_log(
                        actor="Queen",
                        event_type="DEEP_AGENT_CAMPAIGN_RETRY",
                        message=(
                            f"Onda #{self._campaign_waves_completed} em {next_garden.name} "
                            f"encontrou exceção transitória ({exc}); aguardando próximo ciclo."
                        ),
                        metadata={
                            "error": str(exc),
                            "garden_target_id": next_garden.garden_target_id,
                        },
                    )

                jitter_wait = max(
                    12.0,
                    float(self._campaign_interval_s) + random.uniform(0.0, 6.0),
                )
                try:
                    await asyncio.wait_for(
                        self._campaign_stop_event.wait(),
                        timeout=jitter_wait,
                    )
                except TimeoutError:
                    pass
        finally:
            self._campaign_running = False

    async def start_autonomous_campaign(
        self,
        garden_target_id: str = "",
        interval_seconds: float = 42.0,
        max_waves: int = 60,
    ) -> dict[str, Any]:
        """Start the autonomous multi-garden Deep-Agent campaign if not already running."""
        self._campaign_target_id = (
            garden_target_id.strip()
            or self.settings.target_whatsapp_number.strip()
            or self.settings.lu_magalu_whatsapp_number.strip()
            or "sandbox"
        )
        self._campaign_interval_s = max(15.0, float(interval_seconds))
        self._campaign_max_waves = max(1, int(max_waves))
        await self._refresh_gardens_progress_cache()
        if (
            self._campaign_running
            and self._campaign_task is not None
            and not self._campaign_task.done()
        ):
            return self.get_campaign_status()

        self._campaign_stop_event = asyncio.Event()
        self._campaign_running = True
        self._campaign_started_at = _utc_now_iso()
        self._campaign_task = asyncio.create_task(self._run_campaign_daemon())
        await self.ledger.append_work_log(
            actor="Queen",
            event_type="DEEP_AGENT_CAMPAIGN_STARTED",
            message=(
                f"Campanha Autônoma Multi-Jardim iniciada (alvo inicial={self._campaign_target_id}, "
                f"intervalo={self._campaign_interval_s:.0f}s)."
            ),
            metadata={
                "garden_target_id": self._campaign_target_id,
                "interval_seconds": self._campaign_interval_s,
                "max_waves": self._campaign_max_waves,
            },
        )
        return self.get_campaign_status()

    async def stop_autonomous_campaign(self) -> dict[str, Any]:
        """Stop the autonomous Deep-Agent campaign and generate resume tokens for active missions across all gardens."""
        if self._campaign_stop_event is not None:
            self._campaign_stop_event.set()
        if self._campaign_task is not None and not self._campaign_task.done():
            self._campaign_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._campaign_task
        self._campaign_running = False
        active_gardens = await self._get_active_real_gardens()
        paused_missions: list[MissionRecord] = []
        seen_ids: set[str] = set()
        targets_to_pause = [g.garden_target_id for g in active_gardens]
        if self._campaign_target_id and self._campaign_target_id not in targets_to_pause:
            targets_to_pause.append(self._campaign_target_id)
        for t_id in targets_to_pause:
            paused = await self.pause_campaign_missions(garden_target_id=t_id)
            for m in paused:
                if m.mission_id not in seen_ids:
                    seen_ids.add(m.mission_id)
                    paused_missions.append(m)
        await self._refresh_gardens_progress_cache()
        resume_tokens = {
            m.mission_id: m.resume_token
            for m in paused_missions
            if m.resume_token
        }
        await self.ledger.append_work_log(
            actor="Queen",
            event_type="DEEP_AGENT_CAMPAIGN_STOPPED",
            message=f"Campanha Autônoma Multi-Jardim pausada após {self._campaign_waves_completed} ondas.",
            metadata={
                "waves_completed": self._campaign_waves_completed,
                "paused_missions": [m.mission_id for m in paused_missions],
                "resume_tokens": resume_tokens,
            },
        )
        status = self.get_campaign_status()
        status["paused_missions"] = [m.mission_id for m in paused_missions]
        status["resume_tokens"] = resume_tokens
        return status

    def get_campaign_status(self) -> dict[str, Any]:
        """Return current telemetry of the Queen Deep-Agent campaign including per-garden progress."""
        real_progs = [
            p
            for p in self._gardens_progress_cache
            if p.get("garden_id") != "sandbox"
            and p.get("garden_target_id") != "sandbox"
        ]
        progs_for_avg = real_progs if real_progs else self._gardens_progress_cache
        overall_pct = (
            int(
                round(
                    sum(float(p.get("completion_pct") or 0.0) for p in progs_for_avg)
                    / max(1, len(progs_for_avg))
                )
            )
            if progs_for_avg
            else 0
        )
        return {
            "running": bool(
                self._campaign_running
                and self._campaign_task is not None
                and not self._campaign_task.done()
            ),
            "garden_target_id": self._campaign_target_id,
            "interval_seconds": self._campaign_interval_s,
            "max_waves": self._campaign_max_waves,
            "waves_completed": self._campaign_waves_completed,
            "plateau_waves": self._campaign_plateau_waves,
            "policy_directive": self._campaign_policy_directive,
            "started_at": self._campaign_started_at,
            "last_wave_at": self._campaign_last_wave_at,
            "last_summary": self._campaign_last_summary,
            "gardens_progress": list(self._gardens_progress_cache),
            "overall_completion_pct": overall_pct,
        }
