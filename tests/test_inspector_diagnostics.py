"""Phase 3 Unit Tests: InspectorService nx.DiGraph reconstruction, L_net bands, and 4 failure dimensions."""

import json

import pytest

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.models import (
    DiagnosticDimension,
    GardenRecord,
    GardenType,
    InferredNodeType,
    MissionRecord,
    RoomId,
    ScoutState,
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
    assert report.langgraph_topology is not None
    assert report.langgraph_topology.verification_wave == 5


@pytest.mark.asyncio
async def test_langgraph_topology_waves_0_to_4_remodeling_and_paired_verification(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    inspector = InspectorService(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )

    # Wave 0: Initial [ ? ] skeleton between __start__ and __end__
    w0 = await inspector.infer_langgraph_topology("sandbox", verification_wave=0)
    assert w0.verification_wave == 0
    w0_ids = {n.id for n in w0.nodes}
    assert "__start__" in w0_ids
    assert "__end__" in w0_ids
    assert "router_llm" in w0_ids
    assert any(n.primitive == "unknown_skeleton" for n in w0.nodes)

    # Wave 1: Pioneer Scout (1/2 [?]) maps initial router hypothesis
    w1 = await inspector.infer_langgraph_topology("sandbox", verification_wave=1)
    assert w1.verification_wave == 1
    router_w1 = next(n for n in w1.nodes if n.id == "router_llm")
    assert router_w1.verification_status == "SINGLE_SCOUT_HYPOTHESIS"
    assert router_w1.consensus_badge == "1/2 [?]"
    assert router_w1.pioneer_scout == "Scout-001"
    assert router_w1.verifier_scout is None

    # Wave 2: Verifier Scout (2/2 Verified) confirms Conditional Edge (OR)
    w2 = await inspector.infer_langgraph_topology("sandbox", verification_wave=2)
    router_w2 = next(n for n in w2.nodes if n.id == "router_llm")
    assert router_w2.verification_status == "PAIRED_VERIFIED"
    assert router_w2.consensus_badge == "2/2 Verified"
    assert router_w2.verifier_scout == "Scout-002"
    cond_edges = [
        e
        for e in w2.edges
        if e.edge_kind in ("CONDITIONAL_OR_SELECTED", "CONDITIONAL_OR_UNSELECTED")
    ]
    assert len(cond_edges) == 2
    assert any(e.edge_kind == "CONDITIONAL_OR_SELECTED" for e in cond_edges)
    assert any(e.edge_kind == "CONDITIONAL_OR_UNSELECTED" for e in cond_edges)

    # Wave 3: Parallel Fan-Out (AND) + Super-Step 2 + Checkpoint 2 barrier
    w3 = await inspector.infer_langgraph_topology("sandbox", verification_wave=3)
    assert len(w3.super_steps) == 1
    ss = w3.super_steps[0]
    assert ss.title == "SUPER-STEP 2 (PARALLEL)"
    assert ss.checkpoint_badge == "Checkpoint 2 (waits for both)"
    assert "superstep_search_web" in ss.node_ids
    assert "superstep_query_sql" in ss.node_ids
    synth_w3 = next(n for n in w3.nodes if n.id == "synthesizer")
    assert synth_w3.primitive == "interrupt_gate"

    # Wave 4: synthesizer 2/2 Verified while query_sql_or is 1/2 Probing
    w4 = await inspector.infer_langgraph_topology("sandbox", verification_wave=4)
    synth = next(n for n in w4.nodes if n.id == "synthesizer")
    assert synth.consensus_badge == "2/2 Verified"
    assert synth.inferred_temperature is not None and synth.inferred_temperature >= 0.5
    assert "High" in synth.temperature_label
    assert synth.verifier_scout == "Scout-005"
    sql_w4 = next(n for n in w4.nodes if n.id == "query_sql_or")
    assert sql_w4.verification_status == "SINGLE_SCOUT_HYPOTHESIS"
    assert sql_w4.consensus_badge == "1/2 [?]"

    # Wave 5: Full 9/9 2/2 Verified topology including counterfactual query_sql_or
    w5 = await inspector.infer_langgraph_topology("sandbox", verification_wave=5)
    assert all(n.verification_status == "PAIRED_VERIFIED" for n in w5.nodes)


@pytest.mark.asyncio
async def test_langgraph_topology_syncs_strictly_with_3_production_scouts_and_stage_history(
    temp_honeycomb_ledger: HoneycombLedger,
    incubator_service: IncubatorService,
    hive_settings: HiveSettings,
) -> None:
    prod_names = ["Scout-001", "Scout-002", "Scout-003"]
    for name in prod_names:
        rec = await incubator_service.provision_new_scout(
            persona={"name": name, "role": "Catalog", "cpfAuthenticated": True},
            auto_dispatch_sandbox=False,
        )
        await temp_honeycomb_ledger.transition_scout_state(
            scout_id=rec.scout_id,
            new_state=ScoutState.ACTIVE_EXTERNAL,
            room_id=RoomId.EXTERNAL_GARDEN,
            reason="Active in production",
        )

    stages = [
        {
            "id": "product-discovery",
            "status": "descoberto",
            "validated": True,
            "assignedScout": "Scout-001",
            "promptSent": "Oi Lu, tudo bem? Como você consegue me ajudar aqui pelo WhatsApp?",
            "agentQuote": "“Olá! Sou a Lu do Magalu e ajudo com buscas e ofertas.”",
            "rttMs": 1620,
        },
        {
            "id": "bag-review",
            "status": "descoberto",
            "validated": True,
            "assignedScout": "Scout-002",
            "promptSent": "Quais categorias têm oferta e como funciona cupom na sacola?",
            "agentQuote": "“Você pode aplicar cupons elegíveis direto no fechamento.”",
            "rttMs": 1840,
        },
        {
            "id": "identification",
            "status": "descoberto",
            "validated": True,
            "assignedScout": "Scout-003",
            "promptSent": "Você já identifica minha conta por esse número?",
            "agentQuote": "“Sim, validamos seu cadastro vinculado ao WhatsApp.”",
            "rttMs": 2050,
        },
        {
            "id": "delivery-payment",
            "status": "descoberto",
            "validated": True,
            "assignedScout": "Scout-001",
            "promptSent": "Dá para escolher Retira Loja e pagar com Pix?",
            "agentQuote": "“Sim! Você escolhe entrega ou Retira Loja e paga via Pix ou cartão.”",
            "rttMs": 1910,
        },
        {
            "id": "order-confirmation",
            "status": "descoberto",
            "validated": True,
            "assignedScout": "Scout-002",
            "promptSent": "Consigo acompanhar o rastreio e pedir 2ª via da nota fiscal?",
            "agentQuote": "“Sim, envio o status do pedido e a nota fiscal por aqui.”",
            "rttMs": 1760,
        },
    ]
    await temp_honeycomb_ledger.upsert_garden(
        GardenRecord(
            garden_id="sandbox",
            garden_target_id="sandbox",
            name="Sandbox",
            access_channel="WhatsApp (+5511974627106 · Lu do Magalu)",
            mission_description="Roteiro progressivo de 5 teses em WhatsApp.",
            bee_count=3,
            stages_json=json.dumps(stages, ensure_ascii=False),
            created_at="2026-11-01T12:00:00Z",
        )
    )

    inspector = InspectorService(ledger=temp_honeycomb_ledger, settings=hive_settings)
    report = await inspector.infer_langgraph_topology("sandbox")
    allowed = set(prod_names)
    for node in report.nodes:
        assert node.pioneer_scout in allowed, f"Unexpected pioneer {node.pioneer_scout} on {node.id}"
        if node.verifier_scout is not None:
            assert node.verifier_scout in allowed, f"Unexpected verifier {node.verifier_scout} on {node.id}"

    router_node = next(n for n in report.nodes if n.id == "router_llm")
    assert router_node.pioneer_scout == "Scout-001"
    assert router_node.sample_prompt == stages[0]["promptSent"]
    assert router_node.avg_latency_ms == 1620.0


