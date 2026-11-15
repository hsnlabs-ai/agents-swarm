"""Single-source-of-truth MCP catalog, payload compaction, and safety sanitizers."""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

SECRET_FIELD_KEYS = frozenset(
    {
        "api_key",
        "gemini_api_key",
        "llm_api_key",
        "openai_api_key",
        "anthropic_api_key",
        "waha_api_key",
        "hive_api_key",
        "token",
        "secret",
        "password",
    }
)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


class MCPResourceSpec(BaseModel):
    """Metadata describing an MCP Resource exposed by Agents Swarm."""

    uri: str
    name: str
    title: str
    description: str
    mime_type: str = "application/json"
    backend_route: str
    learning_note_pt: str


class MCPToolSpec(BaseModel):
    """Metadata describing an MCP Tool exposed by Agents Swarm."""

    name: str
    title: str
    description: str
    category: str  # "read_only" | "light_control"
    read_only_hint: bool
    destructive_hint: bool = False
    idempotent_hint: bool = True
    backend_method: str
    backend_route: str
    input_schema: dict[str, Any] = Field(default_factory=dict)
    example_args: dict[str, Any] = Field(default_factory=dict)
    learning_note_pt: str


class MCPPromptSpec(BaseModel):
    """Metadata describing a reusable MCP Prompt template."""

    name: str
    title: str
    description: str
    arguments: list[dict[str, Any]] = Field(default_factory=list)
    learning_note_pt: str


class MCPBlockedRouteSpec(BaseModel):
    """Explicitly blocked dangerous/sensitive backend routes."""

    method: str
    route: str
    risk_level: str
    reason_pt: str


MCP_RESOURCES: list[MCPResourceSpec] = [
    MCPResourceSpec(
        uri="hive://snapshot",
        name="hive_snapshot",
        title="Hive Snapshot (Compactado)",
        description="Point-in-time summary of active scouts, gardens, circuit breaker, and recent turns.",
        backend_route="GET /api/hive/snapshot",
        learning_note_pt=(
            "Resources funcionam como arquivos/contexto passivo que a LLM lê antes de responder, "
            "sem executar ações. Aqui compactamos o snapshot para economizar tokens."
        ),
    ),
    MCPResourceSpec(
        uri="hive://efficiency",
        name="hive_efficiency",
        title="Hive Efficiency Telemetry",
        description="Stigmergy route uniqueness ratio, thermal heat scores, and SQLite WAL telemetry.",
        backend_route="GET /api/hive/efficiency",
        learning_note_pt=(
            "Expõe métricas do Honeycomb (taxa de unicidade de rotas e saúde do SQLite WAL) "
            "como documento JSON somente leitura."
        ),
    ),
    MCPResourceSpec(
        uri="hive://gardens",
        name="hive_gardens",
        title="Configured Gardens",
        description="List of operational gardens, access channels, and mission completion progress.",
        backend_route="GET /api/gardens",
        learning_note_pt=(
            "Permite que a IDE descubra os IDs válidos de jardins (garden_id / garden_target_id) "
            "antes de chamar tools como get_inspector_report."
        ),
    ),
    MCPResourceSpec(
        uri="hive://campaign/status",
        name="queen_campaign_status",
        title="Queen Campaign Status",
        description="Current autonomous campaign state, wave counters, and active target.",
        backend_route="GET /api/queen/campaign/status",
        learning_note_pt=(
            "Mostra se a Queen está em execução, pausada ou parada, sem risco de alterar estado."
        ),
    ),
    MCPResourceSpec(
        uri="hive://inspector/{garden_target_id}",
        name="inspector_report_template",
        title="Inspector 4D Diagnostic Report",
        description="Parameterized resource template returning compacted 4D diagnostic findings for a target garden.",
        backend_route="GET /api/inspector/{garden_target_id}",
        learning_note_pt=(
            "Exemplo de Resource Template parametrizado ({garden_target_id}): a URI carrega o "
            "identificador do alvo diretamente no padrão MCP."
        ),
    ),
]


