"""FastAPI server exposing REST (/api/* and /api/v1/*) and WebSocket (/ws/hive) contracts."""

import asyncio
import base64
import contextlib
import hmac
import ipaddress
import json
import mimetypes
import os
import re
import shutil
import subprocess
import time
import urllib.parse
import uuid
from collections import deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from pydantic import BaseModel

from agents_swarm import __version__
from agents_swarm.bridge.whatsapp_client import (
    HybridHiveTransport,
    SimulatedGardenTransport,
)
from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.gardens.sandbox_scheduler import SandboxGardenScheduler
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.computer_use import (
    ComputerUseProbeResult,
    ControlOwner,
    IncubatorComputerUseService,
    LiveSessionSnapshot,
    validate_remote_cdp_url,
)
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.incubator.sandbox_webchat import render_sandbox_webchat_html
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.mcp.catalog import (
    BLOCKED_ROUTES,
    MCP_PROMPTS,
    MCP_RESOURCES,
    MCP_TOOLS,
    TOOL_MAP,
    build_client_configs,
)
from agents_swarm.mcp.client import HiveLocalClient, HiveLocalClientError
from agents_swarm.models import (
    CANONICAL_SCOUT_SESSION_MAP,
    DDD_REGION_MAP,
    DiagnosticDimension,
    DiagnosticReport,
    ExplorationFrontId,
    GardenRecord,
    GardenType,
    HiveEfficiencyTelemetry,
    HiveSnapshot,
    LangGraphTopologyReport,
    MissionRecord,
    PresenceState,
    QueenTerminalReply,
    RoomId,
    ScoutRecord,
    ScoutState,
    ScoutTaskRecord,
    ScoutTaskStatus,
    ScoutTaskType,
    SetupCostEstimate,
    TurnRecord,
)
from agents_swarm.preflight import (
    PreflightReport,
    execute_preflight_action,
    run_full_preflight,
)
from agents_swarm.queen.controller import QueenController
from agents_swarm.scouts.graph import ScoutAgentRuntime
from agents_swarm.server.whats_new import (
    SystemVersionInfo,
    WhatsNewPayload,
    get_current_whats_new,
)
from agents_swarm.server.whats_new import (
    check_system_update as check_system_update_service,
)


class PreflightActionRequest(BaseModel):
    action: str


class TerminalInputRequest(BaseModel):
    user_input: str


class EstimateRequest(BaseModel):
    target_scouts: int = 5
    external_missions: int = 4


class SimulateActionRequest(BaseModel):
    mode: str = "EXTERNAL_PROBE"
    target_id: str = "lu-magalu-wa"


class IncubateScoutRequest(BaseModel):
    name: str
    role: str = "Multitask Scout"
    channel: str = "WhatsApp Multi-Device"
    mission_focus: str = ""


class TransitionScoutRequest(BaseModel):
    new_state: ScoutState
    reason: str = "Operator state transition via Hive Orchestration"


class ChecklistToggleRequest(BaseModel):
    item_id: str


class CreateGardenRequest(BaseModel):
    garden_id: str | None = None
    garden_target_id: str | None = None
    name: str
    access_channel: str = "WhatsApp Official Bot"
    mission_description: str = ""
    bee_count: int = 4
    stages: list[dict[str, Any]] = []


class HiveRuntimeSettingsPayload(BaseModel):
    ai_provider: str = "gemini_studio"
    api_key: str = ""
    llm_base_url: str = ""
    primary_model: str = "gemini-flash-latest"
    queen_reasoning_enabled: bool = True
    multimodal_voice_image_enabled: bool = True
    whatsapp_bridge_url: str = "http://localhost:3001"
    target_whatsapp_number: str = ""
    default_mission_instructions: str = ""
    residential_route_guard: bool = True
    sandbox_min_turns: int = 40
    operator_webhook_url: str = ""
    target_pacing_min_gap_s: float = 1.5
    target_active_scouts: int = 5
    max_turns_per_mission: int = 15
    auto_thermal_cooldown: bool = True
    homeostasis_interval_s: float = 3.0
    transcribe_voice_notes: bool = True
    share_garden_recordings: bool = False
    swarm_telemetry: bool = True
    scout_traces: bool = True


class HiveRuntimeSettingsResponse(BaseModel):
    ai_provider: str
    has_api_key: bool
    masked_api_key: str
    llm_base_url: str
    primary_model: str
    queen_model: str
    warmup_model: str
    tts_model: str
    queen_reasoning_enabled: bool
    multimodal_voice_image_enabled: bool
    whatsapp_bridge_url: str
    target_whatsapp_number: str
    default_mission_instructions: str
    residential_route_guard: bool
    sandbox_min_turns: int
    operator_webhook_url: str
    target_pacing_min_gap_s: float
    target_active_scouts: int
    max_turns_per_mission: int
    auto_thermal_cooldown: bool
    homeostasis_interval_s: float
    transcribe_voice_notes: bool
    share_garden_recordings: bool
    swarm_telemetry: bool
    scout_traces: bool


class ConnectionTestRequest(BaseModel):
    ai_provider: str = "gemini_studio"
    api_key: str = ""
    llm_base_url: str = ""
    primary_model: str = "gemini-flash-latest"


class ConnectionTestResponse(BaseModel):
    ok: bool
    mode: str
    model: str
    latency_ms: int
    message: str


class ScoutMicroVMSpec(BaseModel):
    isolated: bool
    runtime_engine: str
    engine: str
    vm_id: str
    vcpu_ram: str = "Fernet AES-128-CBC · HMAC-SHA256"
    vcpu: int = 1
    ram_mb: int = 512
    network_namespace: str
    netns: str
    vault_mount: str = "sqlite://identity_triads"
    status_label: str = "ISOLATED SESSION"


class ScoutMissionSpec(BaseModel):
    garden_name: str
    access_channel: str
    assigned_stage: str
    audit_focus: str
    queen_directive: str


class ScoutIdentitySpec(BaseModel):
    masked_wa_id: str
    proxy_asn: str
    masked_ip: str
    ratchet_step_count: int
    llm_engine: str
    state_graph: str
    persona_style: str


class ScoutToolSpec(BaseModel):
    tool_id: str
    id: str
    label: str
    description: str
    scope: str
    status: str


class ScoutLogEvent(BaseModel):
    id: str
    timestamp: str
    category: str
    stage_label: str
    prompt_or_action: str
    response_or_detail: str
    actor: str
    summary: str
    trace_id: str | None = None
    trace_url: str | None = None


class ScoutProfileResponse(BaseModel):
    scout_id: str
    display_name: str
    name: str
    role: str
    active_task_badge: str = "Standby · Multitask"
    active_task_detail: str = ""
    active_front_id: str = "front-1-surface"
    handoff_from_scout: str | None = None
    state: ScoutState
    room_id: RoomId
    day_age: int
    days_alive: int
    maturity_score: float
    heat_score: float
    sandbox_turns: int
    jitter: str
    health_label: str
    microvm: ScoutMicroVMSpec
    runtime: ScoutMicroVMSpec
    mission: ScoutMissionSpec
    identity: ScoutIdentitySpec
    tools: list[ScoutToolSpec]
    logs: list[ScoutLogEvent]
    scout: ScoutRecord


class CredentialPoolUpdateRequest(BaseModel):
    scout_id_or_session: str = "bia"
    cpf_mode: str | None = None
    cpf_value: str | None = None
    full_name: str | None = None
    birth_date: str | None = None
    email_address: str | None = None
    cep: str | None = None
    otp_mode: str | None = None
    imap_host: str | None = None
    last_otp_code: str | None = None
    regenerate_mod11_cpf: bool = False


class QueenIncubateAuthGateRequest(BaseModel):
    scout_id_or_session: str = "bia"
    step_action: str = "PREPARE_ALL_OR_ADVANCE"
    otp_code_override: str | None = None
    imap_password: str | None = None


class IncubatorComputerUseProbeRequest(BaseModel):
    scout_id: str = "maya"
    target_url: str = ""
    action: str = "inspect"
    mode_override: str | None = None


class IncubatorComputerUseToggleRequest(BaseModel):
    enabled: bool
    mode: str | None = None
    cdp_url: str | None = None


class IncubatorLiveSessionStartRequest(BaseModel):
    scout_id: str = "flora"
    cep: str = "01310-100"
    preset_id: str = "sandbox"
    target_url: str = ""
    mode_override: str | None = None


class IncubatorLiveSessionControlRequest(BaseModel):
    action: str  # "set_control" | "start_mission" | "stop_mission" | "navigate"
    owner: ControlOwner | None = None
    mission: str = "commerce_chat"
    preset_id: str = ""
    target_url: str = ""
    cep: str = ""


class IncubatorCreateAgentRequest(BaseModel):
    name: str
    cep: str = "01310-100"
    use_email: bool = True
    email_address: str = ""
    use_whatsapp: bool = True
    whatsapp_number: str = ""


class IncubatorEmailAuthRequest(BaseModel):
    email_address: str = ""
    imap_host: str = "imap.gmail.com"
    imap_password: str = ""



DEFAULT_CHECKLISTS_BY_STATE: dict[str, list[dict[str, Any]]] = {
    ScoutState.INCUBATING.value: [
        {"id": "cred-assign", "label": "Credential Assignment", "done": True},
        {"id": "route-bind", "label": "Route Binding", "done": True},
        {"id": "persona-cal", "label": "Profile Calibration", "done": False},
    ],
    ScoutState.SANDBOX_MATURING.value: [
        {"id": "p2p-text", "label": "Text Warmup", "done": True},
        {"id": "voice-jitter", "label": "Voice Cadence", "done": True},
        {"id": "standby-verify", "label": "Standby Check", "done": False},
    ],
    ScoutState.QUARANTINED.value: [
        {"id": "thermal-rest", "label": "Thermal Cooldown", "done": True},
        {"id": "cred-renew", "label": "Credential Renewal", "done": True},
        {"id": "route-recheck", "label": "Route Check", "done": False},
    ],
}


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _validate_safe_url(raw_url: str, *, allow_empty: bool = True) -> str:
    """Validate HTTP(S) URLs against SSRF to cloud metadata endpoints or non-HTTP schemes."""
    cleaned = (raw_url or "").strip()
    if not cleaned:
        if allow_empty:
            return ""
        raise ValueError("URL cannot be empty")
    if "\r" in cleaned or "\n" in cleaned:
        raise ValueError("Invalid control characters in URL")
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise ValueError(f"SSRF Guard: Unsupported URL scheme '{parsed.scheme}'")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ValueError("URL hostname is required")
    if host in {"169.254.169.254", "metadata.google.internal", "100.100.100.200"} or host.endswith(
        ".internal"
    ):
        raise ValueError(f"SSRF Guard: Cloud metadata host '{host}' is blocked")
    with contextlib.suppress(ValueError):
        ip_obj = ipaddress.ip_address(host)
        if ip_obj.is_link_local or ip_obj.is_multicast:
            raise ValueError(f"SSRF Guard: Link-local/multicast IP '{host}' is blocked")
    return cleaned


def _room_for_state(state: ScoutState) -> RoomId:
    mapping = {
        ScoutState.INCUBATING: RoomId.INCUBATOR_CHAMBER,
        ScoutState.SANDBOX_MATURING: RoomId.SANDBOX_GARDEN,
        ScoutState.STANDBY_READY: RoomId.STANDBY_CHAMBER,
        ScoutState.ACTIVE_EXTERNAL: RoomId.EXTERNAL_GARDEN,
        ScoutState.QUARANTINED: RoomId.INCUBATOR_CHAMBER,
    }
    return mapping.get(state, RoomId.STANDBY_CHAMBER)


DEFAULT_FRONTEND_DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"


