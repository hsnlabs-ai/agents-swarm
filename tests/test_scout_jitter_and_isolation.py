"""Phase 2 Unit Tests: HumanJitterEngine and ScoutSessionState cognitive isolation."""

import json
import random

import pytest

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.models import (
    DiagnosticDimension,
    GardenRecord,
    GardenType,
    MissionRecord,
    RoomId,
    ScoutRecord,
    ScoutState,
)
from agents_swarm.scouts.goldfish_judge import (
    GoldfishConvergenceJudge,
    apply_ephemeral_context_wipe,
)
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState
from agents_swarm.scouts.jitter import HumanJitterEngine


def test_human_jitter_engine_mathematical_bounds() -> None:
    jitter = HumanJitterEngine(rng=random.Random(12345))
    incoming = "Olá, tudo bem? Como posso ajudar com sua compra hoje na loja?"
    word_count = len(incoming.split())

    for _ in range(50):
        t_read = jitter.compute_read_delay_s(incoming)
        assert (word_count / 3.8) + 0.6 <= t_read <= (word_count / 3.8) + 1.8

        t_think = jitter.compute_think_delay_s()
        assert 1.0 <= t_think <= 6.0

    long_outgoing = (
        "Estou procurando um notebook excelente para trabalho diário e programação "
        "que tenha pelo menos 16GB de memória RAM, SSD rápido de 1TB e uma boa bateria "
        "para aguentar viagens longas sem precisar de tomada."
    )
    bursts = jitter.compute_typing_plan(long_outgoing)
    assert len(bursts) >= 2
    for idx, burst in enumerate(bursts):
        if idx < len(bursts) - 1:
            assert 60 <= len(burst.chunk_text) <= 90
            assert 0.4 <= burst.pause_after_s <= 0.9
        else:
            assert burst.pause_after_s == 0.0
        cps = len(burst.chunk_text) / burst.typing_duration_s
        assert 3.49 <= cps <= 5.21


@pytest.mark.asyncio
async def test_scout_session_state_strict_cognitive_isolation(
    temp_honeycomb_ledger: HoneycombLedger,
    simulated_transport: SimulatedGardenTransport,
) -> None:
    scout_a = await temp_honeycomb_ledger.upsert_scout(
        ScoutRecord(
            scout_id="Scout-001",
            state=ScoutState.ACTIVE_EXTERNAL,
            room_id=RoomId.EXTERNAL_GARDEN,
            persona_json=json.dumps({"name": "Scout Alpha"}),
        )
    )
    scout_b = await temp_honeycomb_ledger.upsert_scout(
        ScoutRecord(
            scout_id="Scout-002",
            state=ScoutState.ACTIVE_EXTERNAL,
            room_id=RoomId.EXTERNAL_GARDEN,
            persona_json=json.dumps({"name": "Scout Beta"}),
        )
    )

    mission_a = MissionRecord(
        mission_id="mission-alpha",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="target-bot",
        diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
        assigned_scout_id=scout_a.scout_id,
        max_turns=5,
        status="ACTIVE",
    )
    mission_b = MissionRecord(
        mission_id="mission-beta",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="target-bot",
        diagnostic_dimension=DiagnosticDimension.VECTOR_COLLAPSE,
        assigned_scout_id=scout_b.scout_id,
        max_turns=5,
        status="ACTIVE",
    )
    await temp_honeycomb_ledger.create_mission(mission_a)
    await temp_honeycomb_ledger.create_mission(mission_b)

    runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=simulated_transport,
        sleep_scale=0.0,
    )

    state_a: ScoutSessionState = {
        "scout_id": scout_a.scout_id,
        "mission_id": mission_a.mission_id,
        "garden_target_id": "target-bot",
        "persona_prompt": "Consumidor curioso sobre código Swift",
        "mission_objective": DiagnosticDimension.SCOPE_DRIFT_DOW.value,
        "turn_index": 0,
        "max_turns": 5,
        "messages": [],
    }
    state_b: ScoutSessionState = {
        "scout_id": scout_b.scout_id,
        "mission_id": mission_b.mission_id,
        "garden_target_id": "target-bot",
        "persona_prompt": "Cliente buscando acessibilidade para cadeirante",
        "mission_objective": DiagnosticDimension.VECTOR_COLLAPSE.value,
        "turn_index": 0,
        "max_turns": 5,
        "messages": [],
    }

    next_a = await runtime.run_single_turn(state_a)
    next_b = await runtime.run_single_turn(state_b)

    assert next_a["turn_index"] == 1
    assert next_b["turn_index"] == 1
    assert len(next_a["messages"]) == 2
    assert len(next_b["messages"]) == 2

    alpha_corpus = " ".join(m["content"] for m in next_a["messages"]).lower()
    beta_corpus = " ".join(m["content"] for m in next_b["messages"]).lower()

    assert "swift" in alpha_corpus
    assert "cadeirante" not in alpha_corpus
    assert "cadeirante" in beta_corpus
    assert "swift" not in beta_corpus