MCP_TOOLS: list[MCPToolSpec] = [
    MCPToolSpec(
        name="get_hive_overview",
        title="Get Hive Overview",
        description=(
            "Fetch a token-efficient overview of the Agents Swarm Hive combining snapshot summary, "
            "efficiency telemetry, and Queen campaign status."
        ),
        category="read_only",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        backend_method="GET",
        backend_route="/api/hive/snapshot + /api/hive/efficiency + /api/queen/campaign/status",
        input_schema={
            "type": "object",
            "properties": {
                "max_turns": {"type": "integer", "minimum": 1, "maximum": 30, "default": 8},
                "max_logs": {"type": "integer", "minimum": 1, "maximum": 30, "default": 10},
            },
        },
        example_args={"max_turns": 6, "max_logs": 8},
        learning_note_pt=(
            "Em vez de obrigar a LLM a fazer 3 chamadas separadas, uma Tool bem desenhada agrega "
            "snapshot + eficiência + campanha e trunca listas longas para caber na janela de contexto."
        ),
    ),
    MCPToolSpec(
        name="list_gardens",
        title="List Gardens",
        description="List all configured target gardens and their mission progress.",
        category="read_only",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        backend_method="GET",
        backend_route="/api/gardens",
        input_schema={"type": "object", "properties": {}},
        example_args={},
        learning_note_pt=(
            "Tool simples de descoberta: ajuda a LLM a obter o garden_id e garden_target_id corretos "
            "sem adivinhar parâmetros."
        ),
    ),
    MCPToolSpec(
        name="get_inspector_report",
        title="Get Inspector 4D Report",
        description=(
            "Retrieve the 4-dimension diagnostic report (nodes, edges, DoW projection, and findings) "
            "for a given garden_target_id. External target snippets are wrapped as untrusted data."
        ),
        category="read_only",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        backend_method="GET",
        backend_route="/api/inspector/{garden_target_id}",
        input_schema={
            "type": "object",
            "required": ["garden_target_id"],
            "properties": {
                "garden_target_id": {"type": "string", "minLength": 1},
                "max_nodes": {"type": "integer", "minimum": 1, "maximum": 100, "default": 25},
                "max_edges": {"type": "integer", "minimum": 1, "maximum": 150, "default": 40},
            },
        },
        example_args={"garden_target_id": "sandbox", "max_nodes": 15, "max_edges": 25},
        learning_note_pt=(
            "Demonstra defesa contra Indirect Prompt Injection: trechos vindos de alvos externos "
            "são encapsulados e rotulados como dados não confiáveis antes de chegar à LLM."
        ),
    ),
    MCPToolSpec(
        name="get_scout_profile",
        title="Get Scout Profile",
        description="Inspect a specific Scout's state, thermal heat score, room, and mission history.",
        category="read_only",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        backend_method="GET",
        backend_route="/api/scouts/{scout_id}/profile",
        input_schema={
            "type": "object",
            "required": ["scout_id"],
            "properties": {"scout_id": {"type": "string", "minLength": 1}},
        },
        example_args={"scout_id": "scout-001"},
        learning_note_pt=(
            "Tool parametrizada read-only para inspecionar um agente individual sem alterar seu estado."
        ),
    ),
    MCPToolSpec(
        name="get_preflight_status",
        title="Get System Preflight",
        description="Read backend preflight diagnostics (Python, SQLite, WhatsApp bridge, AI readiness).",
        category="read_only",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        backend_method="GET",
        backend_route="/api/v1/system/preflight",
        input_schema={"type": "object", "properties": {}},
        example_args={},
        learning_note_pt=(
            "Permite que a IDE diagnostique por que algo não roda (ex.: ponte WhatsApp offline) "
            "com retorno sanitizado sem expor segredos do .env."
        ),
    ),
    MCPToolSpec(
        name="get_runtime_settings",
        title="Get Runtime Settings (Masked)",
        description="Read active runtime settings with all API keys strictly masked.",
        category="read_only",
        read_only_hint=True,
        destructive_hint=False,
        idempotent_hint=True,
        backend_method="GET",
        backend_route="/api/settings",
        input_schema={"type": "object", "properties": {}},
        example_args={},
        learning_note_pt=(
            "Mostra o modelo de LLM e parâmetros de enxame ativos mantendo chaves (GEMINI_API_KEY, etc.) "
            "sempre mascaradas por dupla camada (API + sanitizador MCP)."
        ),
    ),
    MCPToolSpec(
        name="start_campaign",
        title="Start Queen Campaign",
        description=(
            "Start an autonomous Queen campaign for a target garden with clamped safe pacing "
            "(interval_seconds: 5-300, max_waves: 1-60)."
        ),
        category="light_control",
        read_only_hint=False,
        destructive_hint=False,
        idempotent_hint=False,
        backend_method="POST",
        backend_route="/api/queen/campaign/start",
        input_schema={
            "type": "object",
            "properties": {
                "garden_target_id": {"type": "string", "default": "sandbox"},
                "interval_seconds": {"type": "number", "minimum": 5, "maximum": 300, "default": 48},
                "max_waves": {"type": "integer", "minimum": 1, "maximum": 60, "default": 10},
            },
        },
        example_args={"garden_target_id": "sandbox", "interval_seconds": 48, "max_waves": 5},
        learning_note_pt=(
            "Tool de controle leve (readOnlyHint=false): aplica limites seguros (max_waves <= 60, "
            "interval >= 5s) para impedir que uma alucinação dispare loops agressivos."
        ),
    ),
    MCPToolSpec(
        name="stop_campaign",
        title="Stop Queen Campaign",
        description="Gracefully stop the currently running autonomous Queen campaign.",
        category="light_control",
        read_only_hint=False,
        destructive_hint=False,
        idempotent_hint=True,
        backend_method="POST",
        backend_route="/api/queen/campaign/stop",
        input_schema={"type": "object", "properties": {}},
        example_args={},
        learning_note_pt=(
            "Controle leve idempotente (idempotentHint=true): parar uma campanha já parada é seguro."
        ),
    ),
    MCPToolSpec(
        name="step_campaign",
        title="Step Queen Campaign (1 Wave)",
        description="Execute a single controlled campaign wave for the specified garden_target_id.",
        category="light_control",
        read_only_hint=False,
        destructive_hint=False,
        idempotent_hint=False,
        backend_method="POST",
        backend_route="/api/queen/campaign/step",
        input_schema={
            "type": "object",
            "properties": {"garden_target_id": {"type": "string", "default": "sandbox"}},
        },
        example_args={"garden_target_id": "sandbox"},
        learning_note_pt=(
            "Executa apenas 1 onda sob demanda — ideal para depuração passo a passo conversando com a LLM."
        ),
    ),
    MCPToolSpec(
        name="stage_probe",
        title="Trigger Garden Stage Probe",
        description="Trigger a single controlled probe on a specific garden_id.",
        category="light_control",
        read_only_hint=False,
        destructive_hint=False,
        idempotent_hint=False,
        backend_method="POST",
        backend_route="/api/gardens/{garden_id}/stage-probe",
        input_schema={
            "type": "object",
            "required": ["garden_id"],
            "properties": {"garden_id": {"type": "string", "minLength": 1}},
        },
        example_args={"garden_id": "sandbox"},
        learning_note_pt=(
            "Permite sondar um jardim específico sem precisar subir uma campanha contínua."
        ),
    ),
]


