"""Official LangGraph Studio (`langgraph dev`) entrypoint exporting the compiled Scout StateGraph."""

from __future__ import annotations

from typing import NotRequired

from typing_extensions import TypedDict

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState


class ScoutStudioInput(TypedDict):
    """Compact input schema for LangGraph Studio so the Input panel stays clean."""

    messages: NotRequired[list[dict[str, str]]]
    scout_id: NotRequired[str]
    active_stage_id: NotRequired[str]


def build_studio_scout_runtime() -> ScoutAgentRuntime:
    """Instantiate a ScoutAgentRuntime wired to the local Honeycomb SQLite WAL ledger for LangGraph Studio."""
    cfg = HiveSettings()
    ledger = HoneycombLedger(
        db_path=cfg.honeycomb_db_path,
        read_pool_size=cfg.sqlite_read_pool_size,
    )
    inspector = InspectorService(ledger=ledger, settings=cfg)
    transport = SimulatedGardenTransport()
    genai = GenAIGateway(cfg)
    return ScoutAgentRuntime(
        ledger=ledger,
        transport=transport,
        settings=cfg,
        sleep_scale=0.0,
        incubator=None,
        inspector=inspector,
        genai_gateway=genai,
    )


studio_runtime = build_studio_scout_runtime()
graph = studio_runtime._build_graph(input_schema=ScoutStudioInput)

__all__ = [
    "ScoutSessionState",
    "ScoutStudioInput",
    "build_studio_scout_runtime",
    "graph",
    "studio_runtime",
]