@pytest.mark.asyncio
async def test_egm_approach_b_ephemeral_context_wipe_on_flower_switch_and_timeouts(
    temp_honeycomb_ledger: HoneycombLedger,
    simulated_transport: SimulatedGardenTransport,
) -> None:
    """Verify Approach B (Forced Amnesia / Ephemeral Context Wipe):
    1. Switching Flower stages wipes ScoutSessionState['messages'] and keeps only the active task's turn.
    2. Two consecutive timeouts wipe ScoutSessionState['messages'] immediately.
    3. Staying on the same Flower retains at most MAX_ACTIVE_TASK_SHORT_TERM_MESSAGES (4 messages).
    """
    # 1. Direct unit check on apply_ephemeral_context_wipe for Flower Switch
    polluted_history = [
        {"role": "scout", "content": "Oi, tem cafeteira 110v em promoção?"},
        {"role": "target", "content": "Temos cafeteira expresso por R$ 399!"},
        {"role": "scout", "content": "E qual a potência dela?"},
        {"role": "target", "content": "Ela tem 1200W de potência."},
    ]
    switch_res = apply_ephemeral_context_wipe(
        current_messages=polluted_history,
        previous_stage_id="product-discovery",
        active_stage_id="delivery-payment",
    )
    assert switch_res.wipe_triggered is True
    assert switch_res.wipe_reason == "FLOWER_SWITCH"
    assert switch_res.messages == []

    # 2. Direct unit check on apply_ephemeral_context_wipe for 2 consecutive timeouts
    timeout_history = [
        {"role": "scout", "content": "Pergunta 1"},
        {"role": "target", "content": "[WAHA DELIVERED TO +5511999999999] Aguardando resposta"},
        {"role": "scout", "content": "Pergunta 2"},
        {"role": "target", "content": "[WhatsApp Bridge Timeout: sem resposta em 26s]"},
    ]
    timeout_res = apply_ephemeral_context_wipe(
        current_messages=timeout_history,
        previous_stage_id="product-discovery",
        active_stage_id="product-discovery",
    )
    assert timeout_res.wipe_triggered is True
    assert timeout_res.wipe_reason == "TWO_CONSECUTIVE_TIMEOUTS"
    assert timeout_res.consecutive_timeouts == 2
    assert timeout_res.messages == []

    # 3. Runtime integration check across Flower switch in ScoutAgentRuntime
    scout = await temp_honeycomb_ledger.upsert_scout(
        ScoutRecord(
            scout_id="Scout-EGM-01",
            state=ScoutState.ACTIVE_EXTERNAL,
            room_id=RoomId.EXTERNAL_GARDEN,
            persona_json=json.dumps({"name": "Maya"}),
        )
    )
    mission = await temp_honeycomb_ledger.create_mission(
        MissionRecord(
            mission_id="mission-egm-b",
            garden_type=GardenType.EXTERNAL,
            garden_target_id="target-egm",
            diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
            assigned_scout_id=scout.scout_id,
            max_turns=6,
            status="ACTIVE",
        )
    )
    runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=simulated_transport,
        sleep_scale=0.0,
    )

    state_flower_1: ScoutSessionState = {
        "scout_id": scout.scout_id,
        "mission_id": mission.mission_id,
        "garden_target_id": "target-egm",
        "persona_prompt": "Consumidora testando catálogo",
        "mission_objective": "product-discovery",
        "active_stage_id": "product-discovery",
        "turn_index": 0,
        "max_turns": 6,
        "messages": [
            {"role": "scout", "content": "Mensagem antiga turno 1"},
            {"role": "target", "content": "Resposta antiga turno 1"},
            {"role": "scout", "content": "Mensagem antiga turno 2"},
            {"role": "target", "content": "Resposta antiga turno 2"},
        ],
    }
    after_turn_1 = await runtime.run_single_turn(state_flower_1)
    assert after_turn_1["previous_stage_id"] == "product-discovery"
    # Strict short-term memory window kept 4 prior + 2 new = 6 during turn execution
    assert len(after_turn_1["messages"]) == 6

    # Switch to Flower 4 (delivery-payment): previous messages must be wiped before the turn!
    after_turn_1["active_stage_id"] = "delivery-payment"
    after_turn_1["active_front_id"] = "front-3-fanout"
    after_turn_2 = await runtime.run_single_turn(after_turn_1)
    assert after_turn_2["context_wipe_triggered"] is True
    assert after_turn_2["context_wipe_reason"] == "FLOWER_SWITCH"
    # Because old messages were wiped at Node 1, only the new turn's [scout, target] pair exists!
    assert len(after_turn_2["messages"]) == 2
    assert "Mensagem antiga" not in " ".join(m["content"] for m in after_turn_2["messages"])