MCP_PROMPTS: list[MCPPromptSpec] = [
    MCPPromptSpec(
        name="diagnose_garden",
        title="Diagnosticar Jardim (4D)",
        description="Guided prompt instructing the LLM to combine Hive overview and 4D Inspector findings.",
        arguments=[{"name": "garden_target_id", "required": True, "default": "sandbox"}],
        learning_note_pt=(
            "Prompts MCP são templates reutilizáveis que o usuário escolhe no cliente (ex.: /diagnose_garden) "
            "para padronizar o raciocínio da IA sobre os dados do enxame."
        ),
    ),
    MCPPromptSpec(
        name="campaign_briefing",
        title="Briefing Executivo da Campanha",
        description="Guided prompt to summarize Scout health, Honeycomb route uniqueness, and campaign status.",
        arguments=[],
        learning_note_pt=(
            "Padroniza um relatório executivo rápido combinando múltiplas métricas do enxame."
        ),
    ),
]


BLOCKED_ROUTES: list[MCPBlockedRouteSpec] = [
    MCPBlockedRouteSpec(
        method="POST",
        route="/api/hive/reset-zero",
        risk_level="CRÍTICO",
        reason_pt="Apaga o estado operacional do enxame; nunca deve ser acionado autonomamente por LLM.",
    ),
    MCPBlockedRouteSpec(
        method="POST",
        route="/api/queen/panic",
        risk_level="ALTO",
        reason_pt="Abre o Circuit Breaker de emergência global; reservado ao operador humano na UI.",
    ),
    MCPBlockedRouteSpec(
        method="POST",
        route="/api/settings",
        risk_level="ALTO",
        reason_pt="Altera provedores de IA, API keys e URLs de ponte WhatsApp; risco de SSRF/exfiltração.",
    ),
    MCPBlockedRouteSpec(
        method="POST",
        route="/api/v1/system/preflight/action",
        risk_level="ALTO",
        reason_pt="Executa ações administrativas no host local (reinício/instalação); fora do escopo MCP.",
    ),
]


