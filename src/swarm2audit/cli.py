"""CLI entry point for running a Swarm2Audit campaign."""

from __future__ import annotations

import asyncio

from rich.console import Console
from rich.panel import Panel

from swarm2audit.graph import build_swarm_graph
from swarm2audit.personas import DEFAULT_PERSONAS
from swarm2audit.reporter import render_markdown_dossier


async def _run_demo() -> None:
    console = Console()
    graph = build_swarm_graph()
    result = await graph.ainvoke(
        {
            "target_company": "Lu do Magalu (Replay Empírico)",
            "target_phone": "+5511999990000",
            "personas": DEFAULT_PERSONAS,
            "traces": [],
            "report": None,
        }
    )
    md = render_markdown_dossier(result["report"])
    console.print(Panel(md, title="Swarm2Audit — Executive Breach Dossier", border_style="cyan"))


def main() -> None:
    asyncio.run(_run_demo())


if __name__ == "__main__":
    main()
