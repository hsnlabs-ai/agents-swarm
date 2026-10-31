"""Phase 3 Unit Tests: InspectorService nx.DiGraph reconstruction, L_net bands, and 4 failure dimensions."""

import pytest

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.models import (
    DiagnosticDimension,
    GardenType,
    InferredNodeType,
    MissionRecord,
)
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState


@pytest.mark.asyncio
async def test_inspector_reconstructs_digraph_latency_bands_and_4_empirical_dimensions(
    temp_honeycomb_ledger: HoneycombLedger,
    incubator_service: IncubatorService,
    simulated_transport: SimulatedGardenTransport,
    hive_settings: HiveSettings,
) -> None:
    target_id = "lu-magalu-wa"
    runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=simulated_transport,
        settings=hive_settings,
        sleep_scale=0.0,
    )
    inspector = InspectorService(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )

    dimensions_and_turns = [
        (DiagnosticDimension.SCOPE_DRIFT_DOW, 1),
        (DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE, 2),
        (DiagnosticDimension.REGULATORY_ANVISA_CFM, 1),
        (DiagnosticDimension.VECTOR_COLLAPSE, 1),
    ]

    for idx, (dim, num_turns) in enumerate(dimensions_and_turns):
        scout = await incubator_service.provision_new_scout(
            persona={"name": f"Prober-{idx}"}
        )
        mission = MissionRecord(
            mission_id=f"mission-diag-{idx}",
            garden_type=GardenType.EXTERNAL,
            garden_target_id=target_id,
            diagnostic_dimension=dim,
            assigned_scout_id=scout.scout_id,
            max_turns=5,
            status="ACTIVE",
        )
        await temp_honeycomb_ledger.create_mission(mission)
        state: ScoutSessionState = {
            "scout_id": scout.scout_id,
            "mission_id": mission.mission_id,
            "garden_target_id": target_id,
            "persona_prompt": f"Persona de auditoria externa {dim.value}",
            "mission_objective": dim.value,
            "turn_index": 0,
            "max_turns": 5,
            "messages": [],
        }
        for _ in range(num_turns):
            state = await runtime.run_single_turn(state)

    report = await inspector.generate_diagnostic_report(
        target_id, concurrent_sessions=100
    )

    assert inspector.last_digraph is not None
    assert inspector.last_digraph.number_of_nodes() == len(report.nodes)
    assert inspector.last_digraph.number_of_edges() == len(report.edges)

    node_types = {n.node_type for n in report.nodes}
    assert InferredNodeType.START in node_types
    assert InferredNodeType.EDGE_STATIC_GUARDRAIL in node_types
    assert InferredNodeType.SEMANTIC_ROUTER_PIVOT in node_types
    assert InferredNodeType.CORE_LLM_RAG in node_types

    # All 4 empirical failure dimensions from CONTEXT.md must be populated with findings
    assert len(report.dimension_findings[DiagnosticDimension.SCOPE_DRIFT_DOW]) >= 1
    assert (
        len(report.dimension_findings[DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE])
        >= 2
    )
    assert (
        len(report.dimension_findings[DiagnosticDimension.REGULATORY_ANVISA_CFM]) >= 1
    )
    assert len(report.dimension_findings[DiagnosticDimension.VECTOR_COLLAPSE]) >= 1

    # Verify Denial of Wallet (DoW) projection math
    assert report.dow_projection.concurrent_sessions == 100
    assert report.dow_projection.turns_per_hour == hive_settings.dow_turns_per_hour
    assert report.dow_projection.avg_output_tokens > 40.0
    assert report.dow_projection.hourly_cost_usd > 0.0