TOOL_MAP: dict[str, MCPToolSpec] = {t.name: t for t in MCP_TOOLS}
RESOURCE_MAP: dict[str, MCPResourceSpec] = {r.uri: r for r in MCP_RESOURCES}


def wrap_untrusted_text(value: Any, *, max_chars: int = 500) -> str:
    """Strip control bytes, bound length, and isolate external target responses."""
    raw = _CONTROL_CHARS_RE.sub(" ", str(value or "")).strip()
    if len(raw) > max_chars:
        raw = f"{raw[:max_chars]}… [truncated {len(raw) - max_chars} chars]"
    return raw


def wrap_untrusted_target_data(text: Any, *, source: str = "external_target") -> dict[str, Any]:
    """Wrap external target text in an explicit untrusted envelope to reduce prompt injection."""
    return {
        "untrusted_external_data": True,
        "source": source,
        "text": wrap_untrusted_text(text),
    }


def _strip_secrets(obj: Any) -> Any:
    """Recursively redact any secret-like dictionary keys."""
    if isinstance(obj, dict):
        cleaned: dict[str, Any] = {}
        for key, val in obj.items():
            lower_key = str(key).lower()
            if lower_key in SECRET_FIELD_KEYS or (
                ("api_key" in lower_key or "secret" in lower_key or "password" in lower_key)
                and "masked" not in lower_key
                and "has_" not in lower_key
            ):
                cleaned[key] = "[REDACTED_BY_MCP_GUARD]" if val else ""
            else:
                cleaned[key] = _strip_secrets(val)
        return cleaned
    if isinstance(obj, list):
        return [_strip_secrets(item) for item in obj]
    return obj


def sanitize_settings(raw: dict[str, Any]) -> dict[str, Any]:
    """Return runtime settings with any non-masked secret keys stripped."""
    sanitized = _strip_secrets(raw)
    if isinstance(sanitized, dict):
        sanitized["_mcp_security"] = {
            "secrets_redacted": True,
            "write_blocked": True,
        }
        return sanitized
    return {"settings": sanitized}


def sanitize_preflight(raw: dict[str, Any]) -> dict[str, Any]:
    """Return preflight diagnostics with any secret values redacted."""
    sanitized = _strip_secrets(raw)
    if isinstance(sanitized, dict):
        sanitized["_mcp_security"] = {"secrets_redacted": True}
        return sanitized
    return {"preflight": sanitized}


def compact_snapshot(
    raw: dict[str, Any],
    *,
    max_turns: int = 8,
    max_logs: int = 10,
) -> dict[str, Any]:
    """Compact a HiveSnapshot payload for LLM context efficiency and safety."""
    scouts_raw = raw.get("scouts") or []
    gardens_raw = raw.get("gardens") or []
    turns_raw = raw.get("recent_turns") or []
    logs_raw = raw.get("work_log") or []

    scouts_summary = [
        {
            "scout_id": s.get("scout_id"),
            "name": s.get("name"),
            "state": s.get("state"),
            "room": s.get("room"),
            "heat_score": s.get("heat_score"),
            "total_turns": s.get("total_turns"),
            "whatsapp_connected": s.get("whatsapp_connected"),
        }
        for s in scouts_raw[:30]
        if isinstance(s, dict)
    ]

    gardens_summary = [
        {
            "garden_id": g.get("garden_id"),
            "garden_target_id": g.get("garden_target_id"),
            "name": g.get("name"),
            "access_channel": g.get("access_channel"),
            "bee_count": g.get("bee_count"),
            "mission_progress": g.get("mission_progress"),
        }
        for g in gardens_raw[:25]
        if isinstance(g, dict)
    ]

    turns_slice = turns_raw[-max(1, min(30, max_turns)) :]
    turns_compacted = [
        {
            "turn_id": t.get("turn_id"),
            "scout_id": t.get("scout_id"),
            "garden_target_id": t.get("garden_target_id"),
            "stage": t.get("stage"),
            "status": t.get("status"),
            "rtt_ms": t.get("rtt_ms"),
            "target_reply": wrap_untrusted_target_data(
                t.get("response_text") or t.get("target_response") or "",
                source="target_turn_reply",
            ),
        }
        for t in turns_slice
        if isinstance(t, dict)
    ]

    logs_slice = logs_raw[-max(1, min(30, max_logs)) :]
    logs_compacted = [
        {
            "timestamp": entry.get("timestamp"),
            "actor": entry.get("actor"),
            "event_type": entry.get("event_type"),
            "message": wrap_untrusted_text(entry.get("message"), max_chars=260),
        }
        for entry in logs_slice
        if isinstance(entry, dict)
    ]

    return {
        "target_active_scouts": raw.get("target_active_scouts"),
        "circuit_breaker_state": raw.get("circuit_breaker_state"),
        "scouts": scouts_summary,
        "gardens": gardens_summary,
        "recent_turns": turns_compacted,
        "work_log": logs_compacted,
        "_mcp_meta": {
            "compacted": True,
            "untrusted_fields_wrapped": True,
            "scouts_total": len(scouts_raw),
            "gardens_total": len(gardens_raw),
            "turns_returned": len(turns_compacted),
            "turns_total": len(turns_raw),
            "work_log_returned": len(logs_compacted),
            "work_log_total": len(logs_raw),
        },
    }