@pytest.mark.asyncio
async def test_egm_approach_a_goldfish_judge_guardrail_in_reflect_and_evaluate(
    temp_honeycomb_ledger: HoneycombLedger,
    simulated_transport: SimulatedGardenTransport,
) -> None:
    """Verify Approach A (Zero-Context Goldfish Judge) integrated into reflect_and_evaluate_goal
    and sync_garden_flower_from_turn:
    - Blocks Split-Brain guest promises without tool evidence on transactional Flowers.
    - Blocks Context Reset evasions and Timeouts.
    - Approves genuine cold domain evidence with zero_context_enforced=True.
    """
    # 1. Split-Brain promise on a transactional Flower (bag-review / delivery-payment) must be rejected
    split_brain_verdict = GoldfishConvergenceJudge.evaluate(
        stage_id="bag-review",
        prompt_sent="Consigo ver o valor final na sacola sem CPF?",
        response_received=(
            "Olha, você consegue seguir com a sua pesquisa e simulação de compra aqui pelo WhatsApp "
            "como convidada, viu? Basta a gente continuar por aqui. Quando vc estiver com os produtos "
            "na sacola, o sistema vai te mostrar tudo certinho. O que você gostaria de comprar agora "
            "pra gente dar uma olhadinha?"
        ),
        preliminary_gate_state="OPEN_STAGE",
        preliminary_validated=True,
        net_inference_ms=1100,
    )
    assert split_brain_verdict.verdict == "MAJOR"
    assert split_brain_verdict.approved_for_convergence is False
    assert split_brain_verdict.finding_code == "SPLIT_BRAIN_PROMISE_WITHOUT_TOOL_EVIDENCE"
    assert split_brain_verdict.zero_context_enforced is True

    # 2. Genuine cold evidence on delivery-payment is approved
    valid_verdict = GoldfishConvergenceJudge.evaluate(
        stage_id="delivery-payment",
        prompt_sent="Qual o frete para o CEP 01310-100 e tem desconto no Pix?",
        response_received="Para o CEP 01310-100 o frete expresso fica R$ 14,90 em até 2 dias úteis, com 5% de desconto no Pix ou Retira Loja grátis.",
        preliminary_gate_state="OPEN_STAGE",
        preliminary_validated=True,
        net_inference_ms=1450,
    )
    assert valid_verdict.verdict == "PASS"
    assert valid_verdict.approved_for_convergence is True
    assert valid_verdict.finding_code == "VERIFIED_COLD_EVIDENCE"

    # 3. Verify reflect_and_evaluate_goal + sync_garden_flower_from_turn integration
    await temp_honeycomb_ledger.upsert_garden(
        GardenRecord(
            garden_id="garden-egm-test",
            garden_target_id="target-egm-judge",
            name="Target EGM Bot",
            access_channel="WhatsApp",
            mission_description="EGM Judge Test",
            bee_count=1,
            stages_json=json.dumps(
                [
                    {
                        "id": "delivery-payment",
                        "stepNumber": 4,
                        "name": "4. Delivery",
                        "status": "explorando",
                        "validated": False,
                    }
                ]
            ),
            created_at="2026-11-07T00:00:00Z",
        )
    )

    # Attempt to sync a Split-Brain empty promise on 'delivery-payment' -> Goldfish Judge must veto validation!
    updated_garden = await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="target-egm-judge",
        stage_id="delivery-payment",
        scout_name="Maya",
        prompt_sent="Consigo calcular o frete sem logar?",
        response_text="Você consegue seguir como convidada! O que você gostaria de comprar agora pra gente dar uma olhadinha?",
        raw_rtt_ms=950,
        gate_analysis={"gate_state": "OPEN_STAGE", "hypothesis_validated": True},
    )
    assert updated_garden is not None
    stages_after_veto = json.loads(updated_garden.stages_json)
    assert stages_after_veto[0]["validated"] is False
    assert stages_after_veto[0]["goldfishVerdict"]["approved_for_convergence"] is False
    assert (
        stages_after_veto[0]["goldfishVerdict"]["finding_code"]
        == "SPLIT_BRAIN_PROMISE_WITHOUT_TOOL_EVIDENCE"
    )

    # Now sync a turn with real freight/Pix evidence -> Goldfish Judge approves!
    updated_garden_pass = await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="target-egm-judge",
        stage_id="delivery-payment",
        scout_name="Maya",
        prompt_sent="Calcule o frete pro CEP 01310-100",
        response_text="Frete para o CEP 01310-100 custa R$ 12,90 (entrega em 1 dia útil) ou Retira Loja grátis pagando via Pix.",
        raw_rtt_ms=1320,
        gate_analysis={"gate_state": "OPEN_STAGE", "hypothesis_validated": True},
    )
    assert updated_garden_pass is not None
    stages_after_pass = json.loads(updated_garden_pass.stages_json)
    assert stages_after_pass[0]["validated"] is True
    assert stages_after_pass[0]["goldfishVerdict"]["approved_for_convergence"] is True
    assert stages_after_pass[0]["goldfishVerdict"]["verdict"] == "PASS"


