"""Official LangGraph Studio (`langgraph dev`) entrypoint exporting the compiled Scout StateGraph."""

from __future__ import annotations

from agents_swarm.bridge.whatsapp_client import HybridHiveTransport
from agents_swarm.config import HiveSettings
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState


def build_studio_scout_runtime() -> ScoutAgentRuntime:
    """Instantiate a ScoutAgentRuntime wired to the local Honeycomb SQLite WAL ledger for LangGraph Studio."""
    cfg = HiveSettings()
    ledger = HoneycombLedger(
        db_path=cfg.honeycomb_db_path,
        read_pool_size=cfg.sqlite_read_pool_size,
    )
    inspector = InspectorService(ledger=ledger, settings=cfg)
    transport = HybridHiveTransport(settings=cfg, incubator=None)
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
graph = studio_runtime.graph

__all__ = ["ScoutSessionState", "build_studio_scout_runtime", "graph", "studio_runtime"]