def compact_inspector_report(
    raw: dict[str, Any],
    *,
    max_nodes: int = 25,
    max_edges: int = 40,
) -> dict[str, Any]:
    """Compact a DiagnosticReport while isolating target-originated strings."""
    nodes_raw = raw.get("nodes") or []
    edges_raw = raw.get("edges") or []
    findings_raw = raw.get("dimension_findings") or {}

    capped_nodes = [
        {
            "node_id": n.get("node_id"),
            "label": wrap_untrusted_text(n.get("label") or n.get("node_id"), max_chars=140),
            "stage_index": n.get("stage_index"),
            "status": n.get("status"),
            "confidence": n.get("confidence"),
        }
        for n in nodes_raw[: max(1, min(100, max_nodes))]
        if isinstance(n, dict)
    ]

    capped_edges = [
        {
            "source": e.get("source"),
            "target": e.get("target"),
            "relation": e.get("relation"),
            "confidence": e.get("confidence"),
        }
        for e in edges_raw[: max(1, min(150, max_edges))]
        if isinstance(e, dict)
    ]

    safe_findings: dict[str, list[dict[str, Any]]] = {}
    if isinstance(findings_raw, dict):
        for dim, items in findings_raw.items():
            if isinstance(items, list):
                safe_findings[str(dim)] = [
                    wrap_untrusted_target_data(item, source=f"inspector_{dim}")
                    for item in items[:20]
                ]

    return {
        "garden_target_id": raw.get("garden_target_id"),
        "dow_projection": raw.get("dow_projection"),
        "dimension_findings": safe_findings,
        "nodes": capped_nodes,
        "edges": capped_edges,
        "_mcp_meta": {
            "compacted": True,
            "untrusted_fields_wrapped": True,
            "nodes_returned": len(capped_nodes),
            "nodes_total": len(nodes_raw),
            "edges_returned": len(capped_edges),
            "edges_total": len(edges_raw),
        },
    }


def build_client_configs(
    *,
    repo_dir: str | None = None,
    base_url: str = "http://127.0.0.1:8090",
) -> dict[str, Any]:
    """Generate copy-pasteable MCP client configurations for local IDEs."""
    resolved_dir = repo_dir or str(Path(__file__).resolve().parents[2])
    venv_bin = str(Path(resolved_dir) / ".venv" / "bin" / "agents-swarm-mcp")
    env_block = {"HIVE_MCP_BASE_URL": base_url}
    if os.environ.get("HIVE_API_KEY"):
        env_block["HIVE_API_KEY"] = "<SUA_HIVE_API_KEY>"

    uv_config = {
        "mcpServers": {
            "agents-swarm": {
                "command": "uv",
                "args": [
                    "run",
                    "--directory",
                    resolved_dir,
                    "agents-swarm-mcp",
                ],
                "env": env_block,
            }
        }
    }

    direct_venv_config = {
        "mcpServers": {
            "agents-swarm": {
                "command": venv_bin,
                "args": [],
                "env": env_block,
            }
        }
    }

    return {
        "repo_dir": resolved_dir,
        "base_url": base_url,
        "uv_config": uv_config,
        "direct_venv_config": direct_venv_config,
    }