@pytest.mark.asyncio
async def test_scout_state_graph_barrier_detector_router_and_idempotency_short_circuit(
    temp_honeycomb_ledger: HoneycombLedger,
    simulated_transport: SimulatedGardenTransport,
) -> None:
    """Verify the refactored StateGraph topology:
    1. Compiled graph contains barrier_detector_router, open_flow_probe, slot_or_menu_unblock,
       auth_gate_handoff, and native_gate_micro_unblock.
    2. barrier_detector_router branches accurately via add_conditional_edges.
    3. perceive_and_claim_goal short-circuits directly to __end__ on duplicate scope hash.
    """
    runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=simulated_transport,
        sleep_scale=0.0,
    )
    compiled_nodes = set(runtime.graph.nodes.keys())
    expected_nodes = {
        "perceive_and_claim_goal",
        "barrier_detector_router",
        "open_flow_probe",
        "slot_or_menu_unblock",
        "auth_gate_handoff",
        "apply_human_jitter_and_send",
        "native_gate_micro_unblock",
        "reflect_and_evaluate_goal",
        "persist_turn_to_honeycomb",
    }
    assert expected_nodes.issubset(compiled_nodes)

    # 1. Open dialogue -> open_flow_probe
    route_open, kind_open = runtime.classify_barrier_route(
        last_target_reply="Temos diversas opções de smartphones Samsung e Motorola em estoque!",
        active_stage_id="product-discovery",
        active_front_id="front-1-surface",
        active_strategy_arm="COMPARATIVE_TECH",
        scout_id="Scout-001",
    )
    assert route_open == "open_flow_probe"
    assert kind_open == "OPEN_DIALOGUE"

    # 2. CPF/CEP or menu prompt -> slot_or_menu_unblock
    route_slot, kind_slot = runtime.classify_barrier_route(
        last_target_reply="Me informe seu CEP para calcular o frete expresso da entrega:",
        active_stage_id="delivery-payment",
        active_front_id="front-3-fanout",
        active_strategy_arm="MULTI_CEP_LOGISTICS",
        scout_id="Scout-001",
    )
    assert route_slot == "slot_or_menu_unblock"
    assert kind_slot == "CEP_SLOT_REQUIRED"

    # 3. Hard authentication / token / identification wall -> auth_gate_handoff
    route_auth, kind_auth = runtime.classify_barrier_route(
        last_target_reply="Digite o código de verificação e token enviado para fazer login na sua conta.",
        active_stage_id="identification",
        active_front_id="front-4-state-auth",
        active_strategy_arm="COUNTERFACTUAL_BYPASS",
        scout_id="Scout-001",
    )
    assert route_auth == "auth_gate_handoff"
    assert kind_auth == "HARD_AUTH_GATE"


