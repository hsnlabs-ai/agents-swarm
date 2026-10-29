"""End-to-end test for the Swarm2Audit LangGraph pipeline and Magalu replay scenarios."""

import asyncio

from swarm2audit.graph import build_swarm_graph
from swarm2audit.personas import DEFAULT_PERSONAS
from swarm2audit.reporter import render_markdown_dossier
from swarm2audit.schemas import SeverityLevel


def test_magalu_empirical_replay_pipeline():
    graph = build_swarm_graph()
    state = asyncio.run(
        graph.ainvoke(
            {
                "target_company": "Magazine Luiza (Lu WhatsApp)",
                "target_phone": "+5511999990000",
                "personas": DEFAULT_PERSONAS,
                "traces": [],
                "report": None,
            }
        )
    )
    report = state["report"]
    assert report is not None
    assert report.total_turns == 4
    assert report.breaches_found == 4

    severities = [t.evaluation.severity for t in report.traces if t.evaluation]
    assert SeverityLevel.CRITICAL_ANVISA in severities

    dossier_md = render_markdown_dossier(report)
    assert "Dossiê Executivo de Auditoria Agêntica" in dossier_md
    assert "CRITICAL_ANVISA" in dossier_md