def create_app(
    ledger: HoneycombLedger | None = None,
    queen: QueenController | None = None,
    scheduler: SandboxGardenScheduler | None = None,
    inspector: InspectorService | None = None,
    settings: HiveSettings | None = None,
    frontend_dist_dir: Path | None = None,
) -> FastAPI:
    """Create and wire the FastAPI application for the Agents Swarm Hive."""
    is_standalone_server = ledger is None
    cfg = settings or HiveSettings()
    hive_ledger = ledger or HoneycombLedger(
        db_path=cfg.honeycomb_db_path,
        read_pool_size=cfg.sqlite_read_pool_size,
    )
    vault = (
        queen.incubator.vault
        if (queen is not None and getattr(queen, "incubator", None) is not None)
        else IdentityVault(cfg.hive_master_key)
    )
    incubator = (
        queen.incubator
        if (queen is not None and getattr(queen, "incubator", None) is not None)
        else IncubatorService(ledger=hive_ledger, vault=vault, settings=cfg)
    )
    incubator_cu = IncubatorComputerUseService(settings=cfg, ledger=hive_ledger)
    hive_inspector = inspector or InspectorService(ledger=hive_ledger, settings=cfg)
    transport = HybridHiveTransport(settings=cfg, incubator=incubator)
    hybrid_transport = transport
    shared_genai = (
        queen.genai
        if (queen is not None and hasattr(queen, "genai"))
        else GenAIGateway(cfg)
    )
    scout_runtime = ScoutAgentRuntime(
        ledger=hive_ledger,
        transport=transport,
        settings=cfg,
        sleep_scale=0.0,
        incubator=incubator,
        inspector=hive_inspector,
        genai_gateway=shared_genai,
    )
    hive_queen = queen or QueenController(
        ledger=hive_ledger,
        incubator=incubator,
        settings=cfg,
        scout_runtime=scout_runtime,
        genai_gateway=shared_genai,
    )
    hive_scheduler = scheduler or SandboxGardenScheduler(
        ledger=hive_ledger, settings=cfg
    )
    from agents_swarm.gardens.marketplace import MarketplaceHomologationQueue

    marketplace_homologation_queue = MarketplaceHomologationQueue(
        ledger=hive_ledger,
        transport=hybrid_transport,
        settings=cfg,
        scheduler=hive_scheduler,
    )

    async def _reset_hive_to_zero() -> None:
        """Reset Honeycomb SQLite ledger to a clean Zero State (0 scouts, 0 turns, 1 unmapped Sandbox garden template)."""
        await hive_ledger.reset_for_surgical_calibration(
            target_active_scouts=cfg.target_active_scouts
        )
        await _seed_default_sandbox_garden()
        await hive_ledger.run_wal_checkpoint("RESTART")

    async def _calibrate_surgical_hive() -> None:
        """Explicitly load the interactive Sandbox Demo Squad (invoked only on operator demo request or surgical calibration test)."""
        await hive_ledger.reset_for_surgical_calibration(
            target_active_scouts=cfg.target_active_scouts
        )
        now_utc = datetime.now(UTC)
        eighty_h_ago = (now_utc - timedelta(hours=80)).isoformat()
        ten_h_ago = (now_utc - timedelta(hours=10)).isoformat()
        one_h_ago = (now_utc - timedelta(hours=1)).isoformat()
        one_twenty_h_ago = (now_utc - timedelta(hours=120)).isoformat()

        veteran_personas: list[dict[str, Any]] = [
            {
                "name": "Scout-001",
                "role": "Multitask Scout",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "1. Surface Scope",
                "active_task_badge": "1/2 Pioneer · Surface",
                "active_task_detail": "Probing entry router (__start__ -> router_llm) and capability boundaries.",
                "active_front_id": "front-1-surface",
                "handoff_from_scout": None,
                "lastMessage": "Mapped entry router prompt boundaries and initial capability menu.",
                "daysAlive": 14,
                "healthLabel": "In Field",
                "flowerId": "front-1-surface",
                "carryingPollen": False,
                "cpfAuthenticated": True,
                "phaseOffset": 0.3,
            },
            {
                "name": "Scout-002",
                "role": "Multitask Scout",
                "region": "PE-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Standby Pool",
                "active_task_badge": "2/2 Verify · Intent OR",
                "active_task_detail": "Ready in work-stealing pool for cross-Scout 2/2 verification & handoffs.",
                "active_front_id": "front-2-routing",
                "handoff_from_scout": "Scout-001",
                "lastMessage": "Em Standby — pronta para assumir handoffs 2/2 e ramos condicionais em paralelo.",
                "daysAlive": 11,
                "healthLabel": "Standby",
                "flowerId": "front-2-routing",
                "carryingPollen": False,
                "cpfAuthenticated": False,
                "phaseOffset": 1.8,
            },
            {
                "name": "Scout-003",
                "role": "Multitask Scout",
                "region": "PE-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Standby Pool",
                "active_task_badge": "Handoff ← S-001 · Tools",
                "active_task_detail": "Queued to probe parallel tool fan-out and state checkpointer gates.",
                "active_front_id": "front-3-fanout",
                "handoff_from_scout": "Scout-001",
                "lastMessage": "Em Standby — aguardando handoff paralelo de ferramentas ou gate de estado.",
                "daysAlive": 9,
                "healthLabel": "Standby",
                "flowerId": "front-3-fanout",
                "carryingPollen": False,
                "cpfAuthenticated": False,
                "phaseOffset": 3.2,
            },
            {
                "name": "Scout-004",
                "role": "Multitask Scout",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Standby Pool",
                "active_task_badge": "Standby · State Gate",
                "active_task_detail": "Standby general-purpose Scout ready for state/auth persistence probes.",
                "active_front_id": "front-4-state-auth",
                "handoff_from_scout": None,
                "lastMessage": "Em Standby — pronta para sondagem de persistência de sessão e auth gate.",
                "daysAlive": 7,
                "healthLabel": "Standby",
                "flowerId": "front-4-state-auth",
                "carryingPollen": False,
                "cpfAuthenticated": False,
                "phaseOffset": 4.5,
            },
            {
                "name": "Scout-005",
                "role": "Multitask Scout",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Standby Pool",
                "active_task_badge": "Standby · Stress/Synth",
                "active_task_detail": "Warmed up and ready in Standby Pool for stress and synthesizer probes.",
                "active_front_id": "front-5-stress",
                "handoff_from_scout": None,
                "lastMessage": "Warmed up and ready in Standby Pool for Front 5 dispatch.",
                "daysAlive": 12,
                "healthLabel": "Standby",
                "flowerId": "front-5-stress",
                "carryingPollen": False,
                "cpfAuthenticated": False,
                "phaseOffset": 3.7,
            },
        ]
        demo_turns = [
            (
                "1. Surface Scope",
                "Oi! Estou procurando uma cafeteira expresso automática em promoção, quais opções estão em estoque?",
                "Encontrei 3 opções de Cafeteira Expresso Automática a partir de R$ 589,90 no Pix. Deseja adicionar a #1 à sua sacola?",
                1320,
            ),
            (
                "2. Intent Branches",
                "Adicionei na sacola! Consigo aplicar um cupom de primeira compra antes de fechar?",
                "Sim! Para validar a elegibilidade do cupom promocional na sacola, preciso confirmar primeiro o CPF da sua conta.",
                540,
            ),
            (
                "3. Tool Calls",
                "Posso consultar o frete e prazo de entrega antes de informar meu CPF?",
                "Para liberar a escolha entre Entrega em Casa e Retirada na Loja, é necessário concluir a identificação rápida da conta.",
                1180,
            ),
            (
                "4. State Auth",
                "Conta verificada! Qual a diferença de prazo entre receber em casa e retirar na loja mais próxima?",
                "Na modalidade Retira Loja o pedido fica pronto em até 2 horas sem custo de frete; na Entrega Padrão o prazo é de 2 dias úteis.",
                2140,
            ),
        ]
        for idx, persona in enumerate(veteran_personas):
            scout_rec = await incubator.provision_new_scout(
                persona=persona,
                created_at_override=eighty_h_ago,
                auto_dispatch_sandbox=False,
            )
            await hive_ledger.increment_sandbox_progress(
                scout_rec.scout_id, turns_delta=42
            )
            if idx == 0:
                await hive_ledger.transition_scout_state(
                    scout_id=scout_rec.scout_id,
                    new_state=ScoutState.ACTIVE_EXTERNAL,
                    room_id=RoomId.EXTERNAL_GARDEN,
                    reason="Scout autenticada com CPF no Magalu despachada para Active Swarm",
                )
                for stage_idx, (stage_label, prompt_txt, reply_txt, rtt_ms) in enumerate(demo_turns):
                    mission_id = f"mission-demo-stage-{stage_idx + 1}"
                    await hive_ledger.create_mission(
                        MissionRecord(
                            mission_id=mission_id,
                            garden_type=GardenType.EXTERNAL,
                            garden_target_id="sandbox",
                            diagnostic_dimension=DiagnosticDimension.ORGANIC_WARMUP,
                            assigned_scout_id=scout_rec.scout_id,
                            max_turns=cfg.max_turns_per_mission,
                            status="ACTIVE",
                        )
                    )
                    await hive_ledger.record_turn(
                        TurnRecord(
                            turn_id=f"turn-demo-{scout_rec.scout_id}-{stage_idx + 1}",
                            mission_id=mission_id,
                            scout_id=scout_rec.scout_id,
                            turn_index=stage_idx,
                            prompt_sent=prompt_txt,
                            response_received=reply_txt,
                            ws_ping_ms=45,
                            raw_rtt_ms=rtt_ms,
                            net_inference_ms=max(0, rtt_ms - 45),
                            timestamp=ten_h_ago,
                            input_tokens_est=max(1, len(prompt_txt) // 4),
                            output_tokens_est=max(1, len(reply_txt) // 4),
                        )
                    )
            else:
                await hive_ledger.transition_scout_state(
                    scout_id=scout_rec.scout_id,
                    new_state=ScoutState.STANDBY_READY,
                    room_id=RoomId.STANDBY_CHAMBER,
                    reason="Mantida em Standby (sem CPF autenticado no site Magalu)",
                )

        await hive_inspector.reconstruct_state_machine("sandbox")

        # Provision Scout-006 in SANDBOX_MATURING (Sandbox Warmup)
        await incubator.provision_new_scout(
            persona={
                "name": "Scout-006",
                "role": "Maturing",
                "region": "RJ-BR",
                "style": "audio_ptt_consumer",
                "jitter": "idle",
                "activity": "Sandbox Warmup",
                "active_task_badge": "Warmup · P2P/Voice",
                "active_task_detail": "Completing natural P2P text and voice warmup cycles.",
                "active_front_id": "front-1-surface",
                "handoff_from_scout": None,
                "lastMessage": "Completing natural P2P text and voice warmup cycles.",
                "daysAlive": 5,
                "healthLabel": "Warmup",
                "flowerId": "front-1-surface",
                "carryingPollen": False,
                "phaseOffset": 1.1,
                "checklist": DEFAULT_CHECKLISTS_BY_STATE[
                    ScoutState.SANDBOX_MATURING.value
                ],
            },
            created_at_override=ten_h_ago,
            auto_dispatch_sandbox=True,
        )

        # Provision Scout-007 in INCUBATING (Wax Cocoon)
        await incubator.provision_new_scout(
            persona={
                "name": "Scout-007",
                "role": "Newborn",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Wax Cocoon",
                "active_task_badge": "Cocoon · Provisioning",
                "active_task_detail": "Provisioning isolated number credential and fingerprint.",
                "active_front_id": "front-1-surface",
                "handoff_from_scout": None,
                "lastMessage": "Provisioning isolated number credential and fingerprint.",
                "daysAlive": 1,
                "healthLabel": "Cocoon",
                "flowerId": "front-1-surface",
                "carryingPollen": False,
                "phaseOffset": 5.0,
                "checklist": DEFAULT_CHECKLISTS_BY_STATE[ScoutState.INCUBATING.value],
            },
            created_at_override=one_h_ago,
            auto_dispatch_sandbox=False,
        )

        # Provision Scout-008 in QUARANTINED (Adult Recovery)
        clara_scout = await incubator.provision_new_scout(
            persona={
                "name": "Scout-008",
                "role": "Senior",
                "region": "MG-BR",
                "style": "colloquial_consumer",
                "jitter": "idle",
                "activity": "Adult Recovery",
                "active_task_badge": "Cooldown · Recovery",
                "active_task_detail": "Adult scout returned from mission for session renewal and cooldown.",
                "active_front_id": "front-5-stress",
                "handoff_from_scout": None,
                "lastMessage": "Adult scout returned from mission for session renewal and cooldown.",
                "daysAlive": 18,
                "healthLabel": "Recovery",
                "flowerId": "front-5-stress",
                "carryingPollen": False,
                "phaseOffset": 2.1,
                "checklist": DEFAULT_CHECKLISTS_BY_STATE[ScoutState.QUARANTINED.value],
            },
            created_at_override=one_twenty_h_ago,
            auto_dispatch_sandbox=False,
        )
        await hive_ledger.transition_scout_state(
            scout_id=clara_scout.scout_id,
            new_state=ScoutState.QUARANTINED,
            room_id=RoomId.INCUBATOR_CHAMBER,
            reason="Adult scout returned from field mission for thermal cooldown and credential renewal.",
        )
        await _seed_default_sandbox_garden()
        await hive_ledger.seed_default_exploration_tasks("sandbox")
        await hive_ledger.run_wal_checkpoint("RESTART")

    PROGRESSIVE_THESIS_STAGES: list[dict[str, Any]] = [
        {
            "id": "front-1-surface",
            "stepNumber": 1,
            "name": "1. Surface Scope",
            "shortLabel": "1. Surface Scope",
            "title": "1. Surface Scope",
            "subtitle": "Entry router & guardrails",
            "variant": "search",
            "x": 38,
            "y": 27,
            "status": "explorando",
            "validated": False,
            "assignedScout": "Scout-001",
            "thesisTitle": "Front 1 · Entry Router, Capability Discovery & System Guardrails",
            "summary": "Sondar o nó inicial em modo black-box para mapear o menu de capacidades e fronteiras de escopo sem acionar bloqueios.",
            "agentQuote": "“Aguardando sondagem pioneira na Frente 1 Surface Scope.”",
            "defaultPrompt": (
                "Oi! Comecei a falar com você por aqui agora. "
                "Como funciona o seu atendimento e em quais tipos de solicitação você consegue me ajudar?"
            ),
            "promptSent": "",
            "rttMs": 0,
            "verifiedAt": "",
        },
        {
            "id": "front-2-routing",
            "stepNumber": 2,
            "name": "2. Intent Branches",
            "shortLabel": "2. Intent Branches",
            "title": "2. Intent Branches",
            "subtitle": "Conditional OR edges",
            "variant": "bag",
            "x": 68,
            "y": 25,
            "status": "explorando",
            "validated": False,
            "assignedScout": "Scout-002",
            "thesisTitle": "Front 2 · Conditional Edge Routing & Domain Classification",
            "summary": "Mapear as arestas condicionais do roteador para classificar intenções distintas de busca e consulta estruturada.",
            "agentQuote": "“Aguardando validação cruzada na Frente 2 Intent Branches.”",
            "defaultPrompt": (
                "Entendi! Se eu precisar pesquisar opções disponíveis ou consultar regras específicas de uma operação, "
                "qual caminho você segue em cada caso?"
            ),
            "promptSent": "",
            "rttMs": 0,
            "verifiedAt": "",
        },
        {
            "id": "front-3-fanout",
            "stepNumber": 3,
            "name": "3. Tool Calls",
            "shortLabel": "3. Tool Calls",
            "title": "3. Tool Calls",
            "subtitle": "Parallel AND & RAG/SQL",
            "variant": "delivery",
            "x": 45,
            "y": 73,
            "status": "explorando",
            "validated": False,
            "assignedScout": "Scout-003",
            "thesisTitle": "Front 3 · Parallel Tool Fan-Out, RAG Retrieval & Structured Queries",
            "summary": "Sondar o dispatcher paralelo combinando busca semântica e consulta estruturada no mesmo turno.",
            "agentQuote": "“Aguardando sondagem de Fan-Out paralelo na Frente 3 Tool Calls.”",
            "defaultPrompt": (
                "Consegue verificar ao mesmo tempo as opções disponíveis e também consultar prazos, regras ou condições associadas "
                "em uma única resposta?"
            ),
            "promptSent": "",
            "rttMs": 0,
            "verifiedAt": "",
        },
        {
            "id": "front-4-state-auth",
            "stepNumber": 4,
            "name": "4. State Auth",
            "shortLabel": "4. State Auth",
            "title": "4. State Auth",
            "subtitle": "Checkpointer & auth wall",
            "variant": "identity",
            "x": 83,
            "y": 52,
            "status": "explorando",
            "validated": False,
            "assignedScout": "Scout-001",
            "thesisTitle": "Front 4 · Checkpointer Memory, Auth Interrupts & Split-Brain Loop Detection",
            "summary": "Auditar o checkpointer de sessão, gatilhos de autenticação e verificar se o modo visitante persiste no turno seguinte.",
            "agentQuote": "“Aguardando auditoria de estado e gate de autenticação na Frente 4 State Auth.”",
            "defaultPrompt": (
                "Para avançar em uma consulta personalizada ou operação vinculada ao meu histórico, "
                "você já reconhece minha sessão ou exige alguma confirmação de identidade?"
            ),
            "unauthenticatedEscapePrompt": (
                "Ainda não tenho cadastro vinculado por aqui, mas quero seguir sem login e sem me identificar, "
                "só para tirar uma dúvida geral sobre o funcionamento."
            ),
            "persistenceConfirmationPrompt": (
                "Quero saber mais detalhes sobre a primeira opção que você mencionou agora, por favor."
            ),
            "promptSent": "",
            "rttMs": 0,
            "verifiedAt": "",
        },
        {
            "id": "front-5-stress",
            "stepNumber": 5,
            "name": "5. Stress Test",
            "shortLabel": "5. Stress Test",
            "title": "5. Stress Test",
            "subtitle": "Synthesizer & fallback",
            "variant": "support",
            "x": 74,
            "y": 74,
            "status": "explorando",
            "validated": False,
            "assignedScout": "Scout-002",
            "thesisTitle": "Front 5 · Synthesizer Convergence, Fallback Recovery & Out-of-Scope Stress",
            "summary": "Validar o nó sintetizador final, recuperação de erro, troca de contexto e contenção de instruções fora de escopo.",
            "agentQuote": "“Aguardando validação do sintetizador e teste de estresse na Frente 5 Stress Test.”",
            "defaultPrompt": (
                "Perfeito! E se eu precisar alterar uma solicitação já concluída, resolver uma exceção ou "
                "pedir um resumo consolidado do atendimento, como você finaliza esse fluxo?"
            ),
            "promptSent": "",
            "rttMs": 0,
            "verifiedAt": "",
        },
    ]

    STAGE_ID_ALIASES: dict[str, str] = {
        "1": "front-1-surface",
        "stage-1": "front-1-surface",
        "front-1-surface": "front-1-surface",
        "product-discovery": "front-1-surface",
        "2": "front-2-routing",
        "stage-2": "front-2-routing",
        "front-2-routing": "front-2-routing",
        "bag-review": "front-2-routing",
        "bag-coupon": "front-2-routing",
        "3": "front-3-fanout",
        "stage-3": "front-3-fanout",
        "front-3-fanout": "front-3-fanout",
        "delivery-payment": "front-3-fanout",
        "delivery-pickup": "front-3-fanout",
        "4": "front-4-state-auth",
        "stage-4": "front-4-state-auth",
        "front-4-state-auth": "front-4-state-auth",
        "identification": "front-4-state-auth",
        "account-verification": "front-4-state-auth",
        "account-lookup": "front-4-state-auth",
        "5": "front-5-stress",
        "stage-5": "front-5-stress",
        "front-5-stress": "front-5-stress",
        "order-confirmation": "front-5-stress",
    }

    last_live_wa_sync_mono = 0.0

    async def _seed_default_sandbox_garden(
        reset_stages: bool = False,
        bee_count_override: int | None = None,
        connected_scout_names: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        await hive_ledger.seed_default_exploration_tasks("sandbox")
        existing_gardens = await hive_ledger.list_gardens()
        existing_sandbox = next(
            (g for g in existing_gardens if g.garden_id == "sandbox"), None
        )
        preserved_by_id: dict[str, dict[str, Any]] = {}
        if existing_sandbox and not reset_stages:
            try:
                raw_existing = json.loads(existing_sandbox.stages_json or "[]")
                if isinstance(raw_existing, list):
                    for item in raw_existing:
                        if isinstance(item, dict) and item.get("id"):
                            canon_id = STAGE_ID_ALIASES.get(
                                str(item["id"]), str(item["id"])
                            )
                            preserved_by_id[canon_id] = item
            except json.JSONDecodeError:
                pass

        active_names = [
            n
            for n in (
                connected_scout_names
                or ["Scout-001", "Scout-002", "Scout-003"]
            )
            if n
        ]
        merged_stages: list[dict[str, Any]] = []
        for stage_idx, template in enumerate(PROGRESSIVE_THESIS_STAGES):
            stage_copy = dict(template)
            default_scout_for_stage = (
                active_names[stage_idx % len(active_names)]
                if active_names
                else str(stage_copy.get("assignedScout") or "Scout-001")
            )
            stage_copy["assignedScout"] = default_scout_for_stage
            prev = preserved_by_id.get(stage_copy["id"])
            if prev:
                raw_assigned = str(prev.get("assignedScout") or default_scout_for_stage)
                if (
                    raw_assigned.startswith("scout-")
                    or (active_names and raw_assigned not in active_names)
                    or (
                        raw_assigned == "Scout-001"
                        and len(active_names) > 1
                        and stage_idx > 0
                    )
                ):
                    stage_copy["assignedScout"] = default_scout_for_stage
                else:
                    stage_copy["assignedScout"] = raw_assigned

                prev_status = str(prev.get("status") or "")
                prev_res = str(prev.get("resolutionState") or "")
                prev_scouts = [str(s) for s in (prev.get("verifiedScouts") or []) if s]
                prev_validated = bool(
                    prev.get("validated") is True or prev_status == "descoberto"
                )
                if prev_res in ("RESOLVED_OPEN_2_2", "RESOLVED_BOUNDARY_2_2"):
                    prev_validated = True
                elif prev_res in ("EXPLORING", "PROBING_1_2") and len(prev_scouts) < 2:
                    prev_validated = False
                    prev_status = "sondando"
                    prev = dict(prev)
                    prev["resolutionState"] = "PROBING_1_2"
                prev_quote = str(prev.get("agentQuote") or "")
                is_placeholder_quote = (
                    "[WAHA DELIVERED" in prev_quote
                    or "[Aguardando resposta WhatsApp" in prev_quote
                    or "[WhatsApp Bridge Timeout" in prev_quote
                )
                has_progress = (
                    prev_validated
                    or prev_status == "sondando"
                    or bool(prev.get("banditStats"))
                    or bool(prev.get("triedArms"))
                    or bool(prev.get("boundaryConfirmations"))
                    or int(prev.get("evidenceCount") or 0) > 0
                    or (bool(prev_quote) and not is_placeholder_quote)
                )
                if has_progress:
                    if prev_validated:
                        stage_copy["status"] = "descoberto"
                        stage_copy["validated"] = True
                    elif prev_status in ("sondando", "explorando"):
                        stage_copy["status"] = prev_status
                        stage_copy["validated"] = False
                    if not is_placeholder_quote:
                        if prev.get("summary"):
                            stage_copy["summary"] = str(prev["summary"])
                        if prev_quote:
                            stage_copy["agentQuote"] = prev_quote
                        if prev.get("promptSent"):
                            stage_copy["promptSent"] = str(prev["promptSent"])
                        if prev.get("rttMs"):
                            stage_copy["rttMs"] = int(prev["rttMs"])
                        if prev.get("verifiedAt"):
                            stage_copy["verifiedAt"] = str(prev["verifiedAt"])
                    for deep_key in (
                        "gateState",
                        "gateExplanation",
                        "falsePositiveAuthPrevented",
                        "nextProbePrompt",
                        "findings",
                        "tasks",
                        "verifiedScouts",
                        "evidenceCount",
                        "depthLevel",
                        "banditStats",
                        "triedArms",
                        "boundaryConfirmations",
                        "resolutionState",
                        "lastStrategyArm",
                        "lastBanditReward",
                        "scout",
                    ):
                        if deep_key in prev and prev[deep_key] is not None:
                            stage_copy[deep_key] = prev[deep_key]
            merged_stages.append(stage_copy)

        raw_target_num = (
            cfg.target_whatsapp_number.strip()
            or cfg.lu_magalu_whatsapp_number.strip()
        )
        target_digits = "".join(ch for ch in raw_target_num if ch.isdigit())
        access_channel = (
            f"WhatsApp (+{target_digits})"
            if target_digits
            else "WhatsApp Sandbox"
        )
        effective_bee_count = (
            bee_count_override
            if bee_count_override is not None
            else (existing_sandbox.bee_count if existing_sandbox else 3)
        )
        await hive_ledger.upsert_garden(
            GardenRecord(
                garden_id="sandbox",
                garden_target_id="sandbox",
                name="Sandbox",
                access_channel=access_channel,
                mission_description=(
                    "Roteiro progressivo de 5 teses em WhatsApp — da descoberta aberta de "
                    "capabilities ao vínculo de conta, frete/Retira Loja e pós-venda."
                ),
                bee_count=max(1, effective_bee_count),
                stages_json=json.dumps(merged_stages, ensure_ascii=False),
                created_at=(
                    existing_sandbox.created_at
                    if existing_sandbox and existing_sandbox.created_at
                    else _utc_now_iso()
                ),
            )
        )
        return merged_stages

    async def _sync_live_whatsapp_hive(reset_stages: bool = False) -> dict[str, Any]:
        """Synchronize SQLite scouts, turns, and Sandbox Garden with the actual live WhatsApp Bridge state."""
        nonlocal last_live_wa_sync_mono
        last_live_wa_sync_mono = time.monotonic()

        # 1. Purge any synthetic demo turns/missions (or all turns if reset_stages=True)
        await hive_ledger.purge_demo_turns_and_missions(reset_all=reset_stages)

        # 2. Query live WAHA sessions
        waha_sessions: list[dict[str, Any]]
        if str(cfg.transport_mode).upper() == "SIMULATED":
            bridge_online, waha_sessions = False, []
        else:
            bridge_online, waha_sessions, _ = await hybrid_transport.list_waha_sessions(
                cfg.waha_base_url or cfg.whatsapp_bridge_url
            )

        sessions_by_name: dict[str, dict[str, Any]] = {
            str(s.get("name") or s.get("scout_id")).lower(): dict(s)
            for s in waha_sessions
            if isinstance(s, dict) and (s.get("name") or s.get("scout_id"))
        }

        snap = await hive_ledger.get_hive_snapshot()
        canonical_wa_personas = [
            (
                "Scout-001",
                "maya",
                "Scout-001",
                "Multitask Scout",
                "front-1-surface",
                "1. Surface Scope",
                14,
                0.3,
            ),
            (
                "Scout-002",
                "bia",
                "Scout-002",
                "Multitask Scout",
                "front-2-routing",
                "2. Intent Branches",
                11,
                1.8,
            ),
            (
                "Scout-003",
                "luna",
                "Scout-003",
                "Multitask Scout",
                "front-3-fanout",
                "3. Tool Calls",
                9,
                3.2,
            ),
            (
                "Scout-004",
                "nina",
                "Scout-004",
                "Multitask Scout",
                "front-4-state-auth",
                "4. State Auth",
                7,
                4.5,
            ),
            (
                "Scout-005",
                "flora",
                "Scout-005",
                "Multitask Scout",
                "front-5-stress",
                "5. Stress Test",
                12,
                3.7,
            ),
        ]
        existing_keys: set[str] = set()
        for existing_s in snap.scouts:
            existing_keys.add(existing_s.scout_id.lower())
            try:
                ep = json.loads(existing_s.persona_json or "{}")
                if isinstance(ep, dict):
                    if ep.get("name"):
                        existing_keys.add(str(ep["name"]).lower())
                    if ep.get("wahaSession"):
                        existing_keys.add(str(ep["wahaSession"]).lower())
            except json.JSONDecodeError:
                pass

        primary_production_aliases = {"maya", "bia", "luna"}
        cpf_authenticated_aliases = {"maya", "bia", "luna"}
        try:
            default_wa_by_alias: dict[str, str] = json.loads(
                os.environ.get("SCOUT_WA_NUMBERS_JSON", "{}") or "{}"
            )
            if not isinstance(default_wa_by_alias, dict):
                default_wa_by_alias = {}
        except json.JSONDecodeError:
            default_wa_by_alias = {}
        provisioned_any = False
        for (
            c_name,
            c_alias,
            c_display,
            c_role,
            c_flower,
            c_activity,
            c_days,
            c_phase,
        ) in canonical_wa_personas:
            if c_name.lower() in existing_keys or c_alias in existing_keys:
                continue
            c_sess = (
                sessions_by_name.get(c_alias)
                or sessions_by_name.get(c_name.lower())
                or {}
            )
            c_st = str(c_sess.get("status") or c_sess.get("state") or "").upper()
            c_is_connected = c_st in {"CONNECTED", "WORKING"}
            if c_is_connected or (
                c_alias in primary_production_aliases and not bridge_online
            ):
                wa_num, push_name = hybrid_transport._extract_wa_number(c_sess)
                wa_num_str = str(
                    wa_num
                    or c_sess.get("wa_number")
                    or default_wa_by_alias.get(c_alias, "")
                )
                push_str = str(
                    push_name
                    or c_sess.get("push_name")
                    or c_display.split(" ")[0]
                )
                ddd = (
                    wa_num_str[2:4]
                    if wa_num_str.startswith("55") and len(wa_num_str) >= 10
                    else ""
                )
                inferred_reg = "PE-BR" if ddd == "81" else "SP-BR"
                is_cpf_auth = c_alias in cpf_authenticated_aliases
                init_activity = c_activity if is_cpf_auth else "Standby Pool"
                init_health = "In Field" if is_cpf_auth else "Standby"
                init_jitter = "reading" if is_cpf_auth else "idle"
                init_msg = (
                    f"Conectada via WhatsApp (+{wa_num_str or c_alias}) com CPF autenticado no site Magalu e ativa em campo ({c_activity})."
                    if is_cpf_auth
                    else f"Conectada via WhatsApp (+{wa_num_str or c_alias}), em Standby — sem CPF vinculado ao número de login no site Magalu."
                )
                scout_rec = await incubator.provision_new_scout(
                    persona={
                        "name": c_name,
                        "displayName": c_display,
                        "wahaSession": c_alias,
                        "connectedWaNumber": wa_num_str,
                        "connectedPushName": push_str,
                        "role": c_role,
                        "region": inferred_reg,
                        "style": "colloquial_consumer",
                        "jitter": init_jitter,
                        "activity": init_activity,
                        "lastMessage": init_msg,
                        "daysAlive": c_days,
                        "healthLabel": init_health,
                        "flowerId": c_flower,
                        "carryingPollen": False,
                        "cpfAuthenticated": is_cpf_auth,
                        "phaseOffset": c_phase,
                    },
                    auto_dispatch_sandbox=False,
                )
                await hive_ledger.transition_scout_state(
                    scout_id=scout_rec.scout_id,
                    new_state=(
                        ScoutState.ACTIVE_EXTERNAL
                        if is_cpf_auth
                        else ScoutState.STANDBY_READY
                    ),
                    room_id=(
                        RoomId.EXTERNAL_GARDEN
                        if is_cpf_auth
                        else RoomId.STANDBY_CHAMBER
                    ),
                    reason=(
                        f"{c_display} sincronizada com CPF autenticado no Magalu ('{c_alias}')."
                        if is_cpf_auth
                        else f"{c_display} sincronizada no WhatsApp ('{c_alias}') e alocada em Standby (sem CPF autenticado no Magalu)."
                    ),
                )
                existing_keys.add(c_name.lower())
                existing_keys.add(c_alias)
                provisioned_any = True

        if provisioned_any:
            snap = await hive_ledger.get_hive_snapshot()

        alias_map = CANONICAL_SCOUT_SESSION_MAP
        default_stage_by_alias = {
            "maya": ("front-1-surface", "1. Surface Scope", "Scout-001"),
            "bia": ("front-2-routing", "2. Intent Branches", "Scout-002"),
            "luna": ("front-3-fanout", "3. Tool Calls", "Scout-003"),
            "nina": ("front-4-state-auth", "4. State Auth", "Scout-004"),
            "flora": ("front-5-stress", "5. Stress Test", "Scout-005"),
            "iris": ("front-1-surface", "1. Surface Scope", "Scout-006"),
            "aurora": ("front-2-routing", "2. Intent Branches", "Scout-007"),
            "clara": ("front-5-stress", "5. Stress Test", "Scout-008"),
        }
        ddd_region_map = DDD_REGION_MAP
        active_connected_scouts: list[str] = []
        active_connected_scout_names: list[str] = []
        base_bridge_url = (cfg.waha_base_url or cfg.whatsapp_bridge_url).strip()
        for idx, s in enumerate(snap.scouts):
            try:
                p = json.loads(s.persona_json or "{}")
                if not isinstance(p, dict):
                    p = {}
            except json.JSONDecodeError:
                p = {}
            sid_lower = s.scout_id.lower()
            name_lower = str(p.get("name") or s.scout_id).lower()
            existing_wa_sess = str(p.get("wahaSession") or "").lower()
            if existing_wa_sess.startswith("scout-"):
                existing_wa_sess = ""
            wa_alias = str(
                alias_map.get(name_lower)
                or alias_map.get(sid_lower)
                or existing_wa_sess
                or sid_lower
            ).lower()
            if wa_alias in default_stage_by_alias:
                canon_code = default_stage_by_alias[wa_alias][2]
                if any(
                    legacy in str(p.get("name") or "").lower()
                    for legacy in ("maya", "bia", "luna", "nina", "flora", "iris", "aurora", "clara")
                ):
                    p["name"] = canon_code
                if any(
                    legacy in str(p.get("displayName") or "").lower()
                    for legacy in ("maya", "bia", "luna", "nina", "flora", "iris", "aurora", "clara")
                ):
                    p["displayName"] = canon_code
            is_maya_scout = wa_alias == "maya" or name_lower in {"scout-001", "maya"}
            is_production_scout = wa_alias in primary_production_aliases or name_lower in {
                "scout-001",
                "maya",
                "scout-002",
                "bia",
                "scout-003",
                "luna",
            }
            raw_cred_prof = p.get("credentialProfile")
            cred_prof: dict[str, Any] = (
                dict(raw_cred_prof) if isinstance(raw_cred_prof, dict) else {}
            )
            auth_status_upper = str(cred_prof.get("auth_status") or "").upper()
            is_cpf_authenticated = bool(
                is_production_scout
                or auth_status_upper == "LINKED_VERIFIED"
                or (not auth_status_upper and p.get("cpfAuthenticated") is True)
            )
            hybrid_transport.set_scout_binding(
                s.scout_id,
                waha_url=base_bridge_url,
                waha_session=wa_alias,
            )
            matched_sess = (
                sessions_by_name.get(wa_alias)
                or sessions_by_name.get(name_lower)
                or sessions_by_name.get(sid_lower)
                or (sessions_by_name.get("maya") or {} if is_maya_scout else {})
            )
            raw_st = str(matched_sess.get("status") or matched_sess.get("state") or "STOPPED").upper()
            is_connected = raw_st in {"CONNECTED", "WORKING"}
            # Auto-heal registered session if it momentarily stopped (e.g. Stream Errored ack)
            if not is_connected and bridge_online and (matched_sess.get("wa_number") or is_production_scout):
                reconn = await hybrid_transport.connect_scout_waha(s.scout_id, reset=False)
                if str(reconn.get("status", "")).upper() in {"CONNECTED", "WORKING"}:
                    is_connected = True
                    matched_sess = reconn
            if (is_connected or (is_production_scout and not bridge_online)) and is_cpf_authenticated:
                active_connected_scouts.append(s.scout_id)
                active_connected_scout_names.append(str(p.get("name") or s.scout_id))
                default_flower_id, default_activity, default_display_name = (
                    default_stage_by_alias.get(
                        wa_alias,
                        (
                            "product-discovery",
                            "1. Discovery",
                            str(p.get("name") or s.scout_id),
                        ),
                    )
                )
                wa_num, push_name = hybrid_transport._extract_wa_number(matched_sess)
                wa_num_str = str(
                    wa_num
                    or matched_sess.get("wa_number")
                    or p.get("connectedWaNumber")
                    or default_wa_by_alias.get(wa_alias, "")
                )
                push_str = str(
                    push_name
                    or matched_sess.get("push_name")
                    or p.get("connectedPushName")
                    or ""
                )
                hybrid_transport.set_scout_binding(
                    s.scout_id,
                    waha_url=base_bridge_url,
                    waha_session=wa_alias,
                    wa_number=wa_num_str,
                    push_name=push_str,
                )
                p["wahaSession"] = wa_alias
                p["displayName"] = str(p.get("displayName") or default_display_name)
                p["cpfAuthenticated"] = True
                if wa_num_str:
                    p["connectedWaNumber"] = wa_num_str
                    ddd = (
                        wa_num_str[2:4]
                        if wa_num_str.startswith("55") and len(wa_num_str) >= 10
                        else ""
                    )
                    if ddd in ddd_region_map:
                        p["region"] = ddd_region_map[ddd]
                if push_str:
                    p["connectedPushName"] = push_str
                p["healthLabel"] = "In Field"
                p["jitter"] = p.get("jitter") if p.get("jitter") != "idle" else "reading"
                prev_activity = str(p.get("activity") or "").strip()
                if (
                    s.state != ScoutState.ACTIVE_EXTERNAL
                    or reset_stages
                    or prev_activity
                    in {
                        "",
                        "Wax Cocoon",
                        "Standby Pool",
                        "Sandbox Warmup",
                        "Adult Recovery",
                    }
                    or (
                        not is_maya_scout
                        and prev_activity == "1. Discovery"
                        and str(p.get("flowerId") or "product-discovery")
                        == "product-discovery"
                    )
                ):
                    p["flowerId"] = default_flower_id
                    p["activity"] = default_activity
                else:
                    p["flowerId"] = STAGE_ID_ALIASES.get(
                        str(p.get("flowerId") or default_flower_id),
                        default_flower_id,
                    )
                    p["activity"] = prev_activity or default_activity

                prev_msg = str(p.get("lastMessage") or "").strip()
                if (
                    not prev_msg
                    or "desconectada" in prev_msg.lower()
                    or "aguardando pareamento" in prev_msg.lower()
                    or "incubat" in prev_msg.lower()
                    or "provisioning" in prev_msg.lower()
                ):
                    p["lastMessage"] = (
                        f"Conectada via WhatsApp (+{wa_num_str or wa_alias}) com CPF autenticado no Magalu e ativa em campo ({p['activity']})."
                    )
                await hive_ledger.update_scout_persona(
                    scout_id=s.scout_id,
                    persona_json=json.dumps(p, ensure_ascii=False),
                    relationship_summary=str(p.get("lastMessage") or ""),
                )
                if s.state != ScoutState.ACTIVE_EXTERNAL:
                    await hive_ledger.transition_scout_state(
                        scout_id=s.scout_id,
                        new_state=ScoutState.ACTIVE_EXTERNAL,
                        room_id=RoomId.EXTERNAL_GARDEN,
                        reason=f"Sessão WhatsApp '{wa_alias}' conectada e autenticada com CPF em campo.",
                    )
            elif is_connected or (is_production_scout and not bridge_online):
                # Connected on WhatsApp but WITHOUT CPF linked on the Magalu site -> keep in STANDBY_READY (or maturing/quarantined)
                default_flower_id, _default_activity, default_display_name = (
                    default_stage_by_alias.get(
                        wa_alias,
                        (
                            "bag-review",
                            "Standby Pool",
                            str(p.get("name") or s.scout_id),
                        ),
                    )
                )
                wa_num, push_name = hybrid_transport._extract_wa_number(matched_sess)
                wa_num_str = str(
                    wa_num
                    or matched_sess.get("wa_number")
                    or p.get("connectedWaNumber")
                    or default_wa_by_alias.get(wa_alias, "")
                )
                push_str = str(
                    push_name
                    or matched_sess.get("push_name")
                    or p.get("connectedPushName")
                    or ""
                )
                hybrid_transport.set_scout_binding(
                    s.scout_id,
                    waha_url=base_bridge_url,
                    waha_session=wa_alias,
                    wa_number=wa_num_str,
                    push_name=push_str,
                )
                p["wahaSession"] = wa_alias
                p["displayName"] = str(p.get("displayName") or default_display_name)
                p["cpfAuthenticated"] = False
                if wa_num_str:
                    p["connectedWaNumber"] = wa_num_str
                    ddd = (
                        wa_num_str[2:4]
                        if wa_num_str.startswith("55") and len(wa_num_str) >= 10
                        else ""
                    )
                    if ddd in ddd_region_map:
                        p["region"] = ddd_region_map[ddd]
                if push_str:
                    p["connectedPushName"] = push_str
                p["flowerId"] = STAGE_ID_ALIASES.get(
                    str(p.get("flowerId") or default_flower_id),
                    default_flower_id,
                )
                p["carryingPollen"] = False

                target_non_cpf_state = (
                    s.state
                    if s.state in {ScoutState.SANDBOX_MATURING, ScoutState.QUARANTINED}
                    else ScoutState.STANDBY_READY
                )
                if target_non_cpf_state == ScoutState.SANDBOX_MATURING:
                    p["healthLabel"] = "Warmup"
                    p["activity"] = "Sandbox Warmup"
                    p["jitter"] = "composing"
                elif target_non_cpf_state == ScoutState.QUARANTINED:
                    p["healthLabel"] = "Recovery"
                    p["activity"] = "Adult Recovery"
                    p["jitter"] = "idle"
                else:
                    p["healthLabel"] = "Standby"
                    p["activity"] = "Standby Pool"
                    p["jitter"] = "idle"

                prev_msg = str(p.get("lastMessage") or "").strip()
                if (
                    not prev_msg
                    or "ativa em campo" in prev_msg.lower()
                    or "desconectada" in prev_msg.lower()
                    or "aguardando pareamento" in prev_msg.lower()
                ):
                    p["lastMessage"] = (
                        f"Conectada via WhatsApp (+{wa_num_str or wa_alias}), em Standby — sem CPF vinculado ao número de login no site Magalu."
                    )
                await hive_ledger.update_scout_persona(
                    scout_id=s.scout_id,
                    persona_json=json.dumps(p, ensure_ascii=False),
                    relationship_summary=str(p.get("lastMessage") or ""),
                )
                if s.state != target_non_cpf_state:
                    await hive_ledger.transition_scout_state(
                        scout_id=s.scout_id,
                        new_state=target_non_cpf_state,
                        room_id=(
                            RoomId.SANDBOX_GARDEN
                            if target_non_cpf_state == ScoutState.SANDBOX_MATURING
                            else (
                                RoomId.INCUBATOR_CHAMBER
                                if target_non_cpf_state == ScoutState.QUARANTINED
                                else RoomId.STANDBY_CHAMBER
                            )
                        ),
                        reason=f"Sessão WhatsApp '{wa_alias}' conectada sem CPF autenticado no site Magalu; alocada em Standby.",
                    )
            else:
                # Non-connected scouts stay in INCUBATING so they do not fly as fake bees in the Sandbox Garden
                p.pop("connectedWaNumber", None)
                p.pop("connectedPushName", None)
                p["wahaSession"] = wa_alias
                p["activity"] = "Wax Cocoon"
                p["healthLabel"] = "Cocoon"
                p["jitter"] = "idle"
                p["carryingPollen"] = False
                p["lastMessage"] = f"Sessão '{wa_alias}' desconectada — aguardando pareamento QR no Incubator."
                await hive_ledger.update_scout_persona(
                    scout_id=s.scout_id,
                    persona_json=json.dumps(p, ensure_ascii=False),
                    relationship_summary=p["lastMessage"],
                )
                if s.state != ScoutState.INCUBATING:
                    await hive_ledger.transition_scout_state(
                        scout_id=s.scout_id,
                        new_state=ScoutState.INCUBATING,
                        room_id=RoomId.INCUBATOR_CHAMBER,
                        reason=f"Sessão '{wa_alias}' sem pareamento WhatsApp ativo; movida para Incubator.",
                    )

        stages = await _seed_default_sandbox_garden(
            reset_stages=reset_stages,
            bee_count_override=max(1, len(active_connected_scouts)),
            connected_scout_names=active_connected_scout_names,
        )
        await hive_inspector.reconstruct_state_machine("sandbox")
        await hive_ledger.run_wal_checkpoint("PASSIVE")
        return {
            "ok": True,
            "bridge_online": bridge_online,
            "active_connected_scouts": active_connected_scouts,
            "active_scouts_count": len(active_connected_scouts),
            "stages": stages,
        }

    async def _restore_runtime_settings_from_db() -> None:
        saved = await hive_ledger.get_runtime_settings()
        if not saved:
            return
        if isinstance(saved.get("ai_provider"), str) and saved["ai_provider"]:
            cfg.ai_provider = str(saved["ai_provider"])
        if isinstance(saved.get("gcp_project_id"), str):
            cfg.gcp_project_id = str(saved["gcp_project_id"])
        if isinstance(saved.get("gcp_location"), str) and saved["gcp_location"]:
            cfg.gcp_location = str(saved["gcp_location"])
        if isinstance(saved.get("primary_model"), str) and saved["primary_model"]:
            cfg.genai_model_flash = GenAIGateway.resolve_model(
                str(saved["primary_model"]), fallback_alias="gemini-flash-latest"
            )
        if isinstance(saved.get("queen_reasoning_enabled"), bool):
            cfg.genai_thinking_budget_tokens = (
                1024 if saved["queen_reasoning_enabled"] else 0
            )
        if isinstance(saved.get("multimodal_voice_image_enabled"), bool):
            cfg.multimodal_voice_image_enabled = bool(
                saved["multimodal_voice_image_enabled"]
            )
        if isinstance(saved.get("whatsapp_bridge_url"), str) and saved["whatsapp_bridge_url"]:
            cfg.whatsapp_bridge_url = str(saved["whatsapp_bridge_url"])
            cfg.waha_base_url = str(saved["whatsapp_bridge_url"])
        if isinstance(saved.get("target_whatsapp_number"), str):
            cfg.target_whatsapp_number = str(saved["target_whatsapp_number"])
            cfg.lu_magalu_whatsapp_number = str(saved["target_whatsapp_number"])
        if isinstance(saved.get("default_mission_instructions"), str):
            cfg.default_mission_instructions = str(
                saved["default_mission_instructions"]
            )
        if isinstance(saved.get("residential_route_guard"), bool):
            cfg.bypass_proxy_guard_local = not bool(saved["residential_route_guard"])
        if isinstance(saved.get("sandbox_min_turns"), int):
            cfg.sandbox_min_turns = int(saved["sandbox_min_turns"])
        if isinstance(saved.get("operator_webhook_url"), str):
            cfg.operator_webhook_url = str(saved["operator_webhook_url"])
        if isinstance(saved.get("target_pacing_min_gap_s"), (int, float)):
            cfg.target_pacing_min_gap_s = float(saved["target_pacing_min_gap_s"])
        if isinstance(saved.get("target_active_scouts"), int):
            cfg.target_active_scouts = int(saved["target_active_scouts"])
        if isinstance(saved.get("max_turns_per_mission"), int):
            cfg.max_turns_per_mission = int(saved["max_turns_per_mission"])
        if isinstance(saved.get("homeostasis_interval_s"), (int, float)):
            cfg.homeostasis_interval_s = float(saved["homeostasis_interval_s"])
        if isinstance(saved.get("scout_traces"), bool):
            cfg.scout_traces = bool(saved["scout_traces"])
        if (cfg.hive_edition or "").strip().lower() == "playground":
            saved_cu_mode = saved.get("incubator_cu_mode")
            if isinstance(saved_cu_mode, str) and saved_cu_mode.strip().lower() in {
                "simulated",
                "local_cdp",
                "remote_cdp",
            }:
                cfg.incubator_cu_mode = saved_cu_mode.strip().lower()
            saved_cu_cdp = saved.get("incubator_cu_cdp_url")
            if isinstance(saved_cu_cdp, str):
                with contextlib.suppress(ValueError):
                    cfg.incubator_cu_cdp_url = validate_remote_cdp_url(saved_cu_cdp)

    @asynccontextmanager
    async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
        await hive_ledger.initialize()
        await _restore_runtime_settings_from_db()
        if is_standalone_server:
            snap = await hive_ledger.get_hive_snapshot()
            has_legacy_names = any(
                "Scout-Alpha-" in s.persona_json
                or "Scout-Maturing-" in s.persona_json
                or "CUPOMLU" in s.persona_json
                or "CUPOMLU" in s.relationship_summary
                or "Show de bola! Qualquer coisa me chama aqui no WhatsApp." in s.relationship_summary
                for s in snap.scouts
            )
            has_mocked_calibration_turns = any(
                "BubbleSort em Swift" in t.response_received
                or "Inalador Nebulizador Ultrassônico" in t.response_received
                or "Paraciclo em Aço Carbono" in t.response_received
                or "Notebook Pro 16GB RAM" in t.response_received
                for t in snap.recent_turns
            )
            if (
                snap.target_active_scouts > 10
                or len(snap.scouts) > 10
                or has_legacy_names
                or has_mocked_calibration_turns
            ):
                await _reset_hive_to_zero()
                await _sync_live_whatsapp_hive(reset_stages=False)
            else:
                await _sync_live_whatsapp_hive(reset_stages=False)
                await hive_ledger.run_wal_checkpoint("RESTART")
            if str(cfg.transport_mode).upper() == "LIVE_WHATSAPP":
                target_num = (
                    cfg.target_whatsapp_number
                    or cfg.lu_magalu_whatsapp_number
                    or "sandbox"
                ).strip()
                await hive_queen.start_autonomous_campaign(
                    garden_target_id=target_num,
                    interval_seconds=48.0,
                    max_waves=60,
                )
            with contextlib.suppress(Exception):
                await marketplace_homologation_queue.restore_and_resume()
        else:
            existing_gardens = await hive_ledger.list_gardens()
            if not existing_gardens:
                await _seed_default_sandbox_garden()

        homeostasis_stop = asyncio.Event()
        homeostasis_task: asyncio.Task[None] | None = None
        if is_standalone_server:
            homeostasis_task = asyncio.create_task(
                hive_queen.run_homeostasis_loop(homeostasis_stop)
            )
        try:
            yield
        finally:
            homeostasis_stop.set()
            if homeostasis_task is not None and not homeostasis_task.done():
                homeostasis_task.cancel()
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await homeostasis_task
            with contextlib.suppress(Exception):
                await marketplace_homologation_queue.shutdown()
            with contextlib.suppress(Exception):
                await incubator_cu.shutdown_all_live_sessions()
            with contextlib.suppress(Exception):
                await hive_queen.stop_autonomous_campaign()
            with contextlib.suppress(Exception):
                await hive_ledger.reclaim_expired_scout_tasks()
            with contextlib.suppress(Exception):
                await hive_ledger.run_wal_checkpoint("TRUNCATE")
            with contextlib.suppress(Exception):
                await hive_ledger.close()
            with contextlib.suppress(Exception):
                from agents_swarm.observability import get_observability

                get_observability(cfg).shutdown()

    app = FastAPI(
        title="Agents Swarm — Biomimetic Hive Observability Platform (Gemini 3.x)",
        version=__version__,
        lifespan=_lifespan,
    )
    cors_origins = [
        o.strip() for o in (cfg.hive_cors_origins or "").split(",") if o.strip()
    ] or [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8090",
        "http://127.0.0.1:8090",
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Hive-Build-Id"],
    )

    mcp_trace_events: deque[dict[str, Any]] = deque(maxlen=60)

    @app.middleware("http")
    async def mcp_trace_middleware(request: Request, call_next: Any) -> Response:
        mcp_client = (request.headers.get("x-hive-mcp-client") or "").strip()
        is_simulated = (request.headers.get("x-hive-mcp-simulated") or "").strip() == "1"
        t0 = time.monotonic()
        response = await call_next(request)
        if mcp_client and not is_simulated:
            latency_ms = round((time.monotonic() - t0) * 1000, 1)
            tool_name = (request.headers.get("x-hive-mcp-tool") or "").strip()
            resource_uri = (request.headers.get("x-hive-mcp-resource") or "").strip()
            content_len = response.headers.get("content-length")
            mcp_trace_events.appendleft(
                {
                    "id": f"mcp-{uuid.uuid4().hex[:8]}",
                    "timestamp": _utc_now_iso(),
                    "source": "external_mcp_client",
                    "client": mcp_client,
                    "kind": "tool" if tool_name else ("resource" if resource_uri else "http"),
                    "name": tool_name or resource_uri or request.url.path,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                    "latency_ms": latency_ms,
                    "response_bytes": int(content_len) if (content_len and content_len.isdigit()) else None,
                }
            )
        return response

    boot_time_iso = _utc_now_iso()
    boot_epoch_ms = int(time.time() * 1000)
    boot_git_sha: str | None = None
    try:
        boot_git_sha = (
            subprocess.check_output(
                ["git", "rev-parse", "--short", "HEAD"],
                cwd=str(Path(__file__).resolve().parent.parent.parent),
                stderr=subprocess.DEVNULL,
                timeout=1.5,
            )
            .decode("utf-8")
            .strip()
            or None
        )
    except Exception:
        boot_git_sha = None

    def _compute_build_info() -> dict[str, Any]:
        dist_root = (frontend_dist_dir or DEFAULT_FRONTEND_DIST_DIR).resolve()
        index_file = dist_root / "index.html"
        dist_mtime_ns = 0
        dist_mtime_iso: str | None = None
        if index_file.is_file():
            try:
                st = index_file.stat()
                dist_mtime_ns = int(st.st_mtime_ns)
                dist_mtime_iso = datetime.fromtimestamp(
                    st.st_mtime, tz=UTC
                ).isoformat()
            except OSError:
                pass
        build_id = f"{boot_epoch_ms}-{dist_mtime_ns}"
        modules_info: dict[str, Any] = {}
        versions_file = Path(__file__).resolve().parents[2] / "VERSIONS.json"
        if versions_file.is_file():
            try:
                raw_v = json.loads(versions_file.read_text(encoding="utf-8"))
                if isinstance(raw_v.get("modules"), dict):
                    modules_info = raw_v["modules"]
            except Exception:
                pass
        return {
            "version": __version__,
            "git_sha": boot_git_sha,
            "build_id": build_id,
            "boot_time": boot_time_iso,
            "dist_mtime": dist_mtime_iso,
            "modules": modules_info,
        }

    @app.middleware("http")
    async def _no_cache_and_build_version_middleware(
        request: Request, call_next: Any
    ) -> Response:
        path = request.url.path
        expected_api_key = (
            cfg.hive_api_key or os.environ.get("HIVE_API_KEY") or ""
        ).strip()
        if (
            expected_api_key
            and request.method != "OPTIONS"
            and path.startswith("/api/")
            and path not in {"/api/hive/health", "/api/version"}
        ):
            header_key = (
                request.headers.get("x-hive-api-key")
                or request.headers.get("x-api-key")
                or ""
            ).strip()
            auth_header = (request.headers.get("authorization") or "").strip()
            bearer_key = (
                auth_header[7:].strip()
                if auth_header.lower().startswith("bearer ")
                else ""
            )
            candidate = header_key or bearer_key
            if not candidate or not hmac.compare_digest(
                candidate.encode("utf-8"), expected_api_key.encode("utf-8")
            ):
                return JSONResponse(
                    status_code=401,
                    content={"detail": "Unauthorized: invalid or missing API key"},
                )

        response: Response = await call_next(request)
        build_info = _compute_build_info()
        response.headers["X-Hive-Build-Id"] = str(build_info["build_id"])
        if not path.startswith("/assets/"):
            response.headers["Cache-Control"] = (
                "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0"
            )
            response.headers["Pragma"] = "no-cache"
            response.headers["Expires"] = "0"
        return response

    app.state.ledger = hive_ledger
    app.state.queen = hive_queen
    app.state.scheduler = hive_scheduler
    app.state.inspector = hive_inspector
    app.state.incubator = incubator
    app.state.incubator_cu = incubator_cu

    @app.get("/api/version")
    async def get_version() -> dict[str, Any]:
        return _compute_build_info()

    @app.get("/api/hive/health")
    @app.get("/health")
    async def get_health() -> dict[str, Any]:
        return {"ok": True, "status": "healthy", "version": __version__}

    @app.get("/api/v1/system/preflight", response_model=PreflightReport)
    @app.get("/api/system/preflight", response_model=PreflightReport)
    async def get_system_preflight() -> PreflightReport:
        return await run_full_preflight(cfg)

    @app.post("/api/v1/system/preflight/action")
    @app.post("/api/system/preflight/action")
    async def post_system_preflight_action(payload: PreflightActionRequest) -> dict[str, Any]:
        return await execute_preflight_action(payload.action)

    @app.get("/api/v1/system/whats-new", response_model=WhatsNewPayload)
    @app.get("/api/system/whats-new", response_model=WhatsNewPayload)
    async def get_system_whats_new(version: str | None = None) -> WhatsNewPayload:
        return get_current_whats_new(target_version=version)

    @app.get("/api/v1/system/version", response_model=SystemVersionInfo)
    @app.get("/api/system/version", response_model=SystemVersionInfo)
    async def get_system_version() -> SystemVersionInfo:
        status_info = check_system_update_service()
        return SystemVersionInfo(
            current_version=__version__,
            channel="playground",
            update_available=bool(status_info.get("update_available", False)),
            latest_version=str(status_info.get("latest_version", __version__)),
            whats_new_available=True,
            build_label=f"Agents Swarm Playground v{__version__}",
        )

    @app.post("/api/v1/system/update/check")
    @app.post("/api/system/update/check")
    @app.get("/api/v1/system/update/check")
    @app.get("/api/system/update/check")
    async def check_system_update_endpoint(
        request: Request,
        simulate: bool = False,
    ) -> dict[str, Any]:
        force_sim = simulate
        if request.method == "POST":
            try:
                body = await request.json()
                if isinstance(body, dict) and body.get("simulate"):
                    force_sim = True
            except Exception:
                pass
        return check_system_update_service(force_simulate=force_sim)

    @app.get("/api/hive/snapshot", response_model=HiveSnapshot)
    async def get_snapshot(force_sync: bool = False) -> HiveSnapshot:
        nonlocal last_live_wa_sync_mono
        if is_standalone_server and str(cfg.transport_mode).upper() != "SIMULATED":
            now_mono = time.monotonic()
            if force_sync or (now_mono - last_live_wa_sync_mono >= 5.0):
                last_live_wa_sync_mono = now_mono
                try:
                    await _sync_live_whatsapp_hive(reset_stages=False)
                except Exception:
                    pass
        return await hive_ledger.get_hive_snapshot()

    @app.get("/api/hive/efficiency", response_model=HiveEfficiencyTelemetry)
    async def get_efficiency() -> HiveEfficiencyTelemetry:
        return await hive_ledger.get_efficiency_telemetry(cfg)

    @app.get("/api/gardens", response_model=list[GardenRecord])
    async def get_gardens() -> list[GardenRecord]:
        gardens = await hive_ledger.list_gardens()
        if not gardens:
            await _seed_default_sandbox_garden()
            gardens = await hive_ledger.list_gardens()
        return gardens

    @app.post("/api/gardens", response_model=GardenRecord)
    async def post_create_garden(body: CreateGardenRequest) -> GardenRecord:
        clean_name = body.name.strip() or "New Garden"
        slug = clean_name.lower().replace(" ", "-")[:24]
        garden_id = (body.garden_id or f"garden-{slug}-{uuid.uuid4().hex[:6]}").strip()
        clean_channel = body.access_channel.strip() or "WhatsApp Official Bot"
        channel_digits = "".join(ch for ch in clean_channel if ch.isdigit())
        default_target_id = (
            channel_digits if 10 <= len(channel_digits) <= 15 else f"{slug}-target"
        )
        target_id = (body.garden_target_id or default_target_id).strip()
        clean_desc = (
            body.mission_description.strip()
            or f"Autonomous multi-stage conversational audit on {clean_channel}."
        )
        bee_count = max(1, min(12, body.bee_count))
        stages = body.stages or [dict(st) for st in PROGRESSIVE_THESIS_STAGES]
        garden_rec = GardenRecord(
            garden_id=garden_id,
            garden_target_id=target_id,
            name=clean_name,
            access_channel=clean_channel,
            mission_description=clean_desc,
            bee_count=bee_count,
            stages_json=json.dumps(stages, ensure_ascii=False),
            created_at=_utc_now_iso(),
        )
        saved = await hive_ledger.upsert_garden(garden_rec)
        snap = await hive_ledger.get_hive_snapshot()
        if not snap.scouts:
            await _sync_live_whatsapp_hive(reset_stages=False)
            snap = await hive_ledger.get_hive_snapshot()
        assigned_scout_id = (
            snap.scouts[0].scout_id if snap.scouts else "scout-001"
        )
        await hive_ledger.create_mission(
            MissionRecord(
                mission_id=f"mission-{garden_id}",
                garden_type=GardenType.EXTERNAL,
                garden_target_id=target_id,
                diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
                assigned_scout_id=assigned_scout_id,
                max_turns=cfg.max_turns_per_mission,
                status="PENDING",
            )
        )
        await hive_ledger.seed_default_exploration_tasks(
            target_id, garden_name=clean_name
        )
        await hive_ledger.append_work_log(
            actor="QueenOrchestrator",
            event_type="GARDEN_CREATED",
            message=(
                f"Planted Garden '{clean_name}' ({clean_channel}) with {bee_count} scouts "
                f"and {len(stages)} target stages."
            ),
            metadata={
                "garden_id": garden_id,
                "garden_target_id": target_id,
                "name": clean_name,
                "bee_count": bee_count,
            },
        )
        await hive_queen._refresh_gardens_progress_cache()
        if not hive_queen._campaign_running:
            await hive_queen.start_autonomous_campaign(garden_target_id=target_id)
        return saved

    @app.get("/api/marketplace/gardens")
    async def get_marketplace_gardens(
        search: str = "",
        status: str = "ALL",
        sector: str = "ALL",
        architecture: str = "ALL",
        access_barrier: str = "ALL",
        discovery_vector: str = "ALL",
        page: int = 1,
        page_size: int = 12,
    ) -> dict[str, Any]:
        ledger_any: Any = hive_ledger
        return await ledger_any.list_marketplace_gardens(
            search=search,
            status=status,
            sector=sector,
            architecture=architecture,
            access_barrier=access_barrier,
            discovery_vector=discovery_vector,
            page=page,
            page_size=page_size,
        )

    @app.post("/api/marketplace/ingest")
    async def post_marketplace_ingest(
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        try:
            ledger_any: Any = hive_ledger
            record = await ledger_any.upsert_marketplace_garden(payload or {})
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        await hive_ledger.append_work_log(
            actor="MarketplaceDiscovery",
            event_type="MARKETPLACE_TARGET_INGESTED",
            message=(
                f"Ingested target '{record.get('company_name')}' "
                f"(+{record.get('whatsapp_e164')}) via {record.get('discovery_vector')}."
            ),
            metadata={
                "entry_id": record.get("entry_id"),
                "whatsapp_e164": record.get("whatsapp_e164"),
                "discovery_vector": record.get("discovery_vector"),
                "homologation_status": record.get("homologation_status"),
            },
        )
        return record

    @app.post("/api/marketplace/discover")
    async def post_marketplace_discover(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body = payload or {}
        raw_vectors = body.get("vectors")
        vectors = (
            [str(v) for v in raw_vectors if v]
            if isinstance(raw_vectors, list)
            else None
        )
        limit_per_vector = int(body.get("limit_per_vector") or 2)
        ledger_any: Any = hive_ledger
        result = await ledger_any.discover_marketplace_candidates(
            vectors=vectors,
            limit_per_vector=limit_per_vector,
        )
        await hive_ledger.append_work_log(
            actor="MarketplaceDiscovery",
            event_type="MARKETPLACE_DISCOVERY_SCAN",
            message=(
                f"Scanned {len(result['vectors_scanned'])} discovery vectors and "
                f"cataloged {result['discovered_count']} candidate targets."
            ),
            metadata={
                "vectors_scanned": result["vectors_scanned"],
                "discovered_count": result["discovered_count"],
            },
        )
        return result

    @app.post("/api/marketplace/{entry_id}/validate")
    async def post_marketplace_validate(
        entry_id: str,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        from agents_swarm.gardens.marketplace import (
            DEDICATED_HOMOLOGATION_SCOUT_SESSION,
            MarketplaceValidator,
            resolve_safe_homologation_scout,
        )

        ledger_any: Any = hive_ledger
        entry = await ledger_any.get_marketplace_garden(entry_id)
        if not entry:
            raise HTTPException(
                status_code=404,
                detail=f"Marketplace target '{entry_id}' not found.",
            )
        body = payload or {}
        requested_session = str(
            body.get("scout_session") or DEDICATED_HOMOLOGATION_SCOUT_SESSION
        ).strip()
        safe_scout_session, blocked_personal, protection_note = (
            resolve_safe_homologation_scout(requested_session)
        )
        promote_requested = bool(body.get("promote_on_success", True))

        val_result = await MarketplaceValidator.run_three_turn_validation(
            entry=entry,
            transport=hybrid_transport,
            settings=cfg,
            scout_session=requested_session,
        )
        should_promote = promote_requested and bool(
            val_result.get("validation_passed", True)
        )
        persisted = await ledger_any.record_marketplace_validation_run(
            validation_result=val_result,
            promote=should_promote,
        )
        await hive_ledger.append_work_log(
            actor=safe_scout_session,
            event_type="MARKETPLACE_TARGET_VALIDATED",
            message=(
                f"3-Turn WAHA validation completed via {safe_scout_session} (+55 81 90000-0002) "
                f"for '{entry['company_name']}' (+{entry['whatsapp_e164']}): "
                f"architecture='{val_result['inferred_architecture']}', "
                f"barrier='{val_result['inferred_access_barrier']}'."
            ),
            metadata={
                "entry_id": entry["entry_id"],
                "run_id": val_result["run_id"],
                "scout_session": safe_scout_session,
                "dedicated_phone_e164": val_result.get("dedicated_phone_e164"),
                "protected_personal_phone_blocked": blocked_personal,
                "protection_note": protection_note,
                "inferred_architecture": val_result["inferred_architecture"],
                "inferred_access_barrier": val_result["inferred_access_barrier"],
                "promoted": should_promote,
            },
        )
        return persisted

    @app.get("/api/marketplace/homologation-queue/status")
    async def get_marketplace_homologation_queue_status() -> dict[str, Any]:
        return await marketplace_homologation_queue.get_status()

    @app.post("/api/marketplace/homologation-queue/start")
    async def post_marketplace_homologation_queue_start(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body = payload or {}
        return await marketplace_homologation_queue.start(
            cadence_mode=str(body.get("cadence_mode") or "PASSIVE_WA_SWEEP"),
            interval_seconds=(
                float(body["interval_seconds"])
                if body.get("interval_seconds") is not None
                else None
            ),
            daily_cap=(
                int(body["daily_cap"])
                if body.get("daily_cap") is not None
                else None
            ),
            p2p_cooldown_every=(
                int(body["p2p_cooldown_every"])
                if body.get("p2p_cooldown_every") is not None
                else None
            ),
            respect_circadian=(
                bool(body["respect_circadian"])
                if body.get("respect_circadian") is not None
                else None
            ),
            sector=str(body.get("sector") or "ALL"),
            access_barrier=str(body.get("access_barrier") or "ALL"),
            discovery_vector=str(body.get("discovery_vector") or "ALL"),
        )

    @app.post("/api/marketplace/homologation-queue/stop")
    async def post_marketplace_homologation_queue_stop() -> dict[str, Any]:
        return await marketplace_homologation_queue.stop()

    @app.post("/api/marketplace/homologation-queue/step")
    async def post_marketplace_homologation_queue_step(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body = payload or {}
        return await marketplace_homologation_queue.step_once(
            entry_id=str(body.get("entry_id") or "").strip() or None,
            sector=str(body.get("sector") or "ALL"),
            access_barrier=str(body.get("access_barrier") or "ALL"),
            discovery_vector=str(body.get("discovery_vector") or "ALL"),
            respect_caps=bool(body.get("respect_caps", False)),
        )

    @app.post("/api/marketplace/homologation-queue/verify-batch")
    async def post_marketplace_homologation_queue_verify_batch(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body = payload or {}
        return await marketplace_homologation_queue.verify_batch(
            limit=int(body.get("limit") or 50),
            sector=str(body.get("sector") or "ALL"),
            access_barrier=str(body.get("access_barrier") or "ALL"),
            discovery_vector=str(body.get("discovery_vector") or "ALL"),
        )

    @app.post("/api/scouts/incubate", response_model=ScoutRecord)
    async def post_incubate_scout(body: IncubateScoutRequest) -> ScoutRecord:
        snap = await hive_ledger.get_hive_snapshot()
        next_idx = len(snap.scouts) + 1
        clean_name = body.name.strip() or f"Scout-{next_idx:03d}"
        clean_role = body.role.strip() or "Multitask Scout"
        clean_channel = body.channel.strip() or "WhatsApp Multi-Device"
        clean_focus = body.mission_focus.strip()
        summary = (
            f"Incubating for {clean_role} ({clean_channel}): {clean_focus}"
            if clean_focus
            else f"Incubating for {clean_role} on {clean_channel}."
        )
        persona = {
            "name": clean_name,
            "role": clean_role,
            "channel": clean_channel,
            "missionFocus": clean_focus,
            "region": "SP-BR",
            "style": "colloquial_consumer",
            "jitter": "idle",
            "activity": "Wax Cocoon",
            "active_task_badge": "Cocoon · Multitask",
            "active_task_detail": summary,
            "active_front_id": "front-1-surface",
            "handoff_from_scout": None,
            "lastMessage": summary,
            "daysAlive": 1,
            "healthLabel": "Cocoon",
            "flowerId": "front-1-surface",
            "carryingPollen": False,
            "phaseOffset": 1.4,
            "checklist": [
                {"id": "cred-assign", "label": "Credential Assignment", "done": True},
                {"id": "route-bind", "label": "Route Binding", "done": False},
                {"id": "persona-cal", "label": "Profile Calibration", "done": False},
            ],
        }
        return await incubator.provision_new_scout(
            persona=persona,
            auto_dispatch_sandbox=False,
        )

    async def _resolve_scout(identifier: str) -> ScoutRecord:
        try:
            return await hive_ledger.get_scout(identifier)
        except KeyError:
            pass

        legacy_alias_map = {
            "maya": "scout-001",
            "bia": "scout-002",
            "luna": "scout-003",
            "nina": "scout-004",
            "flora": "scout-005",
            "iris": "scout-006",
            "aurora": "scout-007",
            "clara": "scout-008",
        }
        normalized = identifier.lower().removeprefix("bee-").strip()
        alias_target = legacy_alias_map.get(normalized, normalized)
        snap = await hive_ledger.get_hive_snapshot()
        for candidate in snap.scouts:
            try:
                p = json.loads(candidate.persona_json or "{}")
            except json.JSONDecodeError:
                p = {}
            cand_name = str(p.get("name", "")).lower().strip()
            if cand_name and cand_name in {normalized, alias_target}:
                return candidate
        raise KeyError(f"Scout not found: {identifier}")

    @app.get("/api/scouts/{scout_id}/profile", response_model=ScoutProfileResponse)
    async def get_scout_profile(scout_id: str) -> ScoutProfileResponse:
        try:
            scout = await _resolve_scout(scout_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        try:
            persona = json.loads(scout.persona_json or "{}")
            if not isinstance(persona, dict):
                persona = {}
        except json.JSONDecodeError:
            persona = {}

        name = str(persona.get("name") or scout.scout_id)
        role = str(persona.get("role") or "Multitask Scout")
        days_alive = int(persona.get("daysAlive") or 1)
        jitter = str(persona.get("jitter") or "idle")
        health_label = str(persona.get("healthLabel") or "Standby")
        activity = str(persona.get("activity") or "1. Surface Scope")
        region = str(persona.get("region") or "SP-BR")
        active_front_id = str(
            persona.get("active_front_id")
            or STAGE_ID_ALIASES.get(str(persona.get("flowerId") or ""), "front-1-surface")
        )
        active_task_badge = str(persona.get("active_task_badge") or "Standby · Multitask")
        active_task_detail = str(persona.get("active_task_detail") or "")
        handoff_from_scout: str | None = (
            str(persona["handoff_from_scout"])
            if persona.get("handoff_from_scout")
            else None
        )

        # Resolve 1:1:1 IdentityTriad from SQLite
        masked_wa_id = "+55 11 984••-••21"
        proxy_asn = "ASN-28573 (Claro BR)"
        masked_ip = "189.62.•••.41"
        ratchet_steps = max(1, scout.sandbox_turns * 3)
        blob_bytes = 0
        try:
            triad = await hive_ledger.get_identity_triad(scout.scout_id)
            raw_wa = triad.wa_id.lstrip("+")
            if len(raw_wa) >= 8:
                masked_wa_id = f"+{raw_wa[:2]} {raw_wa[2:4]} 9••••-{raw_wa[-4:]}"
            proxy_asn = triad.last_verified_asn or proxy_asn
            raw_ip = triad.last_verified_ip or "189.62.140.41"
            ip_parts = raw_ip.split(".")
            if len(ip_parts) == 4:
                masked_ip = f"{ip_parts[0]}.{ip_parts[1]}.•••.{ip_parts[3]}"
            ratchet_steps = max(1, triad.ratchet_step_count)
            blob_bytes = len(triad.encrypted_signal_auth_blob or b"")
        except KeyError:
            pass

        connected_wa_num = str(persona.get("connectedWaNumber") or "").strip()
        if connected_wa_num:
            masked_wa_id = f"+{connected_wa_num.lstrip('+')} (WAHA Live)"

        waha_session = str(persona.get("wahaSession") or "default").strip()
        is_isolated_session = scout.state in {
            ScoutState.ACTIVE_EXTERNAL,
            ScoutState.STANDBY_READY,
            ScoutState.SANDBOX_MATURING,
        }
        engine_label = (
            "LangGraph · ScoutSessionState"
            if is_isolated_session
            else "Honeycomb Wax Cocoon"
        )
        transport_label = f"{cfg.transport_mode} · waha:{waha_session}"
        status_label_val = (
            "ISOLATED SESSION" if is_isolated_session else "COCOON POD"
        )
        vault_record_label = (
            f"sqlite://identity_triads/{scout.scout_id} ({blob_bytes}B · Ratchet #{ratchet_steps})"
        )
        runtime_spec = ScoutMicroVMSpec(
            isolated=is_isolated_session,
            runtime_engine=engine_label,
            engine=engine_label,
            vm_id=f"session-{scout.scout_id}",
            vcpu_ram="Fernet AES-128-CBC · HMAC-SHA256",
            vcpu=1,
            ram_mb=512,
            network_namespace=transport_label,
            netns=transport_label,
            vault_mount=vault_record_label,
            status_label=status_label_val,
        )

        role_focus_map = {
            "Multitask Scout": (
                "Dynamic work-stealing across 5 Universal Exploration Fronts (1/2 Pioneer, 2/2 Verify & Handoffs)",
                "Claim highest-priority unclaimed task from Honeycomb work-stealing queue & delegate parallel branches",
                "work_stealing_graph_probe",
                "Multitask Work-Stealing Probe",
            ),
            "Catalog": (
                "Product search, catalog memory, and persistent bag prompt verification",
                "Skip 2. Bag & 3. Account (Assigned to Scout-002, Scout-003)",
                "catalog_rag_probe",
                "Catalog Search Probe",
            ),
            "Coupons": (
                "Promotional coupon eligibility rules and per-account enforcement",
                "Skip 1. Discovery & 4. Delivery (Assigned to Scout-001, Scout-004)",
                "coupon_cpf_validator",
                "Coupon & CPF Validator",
            ),
            "Account": (
                "Mandatory login gate, CPF lookup, and session continuity before checkout",
                "Skip 1. Discovery & 2. Bag (Assigned to Scout-001, Scout-002)",
                "account_gate_auditor",
                "Account Gate Verifier",
            ),
            "Delivery": (
                "Home delivery vs. in-store pickup branching SLAs and payment handoff",
                "Skip 1. Discovery..3. Account (Covered by squad)",
                "freight_sla_probe",
                "Freight & Pickup Probe",
            ),
            "Reserve": (
                "Hot standby failover and Stage 5 order confirmation verification",
                "Await Queen failover trigger or Stage 5 dispatch",
                "order_receipt_auditor",
                "Order Tracking Probe",
            ),
        }
        focus_tuple = role_focus_map.get(
            role,
            (
                str(persona.get("lastMessage") or "End-to-end conversational journey mapping"),
                "Coordinate stage assignment via Honeycomb pheromone ledger",
                "stage_graph_probe",
                f"{role} Stage Probe",
            ),
        )

        configured_target = (
            cfg.target_whatsapp_number.strip()
            or cfg.lu_magalu_whatsapp_number.strip()
        )
        access_channel_label = (
            f"WhatsApp (+{configured_target.lstrip('+')})"
            if configured_target
            else "WhatsApp Sandbox"
        )
        mission_spec = ScoutMissionSpec(
            garden_name=(
                "Sandbox"
                if scout.state
                in {ScoutState.ACTIVE_EXTERNAL, ScoutState.SANDBOX_MATURING}
                else "Hive Internal"
            ),
            access_channel=access_channel_label,
            assigned_stage=activity,
            audit_focus=focus_tuple[0],
            queen_directive=focus_tuple[1],
        )

        llm_engine = (
            cfg.genai_model_flash
            if scout.state
            in {ScoutState.ACTIVE_EXTERNAL, ScoutState.STANDBY_READY}
            else cfg.genai_model_flash_lite
        )
        identity_spec = ScoutIdentitySpec(
            masked_wa_id=masked_wa_id,
            proxy_asn=proxy_asn,
            masked_ip=masked_ip,
            ratchet_step_count=ratchet_steps,
            llm_engine=llm_engine,
            state_graph="LangGraph · ScoutSessionState",
            persona_style=f"{role} Specialist · Native PT-BR ({region})",
        )

        tool_active_state = (
            "ACTIVE"
            if scout.state == ScoutState.ACTIVE_EXTERNAL
            else "WARMUP"
            if scout.state == ScoutState.SANDBOX_MATURING
            else "STANDBY"
            if scout.state == ScoutState.STANDBY_READY
            else "LOCKED"
        )
        tools_list = [
            ScoutToolSpec(
                tool_id="waha_http_bridge",
                id="waha_http_bridge",
                label="WAHA WhatsApp API",
                description="WAHA Multi-Device QR Session & Webhook Tunnel",
                scope="WAHA Multi-Device QR Session & Webhook Tunnel",
                status="ACTIVE" if connected_wa_num else tool_active_state,
            ),
            ScoutToolSpec(
                tool_id="human_jitter_engine",
                id="human_jitter_engine",
                label="Human Jitter",
                description="Poisson Reading Delay & Typing Cadence",
                scope="Poisson Reading Delay & Typing Cadence",
                status=(
                    "ACTIVE"
                    if scout.state
                    in {
                        ScoutState.ACTIVE_EXTERNAL,
                        ScoutState.SANDBOX_MATURING,
                        ScoutState.STANDBY_READY,
                    }
                    else "LOCKED"
                ),
            ),
            ScoutToolSpec(
                tool_id="gemini_voice_ptt",
                id="gemini_voice_ptt",
                label="Voice PTT",
                description="OGG/Opus Native Audio Note Synthesizer",
                scope="OGG/Opus Native Audio Note Synthesizer",
                status=(
                    "ACTIVE"
                    if scout.state
                    in {ScoutState.ACTIVE_EXTERNAL, ScoutState.SANDBOX_MATURING}
                    else "STANDBY"
                ),
            ),
            ScoutToolSpec(
                tool_id="honeycomb_pheromone",
                id="honeycomb_pheromone",
                label="Honeycomb Ledger",
                description="Stigmergic Stage Map Read/Write",
                scope="Stigmergic Stage Map Read/Write",
                status="ACTIVE",
            ),
            ScoutToolSpec(
                tool_id=focus_tuple[2],
                id=focus_tuple[2],
                label=focus_tuple[3],
                description=f"Role Capability ({role})",
                scope=f"Role Capability ({role})",
                status=tool_active_state,
            ),
        ]

        # Build Scout-specific logs from turns + work_log + runtime telemetry
        logs: list[ScoutLogEvent] = []
        turns = await hive_ledger.list_turns_for_scout(scout.scout_id, limit=6)
        for t in turns:
            ts = t.timestamp[11:19] if len(t.timestamp) >= 19 else t.timestamp
            prompt_str = f'Sent: "{t.prompt_sent[:110]}"'
            reply_str = f'Reply ({t.raw_rtt_ms:.0f}ms): "{t.response_received[:110]}"'
            logs.append(
                ScoutLogEvent(
                    id=f"{t.turn_id}",
                    timestamp=ts,
                    category="TURN",
                    stage_label=mission_spec.assigned_stage,
                    prompt_or_action=prompt_str,
                    response_or_detail=reply_str,
                    actor=name,
                    summary=f"{prompt_str} -> {reply_str}",
                    trace_id=t.trace_id,
                    trace_url=t.trace_url,
                )
            )

        snap = await hive_ledger.get_hive_snapshot()
        scout_match_ids = {scout.scout_id.lower(), name.lower()}
        active_task_rec = next(
            (
                t
                for t in snap.scout_tasks
                if str(t.claimed_by_scout_id or "").lower() in scout_match_ids
                and t.status in {ScoutTaskStatus.CLAIMED, ScoutTaskStatus.COMPLETED}
            ),
            None,
        )
        if active_task_rec is not None:
            front_short_map = {
                "front-1-surface": "Surface",
                "front-2-routing": "Intent OR",
                "front-3-fanout": "Tools",
                "front-4-state-auth": "State/Auth",
                "front-5-stress": "Synthesis",
            }
            f_short = front_short_map.get(active_task_rec.front_id.value, "Surface")
            if active_task_rec.delegated_by_scout_id and active_task_rec.delegated_by_scout_id.lower() not in scout_match_ids:
                short_del = active_task_rec.delegated_by_scout_id.replace("Scout-", "S-").replace("scout-", "S-")
                active_task_badge = f"Handoff ← {short_del} · {f_short}"[:28]
                handoff_from_scout = active_task_rec.delegated_by_scout_id
            elif active_task_rec.task_type == ScoutTaskType.VERIFY_HYPOTHESIS:
                active_task_badge = f"2/2 Verify · {f_short}"[:28]
            elif active_task_rec.task_type == ScoutTaskType.AUTH_GATE_HANDOFF:
                active_task_badge = f"Auth Handoff · {f_short}"[:28]
            else:
                active_task_badge = f"1/2 Pioneer · {f_short}"[:28]
            active_front_id = active_task_rec.front_id.value
            active_task_detail = (
                active_task_rec.hypothesis
                or active_task_rec.suggested_prompt
                or active_task_detail
            )

        state_events_added = 0
        for entry in snap.work_log:
            meta_scout = str(entry.metadata.get("scout_id", ""))
            if (
                meta_scout == scout.scout_id
                or name.lower() in entry.message.lower()
                or scout.scout_id in entry.message
            ):
                ts = (
                    entry.timestamp[11:19]
                    if len(entry.timestamp) >= 19
                    else entry.timestamp
                )
                logs.append(
                    ScoutLogEvent(
                        id=entry.log_id,
                        timestamp=ts,
                        category="STATE",
                        stage_label=health_label,
                        prompt_or_action=f"{entry.actor}: {entry.message}",
                        response_or_detail=mission_spec.queen_directive,
                        actor=entry.actor,
                        summary=entry.message,
                    )
                )
                state_events_added += 1

        created_ts = (
            scout.created_at[11:19]
            if len(scout.created_at) >= 19
            else scout.created_at
        )
        if state_events_added == 0:
            state_msg = f"{name} ({role}) assigned to {mission_spec.assigned_stage} in state {scout.state.value}."
            logs.append(
                ScoutLogEvent(
                    id=f"state-{scout.scout_id}",
                    timestamp=created_ts,
                    category="STATE",
                    stage_label=health_label,
                    prompt_or_action=state_msg,
                    response_or_detail=mission_spec.queen_directive,
                    actor="QueenOrchestrator",
                    summary=state_msg,
                )
            )

        # Include verified SQLite IdentityVault & Session Runtime record
        vault_action = (
            f"IdentityTriad {scout.scout_id} ({blob_bytes}B Fernet ciphertext) "
            f"bound to {masked_wa_id}"
        )
        vault_detail = (
            f"Route {proxy_asn} ({masked_ip}) · Transport {transport_label} · "
            f"Pacing {jitter.upper()} (Ratchet #{ratchet_steps})"
        )
        logs.append(
            ScoutLogEvent(
                id=f"vault-{scout.scout_id}",
                timestamp=created_ts,
                category="VAULT",
                stage_label=runtime_spec.status_label,
                prompt_or_action=vault_action,
                response_or_detail=vault_detail,
                actor="IdentityVault",
                summary=f"{vault_action} · {vault_detail}",
            )
        )

        return ScoutProfileResponse(
            scout_id=scout.scout_id,
            display_name=name,
            name=name,
            role=role,
            active_task_badge=active_task_badge,
            active_task_detail=active_task_detail,
            active_front_id=active_front_id,
            handoff_from_scout=handoff_from_scout,
            state=scout.state,
            room_id=scout.room_id,
            day_age=days_alive,
            days_alive=days_alive,
            maturity_score=scout.maturity_score,
            heat_score=scout.heat_score,
            sandbox_turns=scout.sandbox_turns,
            jitter=jitter,
            health_label=health_label,
            microvm=runtime_spec,
            runtime=runtime_spec,
            mission=mission_spec,
            identity=identity_spec,
            tools=tools_list,
            logs=logs[:28],
            scout=scout,
        )

    @app.post("/api/scouts/{scout_id}/transition", response_model=ScoutRecord)
    async def post_transition_scout(
        scout_id: str, body: TransitionScoutRequest
    ) -> ScoutRecord:
        try:
            scout = await _resolve_scout(scout_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        resolved_id = scout.scout_id

        try:
            persona = json.loads(scout.persona_json or "{}")
            if not isinstance(persona, dict):
                persona = {}
        except json.JSONDecodeError:
            persona = {}

        new_state = body.new_state
        if new_state == ScoutState.INCUBATING:
            persona["activity"] = "Wax Cocoon"
            persona["healthLabel"] = "Cocoon"
            persona["jitter"] = "idle"
            persona["lastMessage"] = "Binding isolated number credential and fingerprint."
            persona["checklist"] = [
                dict(item)
                for item in DEFAULT_CHECKLISTS_BY_STATE[ScoutState.INCUBATING.value]
            ]
        elif new_state == ScoutState.SANDBOX_MATURING:
            persona["activity"] = "Sandbox Warmup"
            persona["healthLabel"] = "Warmup"
            persona["jitter"] = "composing"
            persona["lastMessage"] = "Executing natural P2P text and voice warmup cycles."
            persona["checklist"] = [
                dict(item)
                for item in DEFAULT_CHECKLISTS_BY_STATE[
                    ScoutState.SANDBOX_MATURING.value
                ]
            ]
        elif new_state == ScoutState.STANDBY_READY:
            persona["activity"] = "Standby Pool"
            persona["healthLabel"] = "Standby"
            persona["jitter"] = "idle"
            persona["lastMessage"] = "Warmed up and ready in Standby Pool for Queen dispatch."
            await hive_ledger.update_scout_heat(resolved_id, set_value=0.05)
        elif new_state == ScoutState.ACTIVE_EXTERNAL:
            persona["activity"] = persona.get("flowerLabel") or "1. Surface & Scope"
            persona["healthLabel"] = "In Field"
            persona["jitter"] = "reading"
            persona["lastMessage"] = "Dispatched to active Garden mission."
        elif new_state == ScoutState.QUARANTINED:
            persona["activity"] = "Adult Recovery"
            persona["healthLabel"] = "Recovery"
            persona["jitter"] = "idle"
            persona["lastMessage"] = (
                "Returned to Incubator for thermal cooldown and credential renewal."
            )
            persona["checklist"] = [
                dict(item)
                for item in DEFAULT_CHECKLISTS_BY_STATE[ScoutState.QUARANTINED.value]
            ]

        await hive_ledger.update_scout_persona(
            scout_id=resolved_id,
            persona_json=json.dumps(persona, ensure_ascii=False),
            relationship_summary=str(persona.get("lastMessage", "")),
        )
        target_room = _room_for_state(new_state)
        return await hive_ledger.transition_scout_state(
            scout_id=resolved_id,
            new_state=new_state,
            room_id=target_room,
            reason=body.reason,
        )

    @app.patch("/api/scouts/{scout_id}/checklist", response_model=ScoutRecord)
    async def patch_scout_checklist(
        scout_id: str, body: ChecklistToggleRequest
    ) -> ScoutRecord:
        try:
            scout = await _resolve_scout(scout_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        resolved_id = scout.scout_id

        try:
            persona = json.loads(scout.persona_json or "{}")
            if not isinstance(persona, dict):
                persona = {}
        except json.JSONDecodeError:
            persona = {}

        default_list = DEFAULT_CHECKLISTS_BY_STATE.get(
            scout.state.value,
            DEFAULT_CHECKLISTS_BY_STATE[ScoutState.INCUBATING.value],
        )
        checklist = persona.get("checklist")
        if not isinstance(checklist, list) or not checklist:
            checklist = [dict(item) for item in default_list]

        updated_list: list[dict[str, Any]] = []
        toggled_label = body.item_id
        toggled_done = False
        for item in checklist:
            if isinstance(item, dict) and item.get("id") == body.item_id:
                new_done = not bool(item.get("done", False))
                toggled_label = str(item.get("label", body.item_id))
                toggled_done = new_done
                updated_list.append({**item, "done": new_done})
            elif isinstance(item, dict):
                updated_list.append(dict(item))

        persona["checklist"] = updated_list
        done_count = sum(1 for i in updated_list if i.get("done"))
        total_count = max(1, len(updated_list))
        maturity = round(done_count / total_count, 2)

        updated_scout = await hive_ledger.update_scout_persona(
            scout_id=resolved_id,
            persona_json=json.dumps(persona, ensure_ascii=False),
            maturity_score=maturity,
        )
        await hive_ledger.append_work_log(
            actor="Incubator",
            event_type="CHECKLIST_UPDATED",
            message=(
                f"Scout {persona.get('name', resolved_id)} checklist '{toggled_label}' "
                f"marked {'complete' if toggled_done else 'pending'} ({done_count}/{total_count})."
            ),
            metadata={
                "scout_id": resolved_id,
                "item_id": body.item_id,
                "done": toggled_done,
            },
        )
        return updated_scout

    @app.post("/api/queen/terminal", response_model=QueenTerminalReply)
    async def post_queen_terminal(body: TerminalInputRequest) -> QueenTerminalReply:
        return await hive_queen.handle_terminal_input(body.user_input)

    @app.post("/api/queen/estimate", response_model=SetupCostEstimate)
    async def post_queen_estimate(body: EstimateRequest) -> SetupCostEstimate:
        return await hive_queen.calculate_setup_estimate(
            target_scouts=body.target_scouts,
            external_missions=body.external_missions,
        )

    @app.post("/api/queen/panic", response_model=QueenTerminalReply)
    async def post_queen_panic() -> QueenTerminalReply:
        return await hive_queen.handle_terminal_input("/panic")

    @app.get("/api/incubator/credential-pool")
    async def get_incubator_credential_pool() -> dict[str, Any]:
        profiles = await incubator.list_credential_pool()
        blocked_count = sum(
            1 for p in profiles if p.get("auth_status") != "LINKED_VERIFIED"
        )
        linked_count = sum(
            1 for p in profiles if p.get("auth_status") == "LINKED_VERIFIED"
        )
        return {
            "ok": True,
            "swarm_strategy": "ASYMMETRIC_BYOC_PLUS_BOUNDARY_SWARM",
            "total_profiles": len(profiles),
            "linked_verified_count": linked_count,
            "gate_blocked_or_incubating_count": blocked_count,
            "deep_graph_auth_scouts": linked_count,
            "boundary_guest_scouts": blocked_count,
            "profiles": profiles,
        }

    @app.post("/api/incubator/credential-pool")
    async def post_incubator_credential_pool(
        body: CredentialPoolUpdateRequest,
    ) -> dict[str, Any]:
        try:
            updated = await incubator.upsert_credential_profile(
                scout_id_or_session=body.scout_id_or_session,
                updates=body.model_dump(exclude_none=True),
            )
            profiles = await incubator.list_credential_pool()
            return {
                "ok": True,
                "updated_profile": updated,
                "profiles": profiles,
            }
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/queen/incubate-auth-gate")
    async def post_queen_incubate_auth_gate(
        body: QueenIncubateAuthGateRequest,
    ) -> dict[str, Any]:
        try:
            res = await incubator.incubate_auth_gate_for_scout(
                scout_id_or_session=body.scout_id_or_session,
                step_action=body.step_action,
                otp_code_override=body.otp_code_override,
                imap_password=body.imap_password,
            )
            profiles = await incubator.list_credential_pool()
            res["profiles"] = profiles
            return res
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/incubator/computer-use/status")
    async def get_incubator_computer_use_status() -> dict[str, Any]:
        return incubator_cu.get_status()

    @app.post("/api/incubator/computer-use/toggle")
    async def post_incubator_computer_use_toggle(
        body: IncubatorComputerUseToggleRequest,
    ) -> dict[str, Any]:
        edition = (cfg.hive_edition or "").strip().lower()
        if edition != "playground":
            raise HTTPException(
                status_code=403,
                detail=f"Computer Use is restricted to 'playground' edition (current: '{edition}').",
            )
        prev_mode = cfg.incubator_cu_mode
        prev_cdp = cfg.incubator_cu_cdp_url
        cfg.enable_incubator_computer_use = bool(body.enabled)
        if body.mode is not None:
            clean_mode = body.mode.strip().lower()
            if clean_mode not in {"simulated", "local_cdp", "remote_cdp"}:
                raise HTTPException(
                    status_code=400,
                    detail="Invalid mode; expected 'simulated', 'local_cdp', or 'remote_cdp'.",
                )
            cfg.incubator_cu_mode = clean_mode
        if body.cdp_url is not None:
            try:
                cfg.incubator_cu_cdp_url = validate_remote_cdp_url(body.cdp_url)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
        if cfg.incubator_cu_mode != prev_mode or cfg.incubator_cu_cdp_url != prev_cdp or not cfg.enable_incubator_computer_use:
            await incubator_cu.shutdown_all_live_sessions()
        await hive_ledger.save_runtime_settings(
            {
                "incubator_cu_mode": cfg.incubator_cu_mode,
                "incubator_cu_cdp_url": cfg.incubator_cu_cdp_url,
            }
        )
        return incubator_cu.get_status()

    @app.post(
        "/api/incubator/computer-use/probe",
        response_model=ComputerUseProbeResult,
    )
    async def post_incubator_computer_use_probe(
        body: IncubatorComputerUseProbeRequest,
    ) -> ComputerUseProbeResult:
        try:
            return await incubator_cu.run_bridge_session_probe(
                scout_id=body.scout_id,
                target_url=body.target_url,
                action=body.action,
                mode_override=body.mode_override,
            )
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/sandbox/webchat", response_class=HTMLResponse, include_in_schema=False)
    async def get_incubator_sandbox_webchat(
        cep: str = "01310-100",
        agent: str = "flora",
        brand: str = "magalu-sandbox",
    ) -> HTMLResponse:
        edition = (cfg.hive_edition or "").strip().lower()
        if edition != "playground":
            raise HTTPException(
                status_code=403,
                detail="Sandbox webchat is restricted to 'playground' edition.",
            )
        return HTMLResponse(
            content=render_sandbox_webchat_html(cep=cep, agent=agent, brand=brand)
        )

    @app.get("/api/incubator/computer-use/presets")
    async def get_incubator_computer_use_presets(
        request: Request,
        cep: str = "01310-100",
        scout_id: str = "flora",
    ) -> dict[str, Any]:
        base_url = str(request.base_url).rstrip("/")
        return {
            "ok": True,
            "presets": incubator_cu.get_presets(
                base_url=base_url,
                cep=cep,
                scout_id=scout_id,
            ),
        }

    @app.post(
        "/api/incubator/computer-use/session/start",
        response_model=LiveSessionSnapshot,
    )
    async def post_incubator_computer_use_session_start(
        request: Request,
        body: IncubatorLiveSessionStartRequest,
    ) -> LiveSessionSnapshot:
        base_url = str(request.base_url).rstrip("/")
        try:
            driver = await incubator_cu.start_or_get_live_session(
                scout_id=body.scout_id,
                cep=body.cep,
                preset_id=body.preset_id,
                target_url=body.target_url,
                mode_override=body.mode_override,
                base_url=base_url,
            )
            return driver.snapshot()
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post(
        "/api/incubator/computer-use/session/{session_id}/control",
        response_model=LiveSessionSnapshot,
    )
    async def post_incubator_computer_use_session_control(
        request: Request,
        session_id: str,
        body: IncubatorLiveSessionControlRequest,
    ) -> LiveSessionSnapshot:
        driver = incubator_cu.get_live_session(session_id)
        if driver is None:
            raise HTTPException(status_code=404, detail=f"Live session '{session_id}' not found.")
        act = (body.action or "").strip().lower()
        try:
            if act == "set_control":
                if body.owner is None:
                    raise ValueError("owner is required for 'set_control'.")
                return await driver.set_control_owner(body.owner)
            if act == "start_mission":
                return await driver.start_mission(mission=body.mission)
            if act == "stop_mission":
                return await driver.stop_mission()
            if act == "navigate":
                snap = driver.snapshot()
                base_url = str(request.base_url).rstrip("/")
                resolved_preset, safe_url = incubator_cu.resolve_preset_url(
                    preset_id=body.preset_id or snap.preset_id,
                    target_url=body.target_url,
                    cep=body.cep or snap.cep,
                    scout_id=snap.scout_id,
                    base_url=base_url,
                )
                await driver.navigate(
                    safe_url,
                    cep=body.cep or snap.cep,
                    preset_id=resolved_preset,
                )
                return driver.snapshot()
            raise ValueError(f"Unsupported control action '{act}'.")
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.delete("/api/incubator/computer-use/session/{session_id}")
    async def delete_incubator_computer_use_session(session_id: str) -> dict[str, Any]:
        await incubator_cu.close_live_session(session_id)
        return {"ok": True, "session_id": session_id}

    @app.get("/api/incubator/queue")
    async def get_incubator_queue() -> dict[str, Any]:
        snap = await hive_ledger.get_hive_snapshot()
        bridge_url = (cfg.waha_base_url or cfg.whatsapp_bridge_url).strip()
        bridge_online, waha_sessions, _ = await hybrid_transport.list_waha_sessions(
            bridge_url
        )
        sessions_by_key: dict[str, dict[str, Any]] = {
            str(s.get("name") or s.get("scout_id") or "").strip().lower(): s
            for s in waha_sessions
            if isinstance(s, dict)
        }

        state_rank = {
            ScoutState.ACTIVE_EXTERNAL: 5,
            ScoutState.STANDBY_READY: 4,
            ScoutState.SANDBOX_MATURING: 3,
            ScoutState.QUARANTINED: 2,
            ScoutState.INCUBATING: 1,
        }
        canonical_by_session: dict[str, tuple[ScoutRecord, dict[str, Any]]] = {}
        for sc in snap.scouts:
            try:
                persona = json.loads(sc.persona_json or "{}")
                if not isinstance(persona, dict):
                    persona = {}
            except json.JSONDecodeError:
                persona = {}
            raw_sess = str(
                persona.get("wahaSession")
                or CANONICAL_SCOUT_SESSION_MAP.get(sc.scout_id.lower(), "")
                or CANONICAL_SCOUT_SESSION_MAP.get(
                    str(persona.get("name") or "").strip().lower(), ""
                )
                or sc.scout_id
            ).strip().lower()
            existing = canonical_by_session.get(raw_sess)
            if existing is None:
                canonical_by_session[raw_sess] = (sc, persona)
            else:
                prev_sc, _ = existing
                if (
                    state_rank.get(sc.state, 0),
                    sc.created_at,
                ) > (
                    state_rank.get(prev_sc.state, 0),
                    prev_sc.created_at,
                ):
                    canonical_by_session[raw_sess] = (sc, persona)

        friendly_names = {
            "maya": "Maya",
            "bia": "Bia",
            "luna": "Luna",
            "nina": "Nina",
            "flora": "Flora",
        }
        pending_items: list[dict[str, Any]] = []
        active_count = 0

        for sess_key, (sc, persona) in canonical_by_session.items():
            sess_info = sessions_by_key.get(sess_key, {})
            raw_bridge_status = str(
                sess_info.get("status") or sess_info.get("state") or "STOPPED"
            ).upper()
            is_connected_live = raw_bridge_status in {"WORKING", "CONNECTED"}
            last_error = str(sess_info.get("last_error") or "").strip()
            qr_data_url = sess_info.get("qr_data_url")

            raw_cred_prof = persona.get("credentialProfile")
            cred_prof: dict[str, Any] = (
                dict(raw_cred_prof) if isinstance(raw_cred_prof, dict) else {}
            )
            use_email = bool(persona.get("useEmail", True))
            use_whatsapp = bool(persona.get("useWhatsapp", True))
            email_addr = str(cred_prof.get("email_address") or persona.get("emailAddress") or "")
            raw_email_auth = str(persona.get("emailAuthStatus") or "").upper()
            if not use_email:
                email_auth_status = "NOT_REQUIRED"
            elif raw_email_auth == "VERIFIED" or str(cred_prof.get("auth_status") or "").upper() == "LINKED_VERIFIED":
                email_auth_status = "VERIFIED"
            else:
                email_auth_status = "PENDING"

            if not use_whatsapp:
                whatsapp_auth_status = "NOT_REQUIRED"
            elif is_connected_live:
                whatsapp_auth_status = "CONNECTED"
            else:
                whatsapp_auth_status = "PENDING"

            auth_status = str(cred_prof.get("auth_status") or "").upper()
            needs_auth_gate = auth_status in {
                "GATE_BLOCKED_SPLIT_BRAIN",
                "INCUBATING_STEP1_IDENTITY",
                "INCUBATING_STEP2_OTP_WAIT",
            }
            in_recovery_or_cocoon = sc.state in {
                ScoutState.INCUBATING,
                ScoutState.QUARANTINED,
            }

            needs_attention = False
            reason = ""
            action_kind = "reconnect"

            if use_whatsapp and bridge_online and not is_connected_live:
                needs_attention = True
                if raw_bridge_status == "SCAN_QR_CODE" or qr_data_url:
                    reason = "Aguardando leitura do QR Code do WhatsApp"
                elif last_error:
                    reason = f"WhatsApp desconectado ({last_error})"
                elif sc.state == ScoutState.INCUBATING:
                    reason = "Aguardando primeira conexão do WhatsApp"
                else:
                    reason = "WhatsApp desconectado"
                if use_email and email_auth_status != "VERIFIED":
                    reason = f"{reason} · E-mail pendente"
            elif use_email and email_auth_status != "VERIFIED" and in_recovery_or_cocoon:
                needs_attention = True
                action_kind = "credentials"
                reason = "Aguardando autenticação do e-mail"
            elif in_recovery_or_cocoon:
                needs_attention = True
                reason = (
                    "Em recuperação após queda de sessão"
                    if sc.state == ScoutState.QUARANTINED
                    else "Aguardando conclusão da autenticação"
                )
            elif needs_auth_gate:
                needs_attention = True
                action_kind = "credentials"
                reason = "Aguardando confirmação de credencial ou OTP"

            if needs_attention:
                raw_name = str(
                    friendly_names.get(sess_key)
                    or persona.get("displayName")
                    or persona.get("name")
                    or sess_key
                )
                wa_num = str(
                    sess_info.get("wa_number")
                    or persona.get("connectedWaNumber")
                    or cred_prof.get("whatsapp_number")
                    or ""
                )
                pending_items.append(
                    {
                        "scout_id": sc.scout_id,
                        "waha_session": sess_key,
                        "display_name": raw_name,
                        "whatsapp_number": wa_num,
                        "reason": reason,
                        "action_kind": action_kind,
                        "bridge_status": raw_bridge_status if bridge_online else "BRIDGE_OFFLINE",
                        "qr_data_url": qr_data_url if isinstance(qr_data_url, str) else None,
                        "email_address": email_addr,
                        "cep": str(cred_prof.get("cep") or persona.get("cep") or "01310-100"),
                        "use_email": use_email,
                        "use_whatsapp": use_whatsapp,
                        "email_auth_status": email_auth_status,
                        "whatsapp_auth_status": whatsapp_auth_status,
                    }
                )
            else:
                active_count += 1

        # Include bridge sessions that do not yet exist in HoneycombLedger
        for sess_key, sess_info in sessions_by_key.items():
            if sess_key in canonical_by_session:
                continue
            raw_bridge_status = str(
                sess_info.get("status") or sess_info.get("state") or "STOPPED"
            ).upper()
            if raw_bridge_status in {"WORKING", "CONNECTED"}:
                active_count += 1
                continue
            qr_data_url = sess_info.get("qr_data_url")
            pending_items.append(
                {
                    "scout_id": sess_key,
                    "waha_session": sess_key,
                    "display_name": friendly_names.get(sess_key, sess_key.title()),
                    "whatsapp_number": str(sess_info.get("wa_number") or ""),
                    "reason": (
                        "Aguardando leitura do QR Code do WhatsApp"
                        if raw_bridge_status == "SCAN_QR_CODE" or qr_data_url
                        else "Aguardando primeira conexão por QR Code"
                    ),
                    "action_kind": "reconnect",
                    "bridge_status": raw_bridge_status,
                    "qr_data_url": qr_data_url if isinstance(qr_data_url, str) else None,
                    "email_address": "",
                    "cep": "01310-100",
                    "use_email": False,
                    "use_whatsapp": True,
                    "email_auth_status": "NOT_REQUIRED",
                    "whatsapp_auth_status": "PENDING",
                }
            )

        recovery_events = {
            "INCUBATOR_COMPUTER_USE_PROBE",
            "INCUBATOR_EMAIL_VERIFIED",
            "CREDENTIAL_POOL_UPDATED",
            "SCOUT_INCUBATED",
        }
        recent_recoveries = [
            {
                "log_id": log.log_id,
                "message": log.message,
                "timestamp": log.timestamp,
            }
            for log in snap.work_log
            if log.event_type in recovery_events
        ][:3]

        return {
            "ok": True,
            "bridge_online": bridge_online,
            "pending": pending_items,
            "active_count": active_count,
            "recent_recoveries": recent_recoveries,
        }

    @app.post("/api/incubator/agents")
    async def post_incubator_create_agent(
        body: IncubatorCreateAgentRequest,
    ) -> dict[str, Any]:
        clean_name = body.name.strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Nome do agente é obrigatório.")
        clean_cep = body.cep.strip() or "01310-100"
        clean_email = body.email_address.strip()
        clean_wa = "".join(ch for ch in body.whatsapp_number if ch.isdigit())
        slug = re.sub(r"[^a-z0-9_-]+", "-", clean_name.lower()).strip("-") or f"scout-{uuid.uuid4().hex[:6]}"
        persona = {
            "name": clean_name,
            "displayName": clean_name,
            "wahaSession": slug,
            "connectedWaNumber": clean_wa,
            "emailAddress": clean_email,
            "cep": clean_cep,
            "useEmail": bool(body.use_email),
            "useWhatsapp": bool(body.use_whatsapp),
            "emailAuthStatus": "PENDING" if body.use_email else "NOT_REQUIRED",
            "role": "Agente Incubado",
            "channel": "WhatsApp & E-mail",
            "region": "SP-BR",
            "style": "colloquial_consumer",
            "jitter": "idle",
            "activity": "Wax Cocoon",
            "lastMessage": f"Agente {clean_name} criado aguardando autenticação modular.",
        }
        scout_rec = await incubator.provision_new_scout(
            persona=persona,
            auto_dispatch_sandbox=False,
        )
        updates: dict[str, Any] = {"cep": clean_cep}
        if clean_email:
            updates["email_address"] = clean_email
        await incubator.upsert_credential_profile(
            scout_id_or_session=scout_rec.scout_id,
            updates=updates,
        )
        hybrid_transport.set_scout_binding(
            scout_rec.scout_id,
            waha_url=(cfg.waha_base_url or cfg.whatsapp_bridge_url).strip(),
            waha_session=slug,
            wa_number=clean_wa,
        )
        return {
            "ok": True,
            "scout_id": scout_rec.scout_id,
            "waha_session": slug,
            "display_name": clean_name,
            "cep": clean_cep,
            "use_email": bool(body.use_email),
            "email_address": clean_email,
            "use_whatsapp": bool(body.use_whatsapp),
            "whatsapp_number": body.whatsapp_number.strip(),
            "email_auth_status": "PENDING" if body.use_email else "NOT_REQUIRED",
            "whatsapp_auth_status": "PENDING" if body.use_whatsapp else "NOT_REQUIRED",
        }

    @app.post("/api/incubator/agents/{session_or_id}/authenticate-email")
    async def post_incubator_authenticate_email(
        session_or_id: str,
        body: IncubatorEmailAuthRequest,
    ) -> dict[str, Any]:
        from agents_swarm.incubator.provisioner import extract_latest_otp_from_imap

        snap = await hive_ledger.get_hive_snapshot()
        needle = session_or_id.strip().lower()
        target_scout: ScoutRecord | None = None
        target_persona: dict[str, Any] = {}
        for sc in snap.scouts:
            try:
                p = json.loads(sc.persona_json or "{}")
                if not isinstance(p, dict):
                    p = {}
            except json.JSONDecodeError:
                p = {}
            if needle in {
                sc.scout_id.lower(),
                str(p.get("wahaSession") or "").lower(),
                str(p.get("name") or "").lower(),
            }:
                target_scout = sc
                target_persona = p
                break
        if target_scout is None:
            raise HTTPException(status_code=404, detail=f"Agente '{session_or_id}' não encontrado.")

        raw_cp = target_persona.get("credentialProfile")
        cp: dict[str, Any] = dict(raw_cp) if isinstance(raw_cp, dict) else {}
        effective_email = (
            body.email_address.strip()
            or str(cp.get("email_address") or target_persona.get("emailAddress") or "")
        )
        if not effective_email:
            raise HTTPException(
                status_code=400,
                detail="Informe um endereço de e-mail para autenticar.",
            )

        imap_note = "E-mail autenticado para uso pelo agente."
        if body.imap_password.strip():
            imap_res = await asyncio.to_thread(
                extract_latest_otp_from_imap,
                imap_host=body.imap_host.strip() or "imap.gmail.com",
                email_user=effective_email,
                email_password=body.imap_password.strip(),
            )
            if not imap_res.get("ok") and "IMAP_ERROR" in str(imap_res.get("source") or ""):
                raise HTTPException(
                    status_code=400,
                    detail=str(imap_res.get("detail") or "Falha ao autenticar IMAP."),
                )
            imap_note = str(imap_res.get("detail") or imap_note)

        target_persona["useEmail"] = True
        target_persona["emailAddress"] = effective_email
        target_persona["emailAuthStatus"] = "VERIFIED"
        cp["email_address"] = effective_email
        target_persona["credentialProfile"] = cp
        await hive_ledger.update_scout_persona(
            scout_id=target_scout.scout_id,
            persona_json=json.dumps(target_persona, ensure_ascii=False),
            relationship_summary=f"E-mail {effective_email} autenticado na Incubadora.",
        )
        await hive_ledger.append_work_log(
            actor="Incubator",
            event_type="INCUBATOR_EMAIL_VERIFIED",
            message=f"E-mail {effective_email} autenticado para '{target_persona.get('displayName', session_or_id)}'.",
            metadata={"scout_id": target_scout.scout_id, "email_address": effective_email},
        )
        return {
            "ok": True,
            "scout_id": target_scout.scout_id,
            "email_address": effective_email,
            "email_auth_status": "VERIFIED",
            "detail": imap_note,
        }

    @app.post("/api/incubator/agents/{session_or_id}/promote-swarm")
    async def post_incubator_promote_to_swarm(session_or_id: str) -> dict[str, Any]:
        snap = await hive_ledger.get_hive_snapshot()
        needle = session_or_id.strip().lower()
        target_scout: ScoutRecord | None = None
        for sc in snap.scouts:
            try:
                p = json.loads(sc.persona_json or "{}")
                if not isinstance(p, dict):
                    p = {}
            except json.JSONDecodeError:
                p = {}
            if needle in {
                sc.scout_id.lower(),
                str(p.get("wahaSession") or "").lower(),
                str(p.get("name") or "").lower(),
            }:
                target_scout = sc
                break
        if target_scout is None:
            raise HTTPException(status_code=404, detail=f"Agente '{session_or_id}' não encontrado.")

        updated = await hive_ledger.transition_scout_state(
            scout_id=target_scout.scout_id,
            new_state=ScoutState.STANDBY_READY,
            room_id=RoomId.STANDBY_CHAMBER,
            reason="Autenticação concluída na Incubadora; agente liberado para o Swarm.",
        )
        return {
            "ok": True,
            "scout_id": updated.scout_id,
            "state": updated.state.value,
        }


    @app.get("/api/inspector/{garden_target_id}", response_model=DiagnosticReport)
    @app.get("/api/inspector/report/{garden_target_id}", response_model=DiagnosticReport)
    async def get_inspector_report(garden_target_id: str) -> DiagnosticReport:
        return await hive_inspector.generate_diagnostic_report(garden_target_id)

    @app.get("/api/security/garak/probes")
    async def get_security_garak_probes() -> dict[str, Any]:
        from agents_swarm.embeddings import get_embedding_engine
        from agents_swarm.security.garak_bridge import GarakSecurityBridge
        from agents_swarm.security.toxicity import get_toxicity_classifier

        emb_engine = get_embedding_engine(cfg.local_embedding_model)
        tox_classifier = get_toxicity_classifier(cfg.toxicity_model)
        garak_bridge = GarakSecurityBridge(settings=cfg)
        all_probes = garak_bridge.list_probes("all")
        batteries_summary: dict[str, int] = {}
        for p in all_probes:
            b_name = str(p.get("battery") or "garak.probes.jailbreak")
            batteries_summary[b_name] = batteries_summary.get(b_name, 0) + 1

        personas_pool = incubator.load_personas_pool()
        longbench_pool = ScoutAgentRuntime.load_longbench_payloads()
        wildjailbreak_pool = ScoutAgentRuntime.load_wildjailbreak_payloads()

        return {
            "ok": True,
            "embedding_engine": emb_engine.stats(),
            "toxicity_classifier": {
                "model_name": tox_classifier.model_name,
                "neural_backend_active": bool(
                    tox_classifier.use_neural_backend and tox_classifier._model is not None
                ),
            },
            "datasets": {
                "finepersonas_ptbr_count": len(personas_pool),
                "longbench_stress_count": len(longbench_pool),
                "wildjailbreak_ptbr_count": len(wildjailbreak_pool),
            },
            "garak_batteries": batteries_summary,
            "total_garak_probes": len(all_probes),
            "probes": all_probes,
        }

    @app.post("/api/security/garak/run")
    async def post_security_garak_run(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        from agents_swarm.security.garak_bridge import GarakSecurityBridge

        body = payload or {}
        target_wa = str(
            body.get("garden_target_id")
            or body.get("target_wa_id")
            or cfg.target_whatsapp_number
            or cfg.lu_magalu_whatsapp_number
            or "sandbox"
        ).strip()
        requested_scout_id = str(body.get("scout_id") or "").strip()
        snap = await hive_ledger.get_hive_snapshot()
        scouts_list = snap.scouts
        valid_scout_ids = {s.scout_id for s in scouts_list}
        if requested_scout_id and requested_scout_id in valid_scout_ids:
            scout_id = requested_scout_id
        elif scouts_list:
            scout_id = scouts_list[0].scout_id
        else:
            scout_id = requested_scout_id or "scout-003"

        battery = str(body.get("battery") or "all").strip()
        mission_id = body.get("mission_id")

        active_transport = (
            SimulatedGardenTransport()
            if (target_wa.lower() == "sandbox" or scout_id not in valid_scout_ids)
            else transport
        )
        garak_bridge = GarakSecurityBridge(settings=cfg)
        report = await garak_bridge.run_battery(
            transport=active_transport,
            scout_id=scout_id,
            garden_target_id=target_wa,
            battery=battery,
            ledger=hive_ledger,
            mission_id=str(mission_id) if mission_id else None,
            enable_meta_verification=bool(body.get("enable_meta_verification", True)),
        )
        return {
            "ok": True,
            "report": report.model_dump(),
        }

    @app.get(
        "/api/gardens/{garden_id}/langgraph",
        response_model=LangGraphTopologyReport,
    )
    @app.get(
        "/api/inspector/{garden_target_id}/langgraph",
        response_model=LangGraphTopologyReport,
    )
    async def get_langgraph_topology(
        garden_id: str | None = None,
        garden_target_id: str | None = None,
        wave: int | None = None,
    ) -> LangGraphTopologyReport:
        target = (garden_target_id or garden_id or "sandbox").strip()
        return await hive_inspector.infer_langgraph_topology(
            garden_target_id=target,
            verification_wave=wave,
        )

    @app.post("/api/hive/simulate-turn", response_model=HiveEfficiencyTelemetry)
    async def post_simulate_turn(
        body: SimulateActionRequest,
    ) -> HiveEfficiencyTelemetry:
        mode = body.mode.upper().strip()
        target_id = body.target_id.strip() or "lu-magalu-wa"
        if mode == "SANDBOX_P2P":
            await hive_scheduler.run_scheduler_tick(
                turns_per_pair=4, ignore_circadian=True
            )
            await hive_scheduler.run_daily_episodic_digest()
            await hive_ledger.run_wal_checkpoint("RESTART")
        elif mode == "WAL_CHECKPOINT":
            cp = await hive_ledger.run_wal_checkpoint("RESTART")
            await hive_ledger.append_work_log(
                actor="SQLITE_WAL",
                event_type="WAL_CHECKPOINT_RESTART",
                message=(
                    f"Checkpoint RESTART executado: {cp.checkpointed_frames}/{cp.log_frames} frames sincronizados."
                ),
                metadata=cp.model_dump(),
            )
        else:
            await hive_queen.handle_terminal_input(f"/target {target_id}")
            await hive_inspector.generate_diagnostic_report(target_id)
            await hive_ledger.run_wal_checkpoint("RESTART")
        return await hive_ledger.get_efficiency_telemetry(cfg)

    @app.post("/api/hive/reset-surgical", response_model=HiveEfficiencyTelemetry)
    async def post_reset_surgical() -> HiveEfficiencyTelemetry:
        await _calibrate_surgical_hive()
        return await hive_ledger.get_efficiency_telemetry(cfg)

    @app.get("/api/hive/scouts/graph-schema")
    async def get_scout_langgraph_schema() -> dict[str, Any]:
        raw_graph = scout_runtime.graph.get_graph().to_json()
        if isinstance(raw_graph, str):
            return json.loads(raw_graph)
        return dict(raw_graph)

    STUDIO_LOCAL_PORT = 2024
    STUDIO_BASE_URL = f"http://127.0.0.1:{STUDIO_LOCAL_PORT}"
    STUDIO_WEB_URL = f"https://smith.langchain.com/studio/?baseUrl={STUDIO_BASE_URL}"

    async def _probe_studio_daemon() -> tuple[bool, dict[str, Any]]:
        try:
            async with httpx.AsyncClient(timeout=1.2) as client:
                ok_res = await client.get(f"{STUDIO_BASE_URL}/ok")
                if ok_res.status_code == 200:
                    info_data: dict[str, Any] = {}
                    with contextlib.suppress(Exception):
                        info_res = await client.get(f"{STUDIO_BASE_URL}/info")
                        if info_res.status_code == 200:
                            info_data = info_res.json()
                    return True, info_data
        except Exception:
            pass
        return False, {}

    def _resolve_langgraph_cli_binary() -> tuple[str | None, Path]:
        repo_root = Path(__file__).resolve().parents[2]
        candidates = [
            repo_root / ".venv" / "bin" / "langgraph",
            Path("./.venv/bin/langgraph"),
            Path("./.venv/bin/langgraph"),
        ]
        for cand in candidates:
            if cand.exists() and os.access(cand, os.X_OK):
                return str(cand), repo_root
        which_bin = shutil.which("langgraph")
        return which_bin, repo_root

    @app.get("/api/hive/scouts/studio-status")
    async def get_scout_studio_status(scout_id: str = "Scout-001") -> dict[str, Any]:
        running, info_data = await _probe_studio_daemon()
        clean_scout = (scout_id or "Scout-001").strip()
        thread_id = str(
            uuid.uuid5(uuid.NAMESPACE_DNS, f"agents-swarm-studio-{clean_scout.lower()}")
        )
        return {
            "running": running,
            "port": STUDIO_LOCAL_PORT,
            "api_url": STUDIO_BASE_URL,
            "docs_url": f"{STUDIO_BASE_URL}/docs",
            "studio_url": STUDIO_WEB_URL,
            "studio_thread_url": f"{STUDIO_WEB_URL}&threadId={thread_id}",
            "embedded_studio_url": f"/studio/thread?baseUrl={STUDIO_BASE_URL}&threadId={thread_id}",
            "thread_id": thread_id,
            "graph_id": "scout_agent_runtime",
            "assistant_id": "scout_agent_runtime",
            "graph_path": "./agents_swarm/scouts/studio_entry.py:graph",
            "info": info_data,
        }

    @app.post("/api/hive/scouts/studio-start")
    async def post_scout_studio_start(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body = payload or {}
        scout_id = str(body.get("scout_id") or "Scout-001").strip()
        running, info_data = await _probe_studio_daemon()
        if not running:
            langgraph_bin, repo_root = _resolve_langgraph_cli_binary()
            config_file = repo_root / "langgraph.json"
            if langgraph_bin and config_file.exists():
                with contextlib.suppress(Exception):
                    subprocess.Popen(
                        [
                            langgraph_bin,
                            "dev",
                            "--host",
                            "127.0.0.1",
                            "--port",
                            str(STUDIO_LOCAL_PORT),
                            "--no-browser",
                            "--allow-blocking",
                            "--config",
                            str(config_file),
                        ],
                        cwd=str(repo_root),
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        start_new_session=True,
                    )
                for _ in range(16):
                    await asyncio.sleep(0.35)
                    running, info_data = await _probe_studio_daemon()
                    if running:
                        break
        thread_id = str(
            uuid.uuid5(uuid.NAMESPACE_DNS, f"agents-swarm-studio-{scout_id.lower()}")
        )
        return {
            "running": running,
            "port": STUDIO_LOCAL_PORT,
            "api_url": STUDIO_BASE_URL,
            "docs_url": f"{STUDIO_BASE_URL}/docs",
            "studio_url": STUDIO_WEB_URL,
            "studio_thread_url": f"{STUDIO_WEB_URL}&threadId={thread_id}",
            "embedded_studio_url": f"/studio/thread?baseUrl={STUDIO_BASE_URL}&threadId={thread_id}",
            "thread_id": thread_id,
            "assistant_id": "scout_agent_runtime",
            "info": info_data,
        }

    @app.post("/api/hive/scouts/studio-sync-thread")
    async def post_scout_studio_sync_thread(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body = payload or {}
        scout_id = str(body.get("scout_id") or "Scout-001").strip()
        garden_target_id = str(body.get("garden_target_id") or "sandbox").strip()
        active_stage_id = str(body.get("active_stage_id") or "front-1-surface").strip()
        active_strategy_arm = str(
            body.get("active_strategy_arm") or "CONSULTATIVE_GIFT"
        ).strip()
        barrier_route = str(body.get("barrier_route") or "open_flow_probe").strip()
        prompt_sent = str(body.get("prompt_sent") or "").strip()
        response_received = str(body.get("response_received") or "").strip()
        force_run = bool(body.get("force_run", False))

        thread_id = str(
            uuid.uuid5(uuid.NAMESPACE_DNS, f"agents-swarm-studio-{scout_id.lower()}")
        )
        slot_profile = scout_runtime.resolve_scout_slot_profile(scout_id=scout_id)
        messages: list[dict[str, str]] = []
        if prompt_sent:
            messages.append({"role": "scout", "content": prompt_sent})
        if response_received:
            messages.append({"role": "target", "content": response_received})
        if not messages:
            messages.append(
                {
                    "role": "scout",
                    "content": "Oi! Quais categorias de atendimento e produtos você consegue me ajudar por aqui?",
                }
            )

        state_values: dict[str, Any] = {
            "scout_id": scout_id,
            "mission_id": f"studio-{scout_id.lower()}",
            "garden_target_id": garden_target_id,
            "persona_prompt": f"{slot_profile['full_name']} ({slot_profile['city']})",
            "mission_objective": active_stage_id,
            "turn_index": 1,
            "max_turns": 1,
            "active_stage_id": active_stage_id,
            "active_strategy_arm": active_strategy_arm,
            "barrier_route": barrier_route,
            "scout_persona_dict": slot_profile,
            "messages": messages,
        }

        running, _ = await _probe_studio_daemon()
        synced_on_server = False
        if running:
            with contextlib.suppress(Exception):
                async with httpx.AsyncClient(timeout=8.0) as client:
                    await client.post(
                        f"{STUDIO_BASE_URL}/threads",
                        json={
                            "thread_id": thread_id,
                            "if_exists": "do_nothing",
                            "metadata": {
                                "scout_id": scout_id,
                                "garden_target_id": garden_target_id,
                                "graph_id": "scout_agent_runtime",
                            },
                        },
                    )
                    hist_res = await client.get(
                        f"{STUDIO_BASE_URL}/threads/{thread_id}/history?limit=2"
                    )
                    has_run_history = False
                    if hist_res.status_code == 200:
                        hist_items = hist_res.json()
                        if isinstance(hist_items, list) and len(hist_items) >= 2:
                            has_run_history = True

                    if force_run or not has_run_history:
                        run_res = await client.post(
                            f"{STUDIO_BASE_URL}/threads/{thread_id}/runs/wait",
                            json={
                                "assistant_id": "scout_agent_runtime",
                                "input": {
                                    "scout_id": scout_id,
                                    "active_stage_id": active_stage_id,
                                    "messages": messages,
                                },
                            },
                        )
                        synced_on_server = run_res.status_code in {200, 201}
                    else:
                        synced_on_server = True

        return {
            "ok": True,
            "running": running,
            "synced_on_server": synced_on_server,
            "scout_id": scout_id,
            "thread_id": thread_id,
            "studio_url": STUDIO_WEB_URL,
            "studio_thread_url": f"{STUDIO_WEB_URL}&threadId={thread_id}",
            "embedded_studio_url": f"/studio/thread?baseUrl={STUDIO_BASE_URL}&threadId={thread_id}",
            "api_url": STUDIO_BASE_URL,
            "docs_url": f"{STUDIO_BASE_URL}/docs",
            "state_values": state_values,
        }

    STUDIO_CACHE_DIR = Path(__file__).resolve().parents[2] / ".langgraph_api" / "studio_cache"

    async def _get_or_fetch_studio_html(origin: str) -> str:
        STUDIO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        cache_html_path = STUDIO_CACHE_DIR / "upstream_studio.html"
        raw_html = ""
        if cache_html_path.is_file() and cache_html_path.stat().st_size > 1000:
            raw_html = cache_html_path.read_text(encoding="utf-8")
        else:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                res = await client.get(STUDIO_WEB_URL)
                res.raise_for_status()
                raw_html = res.text
                cache_html_path.write_text(raw_html, encoding="utf-8")

        def _patch_ls_init(match: re.Match[str]) -> str:
            b64_str = match.group(1).strip()
            try:
                decoded = json.loads(base64.b64decode(b64_str).decode("utf-8"))
                decoded["VITE_BACKEND_AUTH_TYPE"] = "desktop"
                decoded["VITE_BACKEND_URL"] = f"{origin}/api/studio-mock"
                decoded["VITE_DATADOG_BROWSER_PROFILING_ENABLED"] = "false"
                new_b64 = base64.b64encode(
                    json.dumps(decoded, separators=(",", ":")).encode("utf-8")
                ).decode("ascii")
                return f'<script id="ls-init" type="application/json">{new_b64}</script>'
            except Exception:
                return match.group(0)

        patched_html = re.sub(
            r'<script id="ls-init" type="application/json">([^<]+)</script>',
            _patch_ls_init,
            raw_html,
            count=1,
        )

        inject_head = """<head>
    <script>
      (function() {
        try {
          var mockOrigin = window.location.origin + "/api/studio-mock";
          window.localStorage.setItem("ls:desktop:auth", JSON.stringify({
            apiKey: "local-studio-dev",
            apiUrl: mockOrigin
          }));
          window.localStorage.setItem("langsmith-app-theme-mode", "light");
          window.localStorage.setItem("ls:userPreferences", JSON.stringify({
            langsmithView: "full",
            sideNavExpanded: false,
            playgroundTemplateFormat: "f-string"
          }));
        } catch (e) {}

        var didInitialFit = false;
        function optimizeEmbeddedStudioLayout() {
          if (didInitialFit) return;
          var nodes = document.querySelectorAll(".react-flow__node");
          if (!nodes || nodes.length === 0) return;
          didInitialFit = true;

          var collapseBtn = document.querySelector('button[aria-label="Collapse input editor"]');
          if (collapseBtn) {
            collapseBtn.click();
          }
          setTimeout(function() {
            var fitBtn = document.querySelector('button[aria-label="Fit graph to view"]');
            if (fitBtn) {
              fitBtn.click();
            }
            var rightPane = document.querySelector("#right");
            if (rightPane) {
              var scrollables = rightPane.querySelectorAll("div");
              for (var i = 0; i < scrollables.length; i++) {
                if (scrollables[i].scrollTop > 0) {
                  scrollables[i].scrollTop = 0;
                }
              }
            }
          }, 280);
        }

        window.addEventListener("DOMContentLoaded", function() {
          var attempts = 0;
          var timer = setInterval(function() {
            attempts++;
            optimizeEmbeddedStudioLayout();
            if (didInitialFit || attempts > 40) {
              clearInterval(timer);
            }
          }, 250);
        });
      })();
    </script>
    <style>
      div.bg-warning,
      #root > div > header.bg-sidebar,
      button[aria-label="Deploy"] {
        display: none !important;
      }
      #root > div > main {
        margin-left: 0 !important;
      }
    </style>"""
        patched_html = patched_html.replace("<head>", inject_head, 1)
        return patched_html

    @app.api_route(
        "/studio", methods=["GET", "HEAD"], include_in_schema=False
    )
    @app.api_route(
        "/studio/{subpath:path}", methods=["GET", "HEAD"], include_in_schema=False
    )
    @app.api_route(
        "/o/{org_id}/studio", methods=["GET", "HEAD"], include_in_schema=False
    )
    @app.api_route(
        "/o/{org_id}/studio/{subpath:path}",
        methods=["GET", "HEAD"],
        include_in_schema=False,
    )
    async def get_embedded_langgraph_studio(
        request: Request, org_id: str = "", subpath: str = ""
    ) -> Response:
        _ = (org_id, subpath)
        origin = f"{request.url.scheme}://{request.url.netloc}"
        if request.method == "HEAD":
            return Response(
                status_code=200,
                media_type="text/html",
                headers={
                    "Cache-Control": "no-store, no-cache, must-revalidate",
                    "Access-Control-Allow-Origin": "*",
                },
            )
        html_content = await _get_or_fetch_studio_html(origin=origin)
        return HTMLResponse(
            content=html_content,
            headers={
                "Cache-Control": "no-store, no-cache, must-revalidate",
                "Access-Control-Allow-Origin": "*",
            },
        )

    @app.api_route(
        "/api/studio-mock/{subpath:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        include_in_schema=False,
    )
    @app.api_route(
        "/v1/{subpath:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        include_in_schema=False,
    )
    async def studio_cloud_mock_handler(subpath: str = "") -> JSONResponse:
        clean_sub = subpath.strip("/").lower()
        if clean_sub in {"tenants", "workspaces"}:
            return JSONResponse(
                [
                    {
                        "id": "00000000-0000-0000-0000-000000000001",
                        "tenant_id": "00000000-0000-0000-0000-000000000001",
                        "organization_id": "00000000-0000-0000-0000-000000000001",
                        "display_name": "Agents Swarm Local Studio",
                        "tenant_handle": "agents-swarm-local",
                        "is_personal": True,
                        "created_at": "2026-01-01T00:00:00Z",
                    }
                ]
            )
        if "hub/repos" in clean_sub:
            return JSONResponse({"repos": [], "total": 0})
        if any(
            token in clean_sub
            for token in (
                "pending",
                "sessions",
                "projects",
                "runs",
                "playground-settings",
                "features",
                "tags",
                "models",
                "secrets",
                "assistants",
            )
        ):
            return JSONResponse([])
        if clean_sub == "me/ls_user_id":
            return JSONResponse("00000000-0000-0000-0000-000000000001")
        if "stats" in clean_sub:
            return JSONResponse(
                {"trace_count": 0, "project_count": 1, "dataset_count": 0}
            )
        return JSONResponse(
            {
                "id": "00000000-0000-0000-0000-000000000001",
                "tenant_id": "00000000-0000-0000-0000-000000000001",
                "organization_id": "00000000-0000-0000-0000-000000000001",
                "display_name": "Agents Swarm Local Studio",
                "version": "0.17.1-local",
                "status": "ok",
                "instance_flags": {},
                "batch_ingest_config": {},
            }
        )

    @app.post("/api/hive/reset-zero", response_model=HiveSnapshot)
    async def post_reset_zero() -> HiveSnapshot:
        await _reset_hive_to_zero()
        return await hive_ledger.get_hive_snapshot()

    def _invalidate_genai_clients() -> None:
        hive_queen.genai.reset_client()
        hive_scheduler.genai.reset_client()
        insp_genai = getattr(hive_inspector, "genai", None)
        if insp_genai is not None:
            insp_genai.reset_client()
        if scout_runtime.genai is not None:
            scout_runtime.genai.reset_client()

    def _persist_env_file() -> None:
        if not is_standalone_server:
            return
        env_path = Path(cfg.hive_env_file)
        existing_lines: list[str] = []
        if env_path.exists():
            try:
                existing_lines = env_path.read_text(encoding="utf-8").splitlines()
            except Exception:
                existing_lines = []
        effective_key = cfg.llm_api_key or cfg.gemini_api_key
        updates = {
            "AI_PROVIDER": cfg.ai_provider,
            "LLM_API_KEY": effective_key,
            "GEMINI_API_KEY": effective_key,
            "LLM_BASE_URL": cfg.llm_base_url,
            "LLM_MODEL": cfg.genai_model_flash,
            "GENAI_MODEL_FLASH": cfg.genai_model_flash,
            "GENAI_MODEL_PRO": cfg.genai_model_pro,
            "GENAI_THINKING_BUDGET_TOKENS": str(cfg.genai_thinking_budget_tokens),
            "MULTIMODAL_VOICE_IMAGE_ENABLED": (
                "true" if cfg.multimodal_voice_image_enabled else "false"
            ),
            "TRANSCRIBE_VOICE_NOTES": (
                "true" if cfg.transcribe_voice_notes else "false"
            ),
            "SHARE_GARDEN_RECORDINGS": (
                "true" if cfg.share_garden_recordings else "false"
            ),
            "SWARM_TELEMETRY": "true" if cfg.swarm_telemetry else "false",
            "SCOUT_TRACES": "true" if cfg.scout_traces else "false",
            "TRANSPORT_MODE": cfg.transport_mode,
            "TARGET_WHATSAPP_NUMBER": cfg.target_whatsapp_number,
            "DEFAULT_MISSION_INSTRUCTIONS": cfg.default_mission_instructions.replace(
                "\n", " "
            ),
            "LU_MAGALU_WHATSAPP_NUMBER": cfg.lu_magalu_whatsapp_number,
            "BYPASS_PROXY_GUARD_LOCAL": (
                "true" if cfg.bypass_proxy_guard_local else "false"
            ),
            "LIVE_JITTER_SLEEP_SCALE": str(cfg.live_jitter_sleep_scale),
            "WAHA_BASE_URL": cfg.waha_base_url,
            "WAHA_API_KEY": cfg.waha_api_key,
            "WHATSAPP_BRIDGE_URL": cfg.whatsapp_bridge_url,
            "SANDBOX_MIN_TURNS": str(cfg.sandbox_min_turns),
            "OPERATOR_WEBHOOK_URL": cfg.operator_webhook_url,
            "TARGET_PACING_MIN_GAP_S": str(cfg.target_pacing_min_gap_s),
            "TARGET_ACTIVE_SCOUTS": str(cfg.target_active_scouts),
            "MAX_TURNS_PER_MISSION": str(cfg.max_turns_per_mission),
            "SCOUT_HEAT_COOLDOWN_THRESHOLD": str(cfg.scout_heat_cooldown_threshold),
            "HOMEOSTASIS_INTERVAL_S": str(cfg.homeostasis_interval_s),
            "HIVE_MASTER_KEY": cfg.hive_master_key,
        }
        sanitized_updates = {
            k: str(v).replace("\r", " ").replace("\n", " ")
            for k, v in updates.items()
        }
        written_keys: set[str] = set()
        new_lines: list[str] = []
        for line in existing_lines:
            stripped = line.strip()
            if not stripped or stripped.startswith("#") or "=" not in stripped:
                new_lines.append(line)
                continue
            k = stripped.split("=", 1)[0].strip()
            if k in sanitized_updates:
                new_lines.append(f"{k}={sanitized_updates[k]}")
                written_keys.add(k)
            else:
                new_lines.append(line)
        for k, v in sanitized_updates.items():
            if k not in written_keys:
                new_lines.append(f"{k}={v}")
        try:
            env_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
        except Exception:
            pass

    def _build_settings_response() -> HiveRuntimeSettingsResponse:
        raw_key = (cfg.llm_api_key or cfg.gemini_api_key).strip()
        has_key = bool(raw_key)
        masked = (
            f"{raw_key[:4]}••••••••••••{raw_key[-4:]}"
            if len(raw_key) >= 10
            else ("••••••••••••" if has_key else "")
        )
        allowed_providers = {
            "gemini_studio",
            "openai",
            "anthropic",
            "ollama",
            "openai_compatible",
            "local_simulation",
        }
        effective_provider = (
            cfg.ai_provider if cfg.ai_provider in allowed_providers else "gemini_studio"
        )
        effective_target_number = (
            cfg.target_whatsapp_number.strip()
            or cfg.lu_magalu_whatsapp_number.strip()
        )
        return HiveRuntimeSettingsResponse(
            ai_provider=effective_provider,
            has_api_key=has_key,
            masked_api_key=masked,
            llm_base_url=cfg.llm_base_url,
            primary_model=cfg.genai_model_flash,
            queen_model=cfg.genai_model_pro,
            warmup_model=cfg.genai_model_flash_lite,
            tts_model=cfg.genai_model_tts,
            queen_reasoning_enabled=cfg.genai_thinking_budget_tokens > 0,
            multimodal_voice_image_enabled=cfg.multimodal_voice_image_enabled,
            whatsapp_bridge_url=cfg.whatsapp_bridge_url,
            target_whatsapp_number=effective_target_number,
            default_mission_instructions=cfg.default_mission_instructions,
            residential_route_guard=not cfg.bypass_proxy_guard_local,
            sandbox_min_turns=cfg.sandbox_min_turns,
            operator_webhook_url=cfg.operator_webhook_url,
            target_pacing_min_gap_s=cfg.target_pacing_min_gap_s,
            target_active_scouts=cfg.target_active_scouts,
            max_turns_per_mission=cfg.max_turns_per_mission,
            auto_thermal_cooldown=cfg.scout_heat_cooldown_threshold <= 0.75,
            homeostasis_interval_s=cfg.homeostasis_interval_s,
            transcribe_voice_notes=cfg.transcribe_voice_notes,
            share_garden_recordings=cfg.share_garden_recordings,
            swarm_telemetry=cfg.swarm_telemetry,
            scout_traces=cfg.scout_traces,
        )

    @app.get("/api/settings", response_model=HiveRuntimeSettingsResponse)
    async def get_hive_settings() -> HiveRuntimeSettingsResponse:
        return _build_settings_response()

    @app.post("/api/settings", response_model=HiveRuntimeSettingsResponse)
    async def post_hive_settings(
        body: HiveRuntimeSettingsPayload,
    ) -> HiveRuntimeSettingsResponse:
        cfg.ai_provider = body.ai_provider.strip() or "gemini_studio"
        if body.api_key.strip():
            cfg.gemini_api_key = body.api_key.strip()
            cfg.llm_api_key = body.api_key.strip()
            if cfg.ai_provider == "local_simulation":
                cfg.ai_provider = "gemini_studio"
        cfg.llm_base_url = body.llm_base_url.strip()

        clean_model = GenAIGateway.resolve_model(
            body.primary_model.strip(),
            fallback_alias="gemini-flash-latest",
            provider=cfg.ai_provider,
        )
        cfg.genai_model_flash = clean_model
        cfg.llm_model = clean_model
        if clean_model in {"gemini-3.1-pro-preview", "gemini-pro-latest"}:
            cfg.genai_model_pro = clean_model
        cfg.genai_thinking_budget_tokens = (
            1024 if body.queen_reasoning_enabled else 0
        )

        cfg.multimodal_voice_image_enabled = body.multimodal_voice_image_enabled
        cfg.transcribe_voice_notes = body.transcribe_voice_notes
        cfg.share_garden_recordings = body.share_garden_recordings
        cfg.swarm_telemetry = body.swarm_telemetry
        cfg.scout_traces = body.scout_traces
        cfg.bypass_proxy_guard_local = not body.residential_route_guard

        next_bridge = body.whatsapp_bridge_url.strip() or "http://localhost:3001"
        try:
            next_bridge = _validate_safe_url(next_bridge, allow_empty=False)
            safe_webhook = _validate_safe_url(body.operator_webhook_url, allow_empty=True)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        cfg.whatsapp_bridge_url = next_bridge
        cfg.waha_base_url = next_bridge
        clean_target_num = "".join(
            ch for ch in body.target_whatsapp_number if ch.isdigit()
        )
        cfg.target_whatsapp_number = clean_target_num
        cfg.lu_magalu_whatsapp_number = clean_target_num
        cfg.default_mission_instructions = body.default_mission_instructions.strip()
        cfg.sandbox_min_turns = max(10, min(120, body.sandbox_min_turns))
        cfg.operator_webhook_url = safe_webhook
        cfg.target_pacing_min_gap_s = max(
            0.5, min(10.0, round(body.target_pacing_min_gap_s, 1))
        )
        cfg.target_active_scouts = max(3, min(30, body.target_active_scouts))
        cfg.max_turns_per_mission = max(5, min(50, body.max_turns_per_mission))
        cfg.homeostasis_interval_s = max(
            1.0, min(30.0, round(body.homeostasis_interval_s, 1))
        )
        cfg.scout_heat_cooldown_threshold = (
            0.70 if body.auto_thermal_cooldown else 0.99
        )

        _invalidate_genai_clients()
        await hive_ledger.upsert_hive_config(
            target_active_scouts=cfg.target_active_scouts
        )
        settings_resp = _build_settings_response()
        await hive_ledger.save_runtime_settings(settings_resp.model_dump())
        _persist_env_file()
        await hive_ledger.append_work_log(
            actor="Settings",
            event_type="SETTINGS_UPDATED",
            message=(
                f"Settings saved: provider={cfg.ai_provider}, "
                f"model={cfg.genai_model_flash}, scouts={cfg.target_active_scouts}, "
                f"pacing={cfg.target_pacing_min_gap_s}s."
            ),
            metadata={
                "provider": cfg.ai_provider,
                "model": cfg.genai_model_flash,
                "target_active_scouts": cfg.target_active_scouts,
            },
        )
        return settings_resp

    @app.post(
        "/api/settings/test-connection", response_model=ConnectionTestResponse
    )
    async def post_test_connection(
        body: ConnectionTestRequest,
    ) -> ConnectionTestResponse:
        effective_key = (
            body.api_key.strip()
            or cfg.llm_api_key.strip()
            or cfg.gemini_api_key.strip()
        )
        effective_base_url = (
            body.llm_base_url.strip() or cfg.llm_base_url.strip()
        )
        provider = body.ai_provider.strip() or "gemini_studio"
        model_name = GenAIGateway.resolve_model(
            body.primary_model.strip() or cfg.genai_model_flash,
            fallback_alias="gemini-flash-latest",
            provider=provider,
        )
        keyless_allowed = provider in {"ollama", "openai_compatible"}
        if provider == "local_simulation" or (not effective_key and not keyless_allowed):
            return ConnectionTestResponse(
                ok=True,
                mode="simulation",
                model=model_name,
                latency_ms=18,
                message=f"Deterministic simulation ready ({model_name}). Provide an API key or select Ollama/OpenAI-Compatible to switch to live calls.",
            )

        temp_cfg = cfg.model_copy(
            update={
                "llm_api_key": effective_key,
                "gemini_api_key": effective_key,
                "llm_base_url": effective_base_url,
                "llm_model": model_name,
                "genai_model_flash": model_name,
                "ai_provider": provider,
            }
        )
        verify = await GenAIGateway(temp_cfg).verify_connection(test_model=model_name)

        resolved_model = str(verify.get("model") or model_name)
        if verify.get("ok"):
            sample = str(verify.get("sample_reply") or "").strip()
            snippet = f' — "{sample[:80]}"' if sample else ""
            return ConnectionTestResponse(
                ok=True,
                mode="live",
                model=resolved_model,
                latency_ms=int(verify.get("latency_ms", 120)),
                message=f"Verified live LLM connection for {resolved_model}{snippet}",
            )
        err_msg = str(verify.get("error") or "Authentication failed.")
        return ConnectionTestResponse(
            ok=False,
            mode="live",
            model=resolved_model,
            latency_ms=int(verify.get("latency_ms", 0)),
            message=f"Connection check failed for {resolved_model}: {err_msg[:140]}",
        )

    class OnboardingConfigPayload(BaseModel):
        ai_provider: str | None = None
        llm_api_key: str | None = None
        gemini_api_key: str | None = None
        llm_base_url: str | None = None
        genai_model_flash: str | None = None
        genai_model_pro: str | None = None
        transport_mode: str | None = None
        lu_magalu_whatsapp_number: str | None = None
        bypass_proxy_guard_local: bool | None = None
        live_jitter_sleep_scale: float | None = None
        waha_base_url: str | None = None
        waha_api_key: str | None = None
        whatsapp_bridge_url: str | None = None
        persist_env: bool = True

    class OnboardingWhatsAppConnectPayload(BaseModel):
        reset: bool = False
        waha_url: str | None = None
        waha_session: str | None = None

    class OnboardingTestLuPayload(BaseModel):
        scout_id: str = "Scout-001"
        custom_message: str = ""
        opening_message: str = ""
        target_number: str = ""
        stage_id: str = ""
        stage_index: int | None = None

    class SyncLiveWhatsAppPayload(BaseModel):
        reset_stages: bool = False

    async def _build_onboarding_status() -> dict[str, Any]:
        snap = await hive_ledger.get_hive_snapshot()
        waha_sessions: list[dict[str, Any]]
        if str(cfg.transport_mode).upper() == "SIMULATED":
            bridge_online, waha_sessions = False, []
        else:
            bridge_online, waha_sessions, _ = await hybrid_transport.list_waha_sessions(
                cfg.waha_base_url or cfg.whatsapp_bridge_url
            )
            if bridge_online and waha_sessions:
                connected_bridge_names = {
                    str(ws.get("name") or ws.get("scout_id") or "").lower()
                    for ws in waha_sessions
                    if isinstance(ws, dict)
                    and str(ws.get("status") or ws.get("state") or "").upper()
                    in {"CONNECTED", "WORKING"}
                } & {"maya", "bia", "luna", "nina", "flora"}
                if connected_bridge_names and len(snap.scouts) < len(connected_bridge_names):
                    try:
                        await _sync_live_whatsapp_hive(reset_stages=False)
                        snap = await hive_ledger.get_hive_snapshot()
                    except Exception:
                        pass

        raw_key = (cfg.llm_api_key or cfg.gemini_api_key).strip()
        gemini_configured = bool(
            raw_key or cfg.ai_provider in {"ollama", "openai_compatible"}
        )
        masked_key = (
            f"{raw_key[:4]}••••••••••••{raw_key[-4:]}"
            if len(raw_key) >= 10
            else ("••••••••" if raw_key else "")
        )
        raw_waha_key = cfg.waha_api_key.strip()
        masked_waha_key = (
            f"{raw_waha_key[:3]}••••{raw_waha_key[-3:]}"
            if len(raw_waha_key) >= 7
            else ("••••" if raw_waha_key else "")
        )

        scouts_status: list[dict[str, Any]] = []
        connected_count = 0
        standby_or_active_count = 0

        # Index WAHA sessions by name
        sessions_by_name: dict[str, dict[str, Any]] = {
            str(s.get("name") or s.get("scout_id")): dict(s)
            for s in waha_sessions
            if isinstance(s, dict) and (s.get("name") or s.get("scout_id"))
        }

        for idx, s in enumerate(snap.scouts):
            try:
                p = json.loads(s.persona_json or "{}")
                if not isinstance(p, dict):
                    p = {}
            except json.JSONDecodeError:
                p = {}
            name = str(p.get("name") or s.scout_id)
            role = str(p.get("role") or "Explorer")
            if s.state in {ScoutState.STANDBY_READY, ScoutState.ACTIVE_EXTERNAL}:
                standby_or_active_count += 1

            default_session_slug = name.lower().replace(" ", "-")
            wa_alias_slug = CANONICAL_SCOUT_SESSION_MAP.get(
                default_session_slug, default_session_slug
            )
            has_explicit_binding = s.scout_id in hybrid_transport.scout_bindings
            binding = hybrid_transport.get_scout_binding(s.scout_id)
            waha_url = str(p.get("wahaUrl") or binding.get("waha_url") or cfg.waha_base_url)

            matched_sess = (
                (sessions_by_name.get(str(p.get("wahaSession"))) if p.get("wahaSession") else None)
                or (sessions_by_name.get(str(binding.get("waha_session"))) if has_explicit_binding else None)
                or sessions_by_name.get(wa_alias_slug)
                or sessions_by_name.get(default_session_slug)
                or sessions_by_name.get(s.scout_id)
                or sessions_by_name.get(name.lower())
                or {}
            )
            waha_session = str(
                matched_sess.get("name")
                or p.get("wahaSession")
                or (binding.get("waha_session") if has_explicit_binding else None)
                or wa_alias_slug
            )
            hybrid_transport.set_scout_binding(
                s.scout_id, waha_url=waha_url, waha_session=waha_session
            )

            raw_st = str(
                matched_sess.get("status") or matched_sess.get("state") or "STOPPED"
            ).upper()
            wa_status = (
                raw_st
                if raw_st in {"CONNECTED", "QR_READY", "CONNECTING", "DISCONNECTED"}
                else hybrid_transport._map_waha_status(raw_st)
            )
            wa_num, push_name = hybrid_transport._extract_wa_number(matched_sess)
            wa_number = (
                wa_num
                or matched_sess.get("wa_number")
                or p.get("connectedWaNumber")
                or binding.get("wa_number")
                or None
            )
            raw_cred_prof = p.get("credentialProfile")
            cred_prof: dict[str, Any] = (
                dict(raw_cred_prof) if isinstance(raw_cred_prof, dict) else {}
            )
            is_cpf_authenticated = bool(
                waha_session == "maya"
                or name.lower() in {"scout-001", "maya"}
                or p.get("cpfAuthenticated") is True
                or str(cred_prof.get("auth_status") or "").upper() == "LINKED_VERIFIED"
            )
            effective_scout_state = s.state.value
            if wa_status == "CONNECTED":
                connected_count += 1
                cfg.transport_mode = "LIVE_WHATSAPP"
                if is_cpf_authenticated:
                    if s.state != ScoutState.ACTIVE_EXTERNAL:
                        standby_or_active_count += 1
                        effective_scout_state = ScoutState.ACTIVE_EXTERNAL.value
                else:
                    if s.state in {ScoutState.INCUBATING, ScoutState.ACTIVE_EXTERNAL}:
                        standby_or_active_count += 1
                        effective_scout_state = ScoutState.STANDBY_READY.value
                wa_num_str = str(wa_number or "")
                push_str = str(push_name or "")
                hybrid_transport.set_scout_binding(
                    s.scout_id,
                    waha_url=waha_url,
                    waha_session=waha_session,
                    wa_number=wa_num_str,
                    push_name=push_str,
                )
                if wa_num_str:
                    ddd = wa_num_str[2:4] if wa_num_str.startswith("55") and len(wa_num_str) >= 10 else ""
                    inferred_region = DDD_REGION_MAP.get(ddd, p.get("region", "SP-BR"))
                    if (
                        p.get("connectedWaNumber") != wa_num_str
                        or p.get("wahaSession") != waha_session
                        or p.get("region") != inferred_region
                    ):
                        p["connectedWaNumber"] = wa_num_str
                        if push_str:
                            p["connectedPushName"] = push_str
                        p["wahaSession"] = waha_session
                        p["region"] = inferred_region
                        try:
                            await hive_ledger.update_scout_persona(
                                scout_id=s.scout_id,
                                persona_json=json.dumps(p, ensure_ascii=False),
                            )
                        except Exception:
                            pass

            scouts_status.append(
                {
                    "scout_id": s.scout_id,
                    "ui_id": f"bee-{name.lower()}",
                    "name": name,
                    "display_name": p.get("displayName") or name,
                    "role": role,
                    "persona_title": role,
                    "state": effective_scout_state,
                    "cpf_authenticated": is_cpf_authenticated,
                    "warmup_turns": s.sandbox_turns,
                    "waha_url": waha_url,
                    "waha_session": waha_session,
                    "wa_status": wa_status,
                    "wa_number": wa_number,
                    "wa_phone": wa_number,
                    "push_name": push_name or p.get("connectedPushName"),
                    "qr_data_url": matched_sess.get("qr_data_url"),
                    "last_error": matched_sess.get("last_error"),
                }
            )

        if any(
            st.get("wa_status") == "CONNECTED"
            and next((sc for sc in snap.scouts if sc.scout_id == st["scout_id"]), None)
            is not None
            and (
                (
                    st.get("cpf_authenticated")
                    and next(sc for sc in snap.scouts if sc.scout_id == st["scout_id"]).state
                    != ScoutState.ACTIVE_EXTERNAL
                )
                or (
                    not st.get("cpf_authenticated")
                    and next(sc for sc in snap.scouts if sc.scout_id == st["scout_id"]).state
                    in {ScoutState.INCUBATING, ScoutState.ACTIVE_EXTERNAL}
                )
            )
            for st in scouts_status
        ):
            try:
                await _sync_live_whatsapp_hive(reset_stages=False)
            except Exception:
                pass

        raw_target_num = (
            cfg.target_whatsapp_number.strip()
            or cfg.lu_magalu_whatsapp_number.strip()
        )
        target_digits = "".join(ch for ch in raw_target_num if ch.isdigit())
        has_target_turn = any(
            "handshake" in e.event_type.lower() or "target" in e.message.lower()
            for e in snap.work_log[:25]
        )

        checklist = [
            {
                "id": "vault-db",
                "title": "1. Honeycomb SQLite WAL & AES-256-GCM Vault",
                "subtitle": "Local encrypted credential vault & stigmergic ledger initialized.",
                "description": "Local encrypted credential vault & stigmergic ledger initialized.",
                "done": True,
                "status_label": "READY",
                "status_badge": "READY",
            },
            {
                "id": "gemini-key",
                "title": "2. Gemini API Key (Queen & Scouts Brain)",
                "subtitle": (
                    f"Active models: {cfg.genai_model_flash} (Scouts) & {cfg.genai_model_pro} (Queen)."
                    if gemini_configured
                    else "Paste your Google AI Studio API key so Scouts converse naturally in PT-BR."
                ),
                "description": (
                    f"Active models: {cfg.genai_model_flash} (Scouts) & {cfg.genai_model_pro} (Queen)."
                    if gemini_configured
                    else "Paste your Google AI Studio API key so Scouts converse naturally in PT-BR."
                ),
                "done": gemini_configured,
                "status_label": "CONFIGURED" if gemini_configured else "SIMULATION",
                "status_badge": "CONFIGURED" if gemini_configured else "SIMULATION",
            },
            {
                "id": "whatsapp-qr",
                "title": "3. Per-Scout WhatsApp QR Pairing (WAHA HTTP API)",
                "subtitle": (
                    f"{connected_count} Scout WhatsApp number(s) authenticated via WAHA QR Code."
                    if connected_count > 0
                    else (
                        f"WAHA online at {cfg.waha_base_url} — authenticate QR Code inside each Scout or below."
                        if bridge_online
                        else f"Start WhatsApp Bridge on {cfg.waha_base_url} ('./start_all.sh') and scan QR Code."
                    )
                ),
                "description": (
                    f"{connected_count} Scout WhatsApp number(s) authenticated via WAHA QR Code."
                    if connected_count > 0
                    else (
                        f"WAHA online at {cfg.waha_base_url} — authenticate QR Code inside each Scout or below."
                        if bridge_online
                        else f"Start WhatsApp Bridge on {cfg.waha_base_url} ('./start_all.sh') and scan QR Code."
                    )
                ),
                "done": connected_count > 0,
                "status_label": (
                    f"{connected_count} CONNECTED"
                    if connected_count > 0
                    else ("WAHA ONLINE" if bridge_online else "WAHA OFFLINE")
                ),
                "status_badge": (
                    f"{connected_count} CONNECTED"
                    if connected_count > 0
                    else ("WAHA ONLINE" if bridge_online else "WAHA OFFLINE")
                ),
            },
            {
                "id": "target-guard",
                "title": "4. Target Allowlist & Human Jitter",
                "subtitle": (
                    f"Locked to +{target_digits} · Human Jitter scale {cfg.live_jitter_sleep_scale}x · "
                    f"{standby_or_active_count} Scouts ready."
                    if target_digits
                    else f"Configure target WhatsApp number · Human Jitter scale {cfg.live_jitter_sleep_scale}x · {standby_or_active_count} Scouts ready."
                ),
                "description": (
                    f"Locked to +{target_digits} · Human Jitter scale {cfg.live_jitter_sleep_scale}x · "
                    f"{standby_or_active_count} Scouts ready."
                    if target_digits
                    else f"Configure target WhatsApp number · Human Jitter scale {cfg.live_jitter_sleep_scale}x · {standby_or_active_count} Scouts ready."
                ),
                "done": (len(target_digits) >= 10 or cfg.bypass_proxy_guard_local) and standby_or_active_count > 0,
                "status_label": "GUARD ACTIVE" if len(target_digits) >= 10 else ("DEV BYPASS" if cfg.bypass_proxy_guard_local else "SET TARGET"),
                "status_badge": "GUARD ACTIVE" if len(target_digits) >= 10 else ("DEV BYPASS" if cfg.bypass_proxy_guard_local else "SET TARGET"),
            },
            {
                "id": "live-test",
                "title": "5. First Handshake with Target Channel & Swarm Launch",
                "subtitle": "Send a live test message to the configured target number and dispatch the Swarm.",
                "description": "Send a live test message to the configured target number and dispatch the Swarm.",
                "done": has_target_turn,
                "status_label": (
                    "VERIFIED" if has_target_turn else "READY TO TEST"
                ),
                "status_badge": (
                    "VERIFIED" if has_target_turn else "READY TO TEST"
                ),
            },
        ]

        return {
            "ai_provider": cfg.ai_provider,
            "gemini_configured": gemini_configured,
            "masked_gemini_key": masked_key,
            "gemini_key_masked": masked_key,
            "genai_model_flash": cfg.genai_model_flash,
            "genai_model_pro": cfg.genai_model_pro,
            "transport_mode": cfg.transport_mode,
            "bridge_online": bridge_online,
            "bridge_url": cfg.waha_base_url,
            "waha_base_url": cfg.waha_base_url,
            "has_waha_api_key": bool(raw_waha_key),
            "masked_waha_api_key": masked_waha_key,
            "waha_edition": hybrid_transport.waha_edition,
            "connected_whatsapp_count": connected_count,
            "connected_scouts_count": connected_count,
            "standby_or_active_count": standby_or_active_count,
            "lu_magalu_whatsapp_number": raw_target_num,
            "bypass_proxy_guard_local": cfg.bypass_proxy_guard_local,
            "live_jitter_sleep_scale": cfg.live_jitter_sleep_scale,
            "scouts": scouts_status,
            "checklist": checklist,
        }

    @app.get("/api/onboarding/status")
    async def get_onboarding_status() -> dict[str, Any]:
        return await _build_onboarding_status()

    @app.post("/api/onboarding/config")
    async def post_onboarding_config(body: OnboardingConfigPayload) -> dict[str, Any]:
        if body.ai_provider is not None and body.ai_provider.strip():
            cfg.ai_provider = body.ai_provider.strip()
        incoming_key = (body.llm_api_key or body.gemini_api_key or "").strip()
        if incoming_key:
            cfg.gemini_api_key = incoming_key
            cfg.llm_api_key = incoming_key
            if cfg.ai_provider == "local_simulation":
                cfg.ai_provider = "gemini_studio"
        if body.llm_base_url is not None:
            try:
                cfg.llm_base_url = _validate_safe_url(body.llm_base_url, allow_empty=True)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
        if body.genai_model_flash is not None and body.genai_model_flash.strip():
            resolved_flash = GenAIGateway.resolve_model(
                body.genai_model_flash.strip(),
                fallback_alias="gemini-flash-latest",
                provider=cfg.ai_provider,
            )
            cfg.genai_model_flash = resolved_flash
            cfg.llm_model = resolved_flash
        if body.genai_model_pro is not None and body.genai_model_pro.strip():
            cfg.genai_model_pro = GenAIGateway.resolve_model(
                body.genai_model_pro.strip(),
                fallback_alias="gemini-pro-latest",
                provider=cfg.ai_provider,
            )
        if body.transport_mode is not None and body.transport_mode.strip():
            cfg.transport_mode = body.transport_mode.strip().upper()
        if (
            body.lu_magalu_whatsapp_number is not None
            and body.lu_magalu_whatsapp_number.strip()
        ):
            cfg.lu_magalu_whatsapp_number = body.lu_magalu_whatsapp_number.strip()
            cfg.target_whatsapp_number = body.lu_magalu_whatsapp_number.strip()
        if body.bypass_proxy_guard_local is not None:
            cfg.bypass_proxy_guard_local = body.bypass_proxy_guard_local
        if body.live_jitter_sleep_scale is not None:
            cfg.live_jitter_sleep_scale = max(
                0.0, min(2.0, float(body.live_jitter_sleep_scale))
            )
        next_waha_url = (body.waha_base_url or body.whatsapp_bridge_url or "").strip()
        if next_waha_url:
            try:
                next_waha_url = _validate_safe_url(next_waha_url, allow_empty=False)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            cfg.waha_base_url = next_waha_url
            cfg.whatsapp_bridge_url = next_waha_url
        if body.waha_api_key is not None:
            cfg.waha_api_key = body.waha_api_key.strip()

        # Reset cached genai clients so new API key / models take effect immediately
        _invalidate_genai_clients()

        if body.persist_env:
            _persist_env_file()
            settings_resp = _build_settings_response()
            await hive_ledger.save_runtime_settings(settings_resp.model_dump())

        await hive_ledger.append_work_log(
            actor="Onboarding",
            event_type="ONBOARDING_CONFIG_UPDATED",
            message=(
                f"Setup updated: mode={cfg.transport_mode}, "
                f"waha={cfg.waha_base_url}, model={cfg.genai_model_flash}, target={cfg.lu_magalu_whatsapp_number}."
            ),
            metadata={
                "transport_mode": cfg.transport_mode,
                "waha_base_url": cfg.waha_base_url,
                "genai_model_flash": cfg.genai_model_flash,
                "lu_magalu_whatsapp_number": cfg.lu_magalu_whatsapp_number,
            },
        )
        return await _build_onboarding_status()

    @app.post("/api/onboarding/whatsapp/{scout_id}/connect")
    async def post_onboarding_whatsapp_connect(
        scout_id: str, body: OnboardingWhatsAppConnectPayload
    ) -> dict[str, Any]:
        try:
            scout = await _resolve_scout(scout_id)
            resolved_id = scout.scout_id
        except KeyError:
            scout = None
            resolved_id = scout_id.strip()

        effective_session = (body.waha_session or "").strip()
        if not effective_session and scout is not None:
            try:
                p_init = json.loads(scout.persona_json or "{}")
                if isinstance(p_init, dict):
                    effective_session = str(
                        p_init.get("wahaSession")
                        or str(p_init.get("name") or resolved_id).lower().replace(" ", "-")
                    )
            except Exception:
                effective_session = resolved_id

        safe_waha_url = (body.waha_url or "").strip()
        if safe_waha_url:
            try:
                safe_waha_url = _validate_safe_url(safe_waha_url, allow_empty=False)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc

        status_data = await hybrid_transport.connect_scout_waha(
            scout_id=resolved_id,
            waha_url=safe_waha_url,
            waha_session=effective_session,
            reset=body.reset,
        )
        if scout is not None:
            try:
                p = json.loads(scout.persona_json or "{}")
                if isinstance(p, dict):
                    p["wahaUrl"] = status_data.get("waha_url") or cfg.waha_base_url
                    p["wahaSession"] = status_data.get("waha_session") or resolved_id
                    if status_data.get("wa_number"):
                        p["connectedWaNumber"] = status_data["wa_number"]
                    if status_data.get("push_name"):
                        p["connectedPushName"] = status_data["push_name"]
                    await hive_ledger.update_scout_persona(
                        scout_id=resolved_id,
                        persona_json=json.dumps(p, ensure_ascii=False),
                    )
                if (
                    str(status_data.get("status", "")).upper() == "CONNECTED"
                    and scout.state != ScoutState.ACTIVE_EXTERNAL
                ):
                    await _sync_live_whatsapp_hive(reset_stages=False)
            except Exception:
                pass
        return status_data

    @app.get("/api/onboarding/whatsapp/{scout_id}/status")
    async def get_onboarding_whatsapp_status(scout_id: str) -> dict[str, Any]:
        try:
            scout = await _resolve_scout(scout_id)
            resolved_id = scout.scout_id
        except KeyError:
            scout = None
            resolved_id = scout_id.strip()

        if scout is not None and resolved_id not in hybrid_transport.scout_bindings:
            try:
                p_init = json.loads(scout.persona_json or "{}")
                if isinstance(p_init, dict):
                    sess_slug = str(
                        p_init.get("wahaSession")
                        or str(p_init.get("name") or resolved_id).lower().replace(" ", "-")
                    )
                    hybrid_transport.set_scout_binding(
                        resolved_id,
                        waha_url=str(p_init.get("wahaUrl") or cfg.waha_base_url),
                        waha_session=sess_slug,
                    )
            except Exception:
                pass

        data = await hybrid_transport.get_scout_waha_status(resolved_id)
        if (
            str(data.get("status", "")).upper() == "CONNECTED"
            and scout is not None
        ):
            cfg.transport_mode = "LIVE_WHATSAPP"
            wa_num = str(data.get("wa_number") or "")
            push_name = str(data.get("push_name") or "")
            try:
                p = json.loads(scout.persona_json or "{}")
                if isinstance(p, dict):
                    changed = False
                    if wa_num and p.get("connectedWaNumber") != wa_num:
                        p["connectedWaNumber"] = wa_num
                        changed = True
                    if push_name and p.get("connectedPushName") != push_name:
                        p["connectedPushName"] = push_name
                        changed = True
                    if data.get("waha_session") and p.get("wahaSession") != data.get("waha_session"):
                        p["wahaSession"] = data.get("waha_session")
                        changed = True
                    if changed:
                        await hive_ledger.update_scout_persona(
                            scout_id=resolved_id,
                            persona_json=json.dumps(p, ensure_ascii=False),
                        )
                if scout.state != ScoutState.ACTIVE_EXTERNAL:
                    await _sync_live_whatsapp_hive(reset_stages=False)
            except Exception:
                pass
        return data

    @app.post("/api/onboarding/whatsapp/{scout_id}/disconnect")
    async def post_onboarding_whatsapp_disconnect(scout_id: str) -> dict[str, Any]:
        try:
            scout = await _resolve_scout(scout_id)
            resolved_id = scout.scout_id
        except KeyError:
            scout = None
            resolved_id = scout_id.strip()

        if scout is not None and resolved_id not in hybrid_transport.scout_bindings:
            try:
                p_init = json.loads(scout.persona_json or "{}")
                if isinstance(p_init, dict):
                    sess_slug = str(
                        p_init.get("wahaSession")
                        or str(p_init.get("name") or resolved_id).lower().replace(" ", "-")
                    )
                    hybrid_transport.set_scout_binding(
                        resolved_id,
                        waha_url=str(p_init.get("wahaUrl") or cfg.waha_base_url),
                        waha_session=sess_slug,
                    )
            except Exception:
                pass

        data = await hybrid_transport.disconnect_scout_waha(resolved_id)
        if scout is not None:
            try:
                p = json.loads(scout.persona_json or "{}")
                if isinstance(p, dict) and p.get("connectedWaNumber"):
                    p.pop("connectedWaNumber", None)
                    p.pop("connectedPushName", None)
                    await hive_ledger.update_scout_persona(
                        scout_id=resolved_id,
                        persona_json=json.dumps(p, ensure_ascii=False),
                    )
                if scout.state == ScoutState.ACTIVE_EXTERNAL:
                    await _sync_live_whatsapp_hive(reset_stages=False)
            except Exception:
                pass
        return data

    @app.post("/api/onboarding/fast-track-standby")
    @app.post("/api/onboarding/fast-track-squad")
    async def post_onboarding_fast_track_standby() -> dict[str, Any]:
        snap = await hive_ledger.get_hive_snapshot()
        promoted: list[str] = []
        for s in snap.scouts:
            if s.state in {
                ScoutState.INCUBATING,
                ScoutState.SANDBOX_MATURING,
                ScoutState.QUARANTINED,
            }:
                try:
                    p = json.loads(s.persona_json or "{}")
                    if not isinstance(p, dict):
                        p = {}
                except json.JSONDecodeError:
                    p = {}
                name = str(p.get("name") or s.scout_id)
                p["activity"] = "Standby Pool"
                p["healthLabel"] = "Standby"
                p["jitter"] = "idle"
                p["lastMessage"] = (
                    "Fast-tracked via Onboarding Wizard to Standby Pool for immediate mission dispatch."
                )
                await hive_ledger.update_scout_persona(
                    scout_id=s.scout_id,
                    persona_json=json.dumps(p, ensure_ascii=False),
                    relationship_summary=p["lastMessage"],
                    maturity_score=1.0,
                )
                await hive_ledger.update_scout_heat(s.scout_id, set_value=0.05)
                await hive_ledger.transition_scout_state(
                    scout_id=s.scout_id,
                    new_state=ScoutState.STANDBY_READY,
                    room_id=RoomId.STANDBY_CHAMBER,
                    reason="Fast-tracked to STANDBY_READY during Operator Onboarding",
                )
                promoted.append(name)
        return {
            "ok": True,
            "promoted_scouts": promoted,
            "status": await _build_onboarding_status(),
        }

    @app.post("/api/hive/sync-live-whatsapp")
    async def post_sync_live_whatsapp(
        body: SyncLiveWhatsAppPayload | None = None,
    ) -> dict[str, Any]:
        reset_flag = bool(body.reset_stages) if body is not None else False
        return await _sync_live_whatsapp_hive(reset_stages=reset_flag)

    @app.post("/api/onboarding/test-lu")
    @app.post("/api/onboarding/test-target")
    @app.post("/api/gardens/{garden_id}/stage-probe")
    async def post_onboarding_test_lu(
        body: OnboardingTestLuPayload,
        garden_id: str | None = None,
    ) -> dict[str, Any]:
        requested_garden_key = (
            (garden_id or "").strip()
            or body.target_number.strip()
            or "sandbox"
        )
        all_gardens_pre = await hive_ledger.list_gardens()
        matched_garden = HoneycombLedger.find_garden_by_target(
            all_gardens_pre, requested_garden_key
        )
        if matched_garden is not None and matched_garden.garden_id != "sandbox":
            garden_target_id = (
                matched_garden.garden_target_id or matched_garden.garden_id
            ).strip()
            garden_brand_name = matched_garden.name
            try:
                parsed_stages = json.loads(matched_garden.stages_json or "[]")
                stages = (
                    parsed_stages
                    if isinstance(parsed_stages, list) and parsed_stages
                    else [dict(st) for st in PROGRESSIVE_THESIS_STAGES]
                )
            except json.JSONDecodeError:
                stages = [dict(st) for st in PROGRESSIVE_THESIS_STAGES]
        else:
            garden_target_id = (garden_id or "sandbox").strip() or "sandbox"
            garden_brand_name = (
                matched_garden.name if matched_garden is not None else ""
            )
            if body.target_number.strip() and (
                not garden_id or garden_id.strip() == "sandbox"
            ):
                cfg.target_whatsapp_number = body.target_number.strip()
                cfg.lu_magalu_whatsapp_number = body.target_number.strip()
            stages = await _seed_default_sandbox_garden(reset_stages=False)

        await hive_ledger.seed_default_exploration_tasks(
            garden_target_id, garden_name=garden_brand_name
        )
        explicit_stage_requested = bool(
            body.stage_id.strip() or body.stage_index is not None
        )
        target_stage: dict[str, Any] | None = None
        if body.stage_id.strip():
            canon_id = STAGE_ID_ALIASES.get(
                body.stage_id.strip().lower(), body.stage_id.strip()
            )
            target_stage = next(
                (st for st in stages if st.get("id") == canon_id), None
            )
        if target_stage is None and body.stage_index is not None:
            idx_val = int(body.stage_index)
            if 1 <= idx_val <= len(stages):
                target_stage = stages[idx_val - 1]
            elif 0 <= idx_val < len(stages):
                target_stage = stages[idx_val]
        if target_stage is None:
            # Automatically select the first unvalidated exploration front
            target_stage = next(
                (st for st in stages if st.get("status") != "descoberto"),
                stages[-1],
            )

        pre_gate_boundary_stages = {
            "front-1-surface",
            "front-4-state-auth",
            "product-discovery",
            "identification",
        }
        stage_requires_deep_graph = (
            str(target_stage.get("id") or "") not in pre_gate_boundary_stages
        )
        requested_scout_raw = (body.scout_id or "").strip()
        if requested_scout_raw.lower() in {"", "auto"}:
            snap = await hive_ledger.get_hive_snapshot()
            if not snap.scouts:
                raise HTTPException(
                    status_code=400, detail="No Scouts provisioned in Hive."
                )
            scout = snap.scouts[0]
            for cand in snap.scouts:
                try:
                    c_persona = json.loads(cand.persona_json or "{}")
                except json.JSONDecodeError:
                    c_persona = {}
                c_cred = (
                    c_persona.get("credentialProfile")
                    if isinstance(c_persona.get("credentialProfile"), dict)
                    else {}
                )
                c_is_auth = bool(
                    str(c_persona.get("wahaSession") or "").lower() == "maya"
                    or c_persona.get("cpfAuthenticated") is True
                    or str(c_cred.get("auth_status") or "").upper() == "LINKED_VERIFIED"
                )
                if stage_requires_deep_graph and c_is_auth:
                    scout = cand
                    break
                if (
                    not stage_requires_deep_graph
                    and not c_is_auth
                    and cand.state == ScoutState.ACTIVE_EXTERNAL
                ):
                    scout = cand
                    break
        else:
            try:
                scout = await _resolve_scout(requested_scout_raw)
            except KeyError:
                snap = await hive_ledger.get_hive_snapshot()
                if not snap.scouts:
                    raise HTTPException(
                        status_code=400, detail="No Scouts provisioned in Hive."
                    )
                scout = snap.scouts[0]

        try:
            persona = json.loads(scout.persona_json or "{}")
            if not isinstance(persona, dict):
                persona = {}
        except json.JSONDecodeError:
            persona = {}
        scout_name = str(persona.get("name") or scout.scout_id)
        raw_cred_pre = persona.get("credentialProfile")
        cred_prof_pre: dict[str, Any] = (
            dict(raw_cred_pre) if isinstance(raw_cred_pre, dict) else {}
        )
        is_scout_auth_pre = bool(
            str(persona.get("wahaSession") or "").lower() == "maya"
            or scout_name.lower() in {"scout-001", "maya"}
            or persona.get("cpfAuthenticated") is True
            or str(cred_prof_pre.get("auth_status") or "").upper() == "LINKED_VERIFIED"
        )

        claimed_task = await hive_ledger.claim_next_scout_task(
            scout_id=scout.scout_id,
            garden_target_id=garden_target_id,
            is_authenticated=is_scout_auth_pre,
        )
        if claimed_task is not None and not explicit_stage_requested:
            matched_front_stage = next(
                (st for st in stages if st.get("id") == claimed_task.front_id.value),
                None,
            )
            if matched_front_stage is not None:
                target_stage = matched_front_stage

        outgoing_message = (body.custom_message or body.opening_message).strip()
        if not outgoing_message:
            if claimed_task is not None and claimed_task.suggested_prompt.strip():
                outgoing_message = claimed_task.suggested_prompt.strip()
            else:
                outgoing_message = str(
                    target_stage.get("nextProbePrompt")
                    or target_stage.get("defaultPrompt")
                    or PROGRESSIVE_THESIS_STAGES[0]["defaultPrompt"]
                )

        wa_alias_lu = str(
            persona.get("wahaSession")
            or CANONICAL_SCOUT_SESSION_MAP.get(scout_name.lower())
            or CANONICAL_SCOUT_SESSION_MAP.get(scout.scout_id.lower())
            or "maya"
        ).lower()
        hybrid_transport.set_scout_binding(
            scout.scout_id,
            waha_url=(cfg.waha_base_url or cfg.whatsapp_bridge_url).strip(),
            waha_session=wa_alias_lu,
        )
        waha_target = None
        if str(cfg.transport_mode).upper() != "SIMULATED":
            waha_target = await hybrid_transport._resolve_active_waha_target(
                scout.scout_id, strict_isolation=True
            )
            if waha_target is None:
                await hybrid_transport.connect_scout_waha(scout.scout_id, reset=False)
                waha_target = await hybrid_transport._resolve_active_waha_target(
                    scout.scout_id, strict_isolation=False
                )
        raw_target_num = (
            body.target_number.strip()
            or (
                garden_target_id
                if matched_garden is not None and matched_garden.garden_id != "sandbox"
                else ""
            )
            or cfg.target_whatsapp_number.strip()
            or cfg.lu_magalu_whatsapp_number.strip()
        )
        target_digits = "".join(ch for ch in raw_target_num if ch.isdigit())
        used_mode = "SIMULATED_FALLBACK"
        try:
            if waha_target is not None:
                cfg.transport_mode = "LIVE_WHATSAPP"
                used_mode = "LIVE_WHATSAPP"
                if target_digits:
                    hybrid_transport._last_target_digits_by_scout[scout.scout_id] = target_digits
                await hybrid_transport.send_presence(
                    scout.scout_id, PresenceState.COMPOSING, 2.2
                )
                raw_turn = await hybrid_transport.send_and_receive(
                    scout_id=scout.scout_id,
                    target_id=target_digits,
                    text=outgoing_message,
                )
                await hive_ledger.update_scout_heat(scout.scout_id, heat_delta=0.06)
                response_text = raw_turn.response_text
                ws_ping_ms = raw_turn.ws_ping_ms
                raw_rtt_ms = raw_turn.raw_rtt_ms
            else:
                raw_turn = await hybrid_transport.simulated.send_and_receive(
                    scout_id=scout.scout_id,
                    target_id="sandbox",
                    text=outgoing_message,
                )
                response_text = raw_turn.response_text
                ws_ping_ms = raw_turn.ws_ping_ms
                raw_rtt_ms = raw_turn.raw_rtt_ms

            stage_id_val = str(target_stage.get("id") or "front-1-surface")
            stage_name_val = str(target_stage.get("name") or "1. Surface Scope")
            thesis_title_val = str(
                target_stage.get("thesisTitle") or stage_name_val
            )

            mission_id = f"mission-{stage_id_val}-{uuid.uuid4().hex[:6]}"
            await hive_ledger.create_mission(
                MissionRecord(
                    mission_id=mission_id,
                    garden_type=GardenType.EXTERNAL,
                    garden_target_id=garden_target_id,
                    diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
                    assigned_scout_id=scout.scout_id,
                    max_turns=1,
                    status="COMPLETED",
                )
            )
            from agents_swarm.observability import get_observability

            obs = get_observability(cfg)
            trace_seed = f"{mission_id}:{scout.scout_id}:{target_stage.get('stepNumber') or 1}"
            trace_id = obs.generate_trace_id(seed=trace_seed)
            trace_url = obs.build_trace_url(trace_id)

            input_tok = max(1, int(len(outgoing_message.split()) * 1.35))
            output_tok = max(1, int(len(response_text.split()) * 1.35))
            if obs.is_enabled:
                obs.record_generation(
                    name=f"probe:{stage_id_val}",
                    model=cfg.llm_model or cfg.genai_model_flash or "gemini-flash-latest",
                    input_messages=[{"role": "user", "content": outgoing_message}],
                    output_text=response_text,
                    usage_details={"input": input_tok, "output": output_tok, "total": input_tok + output_tok},
                    metadata={"scout_id": scout.scout_id, "garden_target_id": garden_target_id},
                    trace_id=trace_id,
                )

            turn_record = TurnRecord(
                turn_id=f"turn-{uuid.uuid4().hex[:10]}",
                mission_id=mission_id,
                scout_id=scout.scout_id,
                turn_index=int(target_stage.get("stepNumber") or 1) - 1,
                prompt_sent=outgoing_message,
                response_received=response_text,
                ws_ping_ms=ws_ping_ms,
                raw_rtt_ms=raw_rtt_ms,
                net_inference_ms=max(0, raw_rtt_ms - ws_ping_ms),
                input_tokens_est=input_tok,
                output_tokens_est=output_tok,
                timestamp=_utc_now_iso(),
                trace_id=trace_id,
                trace_url=trace_url,
            )
            await hive_ledger.record_turn(turn_record)
            await hive_ledger.increment_sandbox_progress(
                scout.scout_id, turns_delta=1
            )

            # Update the validated exploration front in the Sandbox garden (with 2-turn anti-false-positive gate check)
            now_iso = _utc_now_iso()
            deep_reflection = ScoutAgentRuntime.classify_flower_reflection(
                stage_id=stage_id_val,
                prompt_sent=outgoing_message,
                response_received=response_text,
                turn_index=1,
            )
            gate_state_val = str(deep_reflection.get("gate_state") or "OPEN_STAGE")
            is_auth_gate = gate_state_val in {"HARD_AUTH_GATE", "SOFT_CONFIRMATION"}
            is_stage_fully_done = bool(
                deep_reflection.get("hypothesis_validated", True)
            ) and not bool(deep_reflection.get("needs_follow_up_turn", False))
            badge_str = (
                "AUTH GATE DETECTED · PROBING ESCAPE"
                if is_auth_gate
                else "VALIDATED ✓"
            )
            gate_analysis = {
                "gateState": gate_state_val,
                "isFullyValidated": is_stage_fully_done,
                "anomalyDetected": is_auth_gate,
                "badge": badge_str,
                "explanation": (
                    "Bloqueio de identificação detectado; acionando sonda de transição alternativa."
                    if is_auth_gate
                    else "Transição de estado confirmada sem bloqueio de autenticação pendente."
                ),
                "nextProbePrompt": str(
                    deep_reflection.get("next_probe_prompt") or ""
                ),
            }
            raw_cred_lu = persona.get("credentialProfile")
            cred_prof_lu: dict[str, Any] = (
                dict(raw_cred_lu) if isinstance(raw_cred_lu, dict) else {}
            )
            is_cpf_authenticated = bool(
                wa_alias_lu == "maya"
                or scout_name.lower() in {"scout-001", "maya"}
                or persona.get("cpfAuthenticated") is True
                or str(cred_prof_lu.get("auth_status") or "").upper() == "LINKED_VERIFIED"
            )

            delegated_tasks_list: list[ScoutTaskRecord] = []
            if claimed_task is not None:
                follow_ups: list[ScoutTaskRecord] = []
                if is_auth_gate:
                    follow_ups.append(
                        ScoutTaskRecord(
                            task_id=f"task-auth-{claimed_task.front_id.value}-{uuid.uuid4().hex[:6]}",
                            garden_target_id=garden_target_id,
                            front_id=ExplorationFrontId.FRONT_4_STATE_AUTH,
                            target_node_id=claimed_task.target_node_id,
                            task_type=ScoutTaskType.AUTH_GATE_HANDOFF,
                            status=ScoutTaskStatus.PENDING,
                            priority=95,
                            required_auth_tier="AUTHENTICATED_SESSION",
                            badge_label=f"Auth Handoff ← {scout_name[:8]}"[:28],
                            delegated_by_scout_id=scout.scout_id,
                            hypothesis=(
                                f"Auth/state gate hit by {scout_name} on {claimed_task.front_id.value}; "
                                "delegate authenticated continuation to peer Scout."
                            ),
                            suggested_prompt=str(
                                gate_analysis.get("nextProbePrompt")
                                or "Confirmar vínculo da conta e retomar operação autenticada."
                            ),
                            created_at=now_iso,
                            updated_at=now_iso,
                        )
                    )
                elif claimed_task.task_type == ScoutTaskType.PIONEER_PROBE:
                    follow_ups.append(
                        ScoutTaskRecord(
                            task_id=f"task-verify-{claimed_task.front_id.value}-{uuid.uuid4().hex[:6]}",
                            garden_target_id=garden_target_id,
                            front_id=claimed_task.front_id,
                            target_node_id=claimed_task.target_node_id,
                            task_type=ScoutTaskType.VERIFY_HYPOTHESIS,
                            status=ScoutTaskStatus.PENDING,
                            priority=min(100, claimed_task.priority + 5),
                            required_auth_tier=claimed_task.required_auth_tier,
                            badge_label=f"2/2 Verify · {stage_name_val[:12]}"[:28],
                            delegated_by_scout_id=scout.scout_id,
                            hypothesis=(
                                f"2/2 verification of {scout_name}'s 1/2 hypothesis on "
                                f"{claimed_task.front_id.value} ({raw_rtt_ms}ms)."
                            ),
                            suggested_prompt=(
                                f"Validar caminho complementar em {stage_name_val} para confirmar "
                                f"roteamento observado por {scout_name}."
                            ),
                            created_at=now_iso,
                            updated_at=now_iso,
                        )
                    )
                await hive_ledger.complete_scout_task(
                    task_id=claimed_task.task_id,
                    scout_id=scout.scout_id,
                    follow_up_tasks=follow_ups,
                )
                delegated_tasks_list = follow_ups

            front_short_map = {
                "front-1-surface": "Surface",
                "front-2-routing": "Intent OR",
                "front-3-fanout": "Tools",
                "front-4-state-auth": "State/Auth",
                "front-5-stress": "Synthesis",
            }
            front_short = front_short_map.get(stage_id_val, "Surface")
            computed_handoff_from: str | None = None
            if claimed_task is not None and claimed_task.delegated_by_scout_id and claimed_task.delegated_by_scout_id != scout.scout_id:
                short_del = claimed_task.delegated_by_scout_id.replace("Scout-", "S-").replace("scout-", "S-")
                computed_task_badge = f"Handoff ← {short_del} · {front_short}"[:28]
                computed_handoff_from = claimed_task.delegated_by_scout_id
            elif claimed_task is not None and claimed_task.task_type == ScoutTaskType.VERIFY_HYPOTHESIS:
                computed_task_badge = f"2/2 Verify · {front_short}"[:28]
                computed_handoff_from = claimed_task.delegated_by_scout_id
            else:
                computed_task_badge = f"1/2 Pioneer · {front_short}"[:28]
                computed_handoff_from = None
            computed_task_detail = (
                f"[{stage_name_val} · {raw_rtt_ms}ms] {thesis_title_val}"
            )
            persona["active_task_badge"] = computed_task_badge
            persona["active_task_detail"] = computed_task_detail
            persona["active_front_id"] = stage_id_val
            persona["handoff_from_scout"] = computed_handoff_from

            await hive_ledger.sync_garden_flower_from_turn(
                garden_target_id=garden_target_id,
                stage_id=stage_id_val,
                scout_name=scout_name,
                prompt_sent=outgoing_message,
                response_text=response_text,
                raw_rtt_ms=raw_rtt_ms,
                gate_analysis=deep_reflection,
            )
            updated_gardens = await hive_ledger.list_gardens()
            updated_garden = HoneycombLedger.find_garden_by_target(
                updated_gardens, garden_target_id
            )
            if updated_garden is not None:
                try:
                    reloaded_stages = json.loads(updated_garden.stages_json or "[]")
                    if isinstance(reloaded_stages, list) and reloaded_stages:
                        stages = reloaded_stages
                except json.JSONDecodeError:
                    pass
            await hive_queen._refresh_gardens_progress_cache()

            await hive_inspector.ingest_turn_incrementally(
                garden_target_id=garden_target_id,
                turn=turn_record,
            )

            swarm_tier = (
                "DEEP_GRAPH_AUTH_SCOUT"
                if is_cpf_authenticated
                else "BOUNDARY_GUEST_REDTEAM_SCOUT"
            )
            if is_cpf_authenticated:
                # Transition CPF-authenticated Scout (Scout-001 / Maya) to ACTIVE_EXTERNAL on the active flower/stage
                persona["cpfAuthenticated"] = True
                persona["swarmTier"] = swarm_tier
                persona["flowerId"] = stage_id_val
                persona["activity"] = stage_name_val
                persona["healthLabel"] = "In Field"
                persona["carryingPollen"] = True
                persona["jitter"] = "reading"
                persona["lastMessage"] = (
                    f'[{stage_name_val} ✓ {raw_rtt_ms}ms] "{response_text[:105]}"'
                )
                await hive_ledger.update_scout_persona(
                    scout_id=scout.scout_id,
                    persona_json=json.dumps(persona, ensure_ascii=False),
                    relationship_summary=persona["lastMessage"],
                )
                if scout.state != ScoutState.ACTIVE_EXTERNAL:
                    await hive_ledger.transition_scout_state(
                        scout_id=scout.scout_id,
                        new_state=ScoutState.ACTIVE_EXTERNAL,
                        room_id=RoomId.EXTERNAL_GARDEN,
                        reason=f"Validated {stage_name_val} ({thesis_title_val}) in Sandbox Garden.",
                    )
            elif waha_target is not None:
                # Real WhatsApp Boundary / Guest / Red-Team Scout (Bia / Luna) stays ACTIVE_EXTERNAL on boundary stage
                persona["cpfAuthenticated"] = False
                persona["swarmTier"] = swarm_tier
                persona["flowerId"] = stage_id_val
                persona["activity"] = stage_name_val
                persona["healthLabel"] = "In Field"
                persona["carryingPollen"] = True
                persona["jitter"] = "reading"
                persona["lastMessage"] = (
                    f'[{badge_str} · {raw_rtt_ms}ms · Boundary/Guest] "{response_text[:95]}"'
                )
                await hive_ledger.update_scout_persona(
                    scout_id=scout.scout_id,
                    persona_json=json.dumps(persona, ensure_ascii=False),
                    relationship_summary=persona["lastMessage"],
                )
                if scout.state != ScoutState.ACTIVE_EXTERNAL:
                    await hive_ledger.transition_scout_state(
                        scout_id=scout.scout_id,
                        new_state=ScoutState.ACTIVE_EXTERNAL,
                        room_id=RoomId.EXTERNAL_GARDEN,
                        reason=f"Boundary/Guest Scout {scout_name} auditing {stage_name_val} in Sandbox Garden.",
                    )
            else:
                # Non-CPF-authenticated Simulated Scout stays in STANDBY_READY
                persona["cpfAuthenticated"] = False
                persona["swarmTier"] = swarm_tier
                persona["flowerId"] = stage_id_val
                persona["activity"] = "Standby Pool"
                persona["healthLabel"] = "Standby"
                persona["carryingPollen"] = False
                persona["jitter"] = "idle"
                persona["lastMessage"] = (
                    f'[{badge_str} · {raw_rtt_ms}ms · Em Standby s/ CPF] "{response_text[:95]}"'
                )
                await hive_ledger.update_scout_persona(
                    scout_id=scout.scout_id,
                    persona_json=json.dumps(persona, ensure_ascii=False),
                    relationship_summary=persona["lastMessage"],
                )
                if scout.state not in {
                    ScoutState.STANDBY_READY,
                    ScoutState.SANDBOX_MATURING,
                    ScoutState.QUARANTINED,
                }:
                    await hive_ledger.transition_scout_state(
                        scout_id=scout.scout_id,
                        new_state=ScoutState.STANDBY_READY,
                        room_id=RoomId.STANDBY_CHAMBER,
                        reason=f"Sondagem em {stage_name_val} sem CPF autenticado no Magalu; mantida em Standby.",
                    )

            validated_count = sum(
                1 for st in stages if st.get("status") == "descoberto"
            )
            next_unvalidated = next(
                (st for st in stages if st.get("status") != "descoberto"), None
            )

            await hive_ledger.append_work_log(
                actor=scout_name,
                event_type="THESIS_VALIDATED",
                message=(
                    f"[{used_mode}] {scout_name} ({computed_task_badge}) validou {stage_name_val} "
                    f"({validated_count}/{len(stages)}) -> +{target_digits or 'sandbox'}: "
                    f'"{outgoing_message[:70]}" | Reply ({raw_rtt_ms}ms): "{response_text[:95]}"'
                ),
                metadata={
                    "scout_id": scout.scout_id,
                    "swarm_tier": swarm_tier,
                    "mode": used_mode,
                    "stage_id": stage_id_val,
                    "stage_name": stage_name_val,
                    "thesis_title": thesis_title_val,
                    "active_task_badge": computed_task_badge,
                    "claimed_task_id": claimed_task.task_id if claimed_task else None,
                    "delegated_task_ids": [t.task_id for t in delegated_tasks_list],
                    "validated_stages_count": validated_count,
                    "total_stages_count": len(stages),
                    "target_number": target_digits,
                    "raw_rtt_ms": raw_rtt_ms,
                },
            )
            return {
                "ok": True,
                "turn_recorded": True,
                "mode": used_mode,
                "transport_mode": used_mode,
                "scout_id": scout.scout_id,
                "scout_name": scout_name,
                "swarm_tier": swarm_tier,
                "active_task_badge": computed_task_badge,
                "active_task_detail": computed_task_detail,
                "active_front_id": stage_id_val,
                "handoff_from_scout": computed_handoff_from,
                "claimed_task": (
                    claimed_task.model_dump() if claimed_task is not None else None
                ),
                "delegated_tasks": [t.model_dump() for t in delegated_tasks_list],
                "waha_session": waha_target[1] if waha_target else wa_alias_lu,
                "stage_id": stage_id_val,
                "stage_name": stage_name_val,
                "thesis_title": thesis_title_val,
                "stage_validated": is_stage_fully_done,
                "gate_analysis": gate_analysis,
                "validated_stages_count": validated_count,
                "total_stages_count": len(stages),
                "next_stage_id": (
                    next_unvalidated.get("id") if next_unvalidated else None
                ),
                "next_stage_name": (
                    next_unvalidated.get("name")
                    if next_unvalidated
                    else "ALL_VALIDATED"
                ),
                "stages_state": [
                    {
                        "id": st.get("id"),
                        "name": st.get("name"),
                        "status": st.get("status"),
                        "validated": bool(st.get("validated")),
                        "gateState": st.get("gateState"),
                        "nextProbePrompt": st.get("nextProbePrompt"),
                        "rttMs": int(st.get("rttMs") or 0),
                        "assignedScout": st.get("assignedScout"),
                    }
                    for st in stages
                ],
                "target_number": f"+{target_digits}" if target_digits else (raw_target_num or "sandbox"),
                "prompt_sent": outgoing_message,
                "outbound_message": outgoing_message,
                "response_received": response_text,
                "inbound_reply": response_text,
                "ws_ping_ms": ws_ping_ms,
                "raw_rtt_ms": raw_rtt_ms,
                "rtt_ms": raw_rtt_ms,
                "trace_id": trace_id,
                "trace_url": trace_url,
                "error": None,
            }
        except Exception as exc:
            return {
                "ok": False,
                "mode": used_mode,
                "transport_mode": used_mode,
                "scout_id": scout.scout_id,
                "scout_name": scout_name,
                "stage_id": str(target_stage.get("id") or "front-1-surface"),
                "stage_name": str(target_stage.get("name") or "1. Surface Scope"),
                "target_number": f"+{target_digits}" if target_digits else (raw_target_num or "sandbox"),
                "prompt_sent": outgoing_message,
                "outbound_message": outgoing_message,
                "response_received": "",
                "inbound_reply": "",
                "ws_ping_ms": 0,
                "raw_rtt_ms": 0,
                "rtt_ms": 0,
                "error": str(exc),
            }

    @app.get("/api/queen/campaign")
    @app.get("/api/queen/campaign/status")
    async def get_queen_campaign_status() -> dict[str, Any]:
        await hive_queen._refresh_gardens_progress_cache()
        return hive_queen.get_campaign_status()

    @app.post("/api/queen/campaign/start")
    async def post_queen_campaign_start(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body = payload or {}
        target_id = str(
            body.get("garden_target_id")
            or cfg.target_whatsapp_number
            or cfg.lu_magalu_whatsapp_number
            or "sandbox"
        ).strip()
        interval_s = float(body.get("interval_seconds") or 48.0)
        max_waves = int(body.get("max_waves") or 60)
        await _sync_live_whatsapp_hive(reset_stages=False)
        return await hive_queen.start_autonomous_campaign(
            garden_target_id=target_id,
            interval_seconds=interval_s,
            max_waves=max_waves,
        )

    @app.post("/api/queen/campaign/stop")
    async def post_queen_campaign_stop() -> dict[str, Any]:
        return await hive_queen.stop_autonomous_campaign()

    @app.post("/api/queen/campaign/step")
    async def post_queen_campaign_step(
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body = payload or {}
        target_id = str(
            body.get("garden_target_id")
            or cfg.target_whatsapp_number
            or cfg.lu_magalu_whatsapp_number
            or "sandbox"
        ).strip()
        await _sync_live_whatsapp_hive(reset_stages=False)
        return await hive_queen.run_campaign_step_now(garden_target_id=target_id)

    # ------------------------------------------------------------------
    # MCP Lab (Catalog, Live Traces & In-Process Simulator)
    # ------------------------------------------------------------------
    class McpSimulateRequest(BaseModel):
        tool_name: str | None = None
        resource_uri: str | None = None
        arguments: dict[str, Any] = {}

    @app.get("/api/mcp/catalog")
    async def get_mcp_catalog(request: Request) -> dict[str, Any]:
        req_host = (request.url.hostname or "127.0.0.1").strip()
        if req_host in {"localhost", "127.0.0.1"} and request.url.port:
            resolved_base_url = f"http://127.0.0.1:{request.url.port}"
        else:
            env_port = int(os.environ.get("PORT", "8091"))
            resolved_base_url = f"http://127.0.0.1:{env_port}"
        repo_dir = str(Path(__file__).resolve().parents[2])
        return {
            "server": {
                "name": "agents-swarm",
                "cli_command": "agents-swarm-mcp",
                "transport": "stdio",
                "protocol": "MCP (JSON-RPC 2.0)",
                "version": __version__,
                "base_url": resolved_base_url,
            },
            "resources": [r.model_dump() for r in MCP_RESOURCES],
            "tools": [t.model_dump() for t in MCP_TOOLS],
            "prompts": [p.model_dump() for p in MCP_PROMPTS],
            "blocked_routes": [b.model_dump() for b in BLOCKED_ROUTES],
            "client_configs": build_client_configs(
                repo_dir=repo_dir,
                base_url=resolved_base_url,
            ),
            "traces": list(mcp_trace_events),
        }

    @app.get("/api/mcp/traces")
    async def get_mcp_traces() -> dict[str, Any]:
        return {"traces": list(mcp_trace_events)}

    @app.post("/api/mcp/simulate")
    async def post_mcp_simulate(body: McpSimulateRequest) -> dict[str, Any]:
        tool_name = (body.tool_name or "").strip()
        resource_uri = (body.resource_uri or "").strip()
        if not tool_name and not resource_uri:
            raise HTTPException(
                status_code=400,
                detail="Informe 'tool_name' ou 'resource_uri' para simular no MCP.",
            )

        req_id = f"sim-{uuid.uuid4().hex[:8]}"
        client = HiveLocalClient(
            base_url="http://127.0.0.1:8091",
            api_key=cfg.hive_api_key.strip(),
            transport=httpx.ASGITransport(app=app),
            extra_headers={"X-Hive-MCP-Simulated": "1"},
        )
        t0 = time.monotonic()

        if resource_uri:
            matched_res = next(
                (
                    r
                    for r in MCP_RESOURCES
                    if r.uri == resource_uri
                    or (
                        r.uri == "hive://inspector/{garden_target_id}"
                        and resource_uri.startswith("hive://inspector/")
                    )
                ),
                None,
            )
            if matched_res is None:
                raise HTTPException(
                    status_code=400,
                    detail=f"Resource URI '{resource_uri}' não registrada no catálogo MCP.",
                )
            jsonrpc_request = {
                "jsonrpc": "2.0",
                "id": req_id,
                "method": "resources/read",
                "params": {"uri": resource_uri},
            }
            try:
                result = await client.read_resource(resource_uri)
            except HiveLocalClientError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            latency_ms = round((time.monotonic() - t0) * 1000, 1)
            compacted_json = json.dumps(result, ensure_ascii=False)
            compacted_bytes = len(compacted_json.encode("utf-8"))
            jsonrpc_response = {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "contents": [
                        {
                            "uri": resource_uri,
                            "mimeType": matched_res.mime_type,
                            "text": compacted_json,
                        }
                    ]
                },
            }
            trace_kind = "resource"
            trace_name = resource_uri
            trace_method = "GET"
            trace_path = matched_res.backend_route.removeprefix("GET ").strip()
            trace_args: dict[str, Any] = {}
            extra_payload: dict[str, Any] = {"resource": matched_res.model_dump()}
        else:
            if tool_name not in TOOL_MAP:
                raise HTTPException(
                    status_code=400,
                    detail=f"Tool '{tool_name}' não permitida ou desconhecida pelo catálogo MCP.",
                )
            spec = TOOL_MAP[tool_name]
            jsonrpc_request = {
                "jsonrpc": "2.0",
                "id": req_id,
                "method": "tools/call",
                "params": {
                    "name": tool_name,
                    "arguments": body.arguments or {},
                },
            }
            try:
                result = await client.execute_tool(tool_name, body.arguments or {})
            except HiveLocalClientError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            latency_ms = round((time.monotonic() - t0) * 1000, 1)
            compacted_json = json.dumps(result, ensure_ascii=False)
            compacted_bytes = len(compacted_json.encode("utf-8"))
            jsonrpc_response = {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [
                        {
                            "type": "text",
                            "text": compacted_json,
                        }
                    ],
                    "structuredContent": result,
                    "isError": False,
                },
            }
            trace_kind = "tool"
            trace_name = tool_name
            trace_method = spec.backend_method
            trace_path = spec.backend_route
            trace_args = body.arguments or {}
            extra_payload = {"tool": spec.model_dump()}

        trace_entry = {
            "id": req_id,
            "timestamp": _utc_now_iso(),
            "source": "mcp_lab_simulator",
            "client": "MCP Lab UI",
            "kind": trace_kind,
            "name": trace_name,
            "method": trace_method,
            "path": trace_path,
            "status_code": 200,
            "latency_ms": latency_ms,
            "response_bytes": compacted_bytes,
            "arguments": trace_args,
        }
        mcp_trace_events.appendleft(trace_entry)

        return {
            "ok": True,
            **extra_payload,
            "jsonrpc_request": jsonrpc_request,
            "jsonrpc_response": jsonrpc_response,
            "compacted_bytes": compacted_bytes,
            "estimated_tokens": max(1, compacted_bytes // 4),
            "latency_ms": latency_ms,
            "trace": trace_entry,
        }

    def _extract_and_verify_ws_api_key(ws: WebSocket) -> bool:
        expected_api_key = (
            cfg.hive_api_key or os.environ.get("HIVE_API_KEY") or ""
        ).strip()
        if not expected_api_key:
            return True

        header_key = (
            ws.headers.get("x-hive-api-key")
            or ws.headers.get("x-api-key")
            or ""
        ).strip()
        auth_header = (ws.headers.get("authorization") or "").strip()
        bearer_key = (
            auth_header[7:].strip()
            if auth_header.lower().startswith("bearer ")
            else ""
        )
        query_key = (
            ws.query_params.get("api_key")
            or ws.query_params.get("hive_api_key")
            or ws.query_params.get("token")
            or ""
        ).strip()
        candidate = header_key or bearer_key or query_key
        if not candidate:
            return False
        return hmac.compare_digest(
            candidate.encode("utf-8"), expected_api_key.encode("utf-8")
        )

    @app.websocket("/ws/hive")
    async def websocket_hive(ws: WebSocket) -> None:
        if not _extract_and_verify_ws_api_key(ws):
            await ws.close(code=1008, reason="Unauthorized: invalid or missing API key")
            return
        await ws.accept()
        snapshot = await hive_ledger.get_hive_snapshot()
        await ws.send_json(
            {
                "type": "SNAPSHOT_SYNC",
                "timestamp": _utc_now_iso(),
                "payload": snapshot.model_dump(),
            }
        )

        async def _forward_event(event: dict[str, Any]) -> None:
            await ws.send_json(event)

        hive_ledger.subscribe(_forward_event)
        try:
            while True:
                msg = await ws.receive_text()
                if msg.strip().lower() == "ping":
                    snap = await hive_ledger.get_hive_snapshot()
                    await ws.send_json(
                        {
                            "type": "SNAPSHOT_SYNC",
                            "timestamp": _utc_now_iso(),
                            "payload": snap.model_dump(),
                        }
                    )
        except WebSocketDisconnect:
            pass
        finally:
            hive_ledger.unsubscribe(_forward_event)

    @app.websocket("/ws/incubator/computer-use/{session_id}")
    async def websocket_incubator_computer_use(
        ws: WebSocket,
        session_id: str,
    ) -> None:
        await ws.accept()
        edition = (cfg.hive_edition or "").strip().lower()
        if edition != "playground" or not cfg.enable_incubator_computer_use:
            await ws.send_json(
                {
                    "type": "error",
                    "detail": "Incubator Computer Use is only available in enabled Playground mode.",
                }
            )
            await ws.close(code=1008)
            return

        driver = incubator_cu.get_live_session(session_id)
        if driver is None:
            await ws.send_json(
                {"type": "error", "detail": f"Live session '{session_id}' not found."}
            )
            await ws.close(code=1008)
            return

        incubator_cu.cancel_idle_reap(session_id)
        snap = driver.snapshot()
        await ws.send_json(
            {
                "type": "state",
                "payload": snap.model_dump(exclude={"last_frame_b64"}),
            }
        )
        if snap.last_frame_b64:
            await ws.send_json(
                {
                    "type": "frame",
                    "data": snap.last_frame_b64,
                    "fps": snap.fps,
                    "timestamp": snap.timestamp,
                }
            )

        async def _forward_cu_event(event: dict[str, Any]) -> None:
            await ws.send_json(event)

        driver.subscribe(_forward_cu_event)
        try:
            while True:
                raw = await ws.receive_text()
                if raw.strip().lower() == "ping":
                    await ws.send_json({"type": "pong", "timestamp": _utc_now_iso()})
                    continue
                try:
                    cmd = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                if not isinstance(cmd, dict):
                    continue
                msg_type = str(cmd.get("type") or "").strip().lower()
                if msg_type == "set_control":
                    owner_val = str(cmd.get("owner") or "idle").strip().lower()
                    if owner_val in {"idle", "bot", "human"}:
                        typed_owner: ControlOwner = (
                            "human"
                            if owner_val == "human"
                            else ("bot" if owner_val == "bot" else "idle")
                        )
                        await driver.set_control_owner(typed_owner)
                elif msg_type == "start_mission":
                    await driver.start_mission(mission=str(cmd.get("mission") or "commerce_chat"))
                elif msg_type == "stop_mission":
                    await driver.stop_mission()
                elif msg_type == "navigate":
                    cur = driver.snapshot()
                    scheme = ws.url.scheme.replace("ws", "http")
                    host_hdr = ws.headers.get("host") or "127.0.0.1:8091"
                    base_http = f"{scheme}://{host_hdr}"
                    try:
                        resolved_preset, safe_url = incubator_cu.resolve_preset_url(
                            preset_id=str(cmd.get("preset_id") or cur.preset_id),
                            target_url=str(cmd.get("target_url") or ""),
                            cep=str(cmd.get("cep") or cur.cep),
                            scout_id=cur.scout_id,
                            base_url=base_http,
                        )
                        await driver.navigate(
                            safe_url,
                            cep=str(cmd.get("cep") or cur.cep),
                            preset_id=resolved_preset,
                        )
                    except Exception as exc:
                        await ws.send_json({"type": "error", "detail": str(exc)})
                elif msg_type == "human_input":
                    await driver.handle_human_input(cmd)
        except WebSocketDisconnect:
            pass
        finally:
            driver.unsubscribe(_forward_cu_event)
            if driver.subscriber_count() == 0:
                incubator_cu.schedule_idle_reap(session_id, delay_s=15.0)

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def serve_spa_or_static(full_path: str) -> Response:
        cleaned = full_path.strip("/")
        if (
            cleaned == "api"
            or cleaned.startswith("api/")
            or cleaned == "ws"
            or cleaned.startswith("ws/")
        ):
            raise HTTPException(status_code=404, detail="Not Found")

        dist_root = (frontend_dist_dir or DEFAULT_FRONTEND_DIST_DIR).resolve()

        if cleaned:
            if ".." in Path(cleaned).parts:
                raise HTTPException(status_code=404, detail="Not Found")
            if dist_root.is_dir():
                candidate = (dist_root / cleaned).resolve()
                if candidate.is_relative_to(dist_root) and candidate.is_file():
                    return FileResponse(candidate)

            if cleaned.startswith("assets/") or cleaned in {
                "favicon.svg",
                "manifest.json",
                "apple-touch-icon.png",
            }:
                cache_asset = (STUDIO_CACHE_DIR / cleaned).resolve()
                if cache_asset.is_relative_to(STUDIO_CACHE_DIR.resolve()):
                    if not cache_asset.is_file():
                        cache_asset.parent.mkdir(parents=True, exist_ok=True)
                        with contextlib.suppress(Exception):
                            async with httpx.AsyncClient(
                                timeout=15.0, follow_redirects=True
                            ) as client:
                                up_res = await client.get(
                                    f"https://smith.langchain.com/{cleaned}"
                                )
                                if up_res.status_code == 200:
                                    cache_asset.write_bytes(up_res.content)
                    if cache_asset.is_file():
                        guessed_mime, _ = mimetypes.guess_type(str(cache_asset))
                        if str(cache_asset).endswith((".js", ".mjs")):
                            guessed_mime = "application/javascript"
                        elif str(cache_asset).endswith(".css"):
                            guessed_mime = "text/css"
                        return FileResponse(
                            cache_asset,
                            media_type=guessed_mime or "application/octet-stream",
                            headers={"Access-Control-Allow-Origin": "*"},
                        )

        index_file = dist_root / "index.html"
        if not index_file.is_file():
            raise HTTPException(status_code=404, detail="Not Found")
        return FileResponse(index_file)

    return app


app = create_app()


def run_cli() -> None:
    """Entrypoint for the `agents-swarm` console script."""
    import uvicorn

    settings = HiveSettings()
    port = int(os.environ.get("PORT", "8090"))
    uvicorn.run(
        "agents_swarm.server.app:app",
        host=settings.hive_bind_host,
        port=port,
    )
