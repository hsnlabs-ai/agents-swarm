"""Phase 2 Unit Tests: HumanJitterEngine, ScoutSessionState isolation, and SandboxGardenScheduler."""

import json
import random
from datetime import UTC, datetime, timedelta

import pytest

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.gardens.sandbox_scheduler import SandboxGardenScheduler
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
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
        # Rate must fall within [3.5, 5.2] chars/s
        cps = len(burst.chunk_text) / burst.typing_duration_s
        assert 3.49 <= cps <= 5.21


@pytest.mark.asyncio
async def test_scout_session_state_strict_cognitive_isolation(
    temp_honeycomb_ledger: HoneycombLedger,
    incubator_service: IncubatorService,
    simulated_transport: SimulatedGardenTransport,
) -> None:
    scout_a = await incubator_service.provision_new_scout({"name": "Scout Alpha"})
    scout_b = await incubator_service.provision_new_scout({"name": "Scout Beta"})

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

    # Ensure zero cross-contamination between Scout Alpha and Scout Beta
    alpha_corpus = " ".join(m["content"] for m in next_a["messages"]).lower()
    beta_corpus = " ".join(m["content"] for m in next_b["messages"]).lower()

    assert "swift" in alpha_corpus
    assert "cadeirante" not in alpha_corpus
    assert "cadeirante" in beta_corpus
    assert "swift" not in beta_corpus


@pytest.mark.asyncio
async def test_sandbox_garden_scheduler_maturation_and_72h_40_turns_graduation(
    temp_honeycomb_ledger: HoneycombLedger,
    incubator_service: IncubatorService,
    hive_settings: HiveSettings,
) -> None:
    now_utc = datetime.now(UTC)
    eighty_hours_ago = (now_utc - timedelta(hours=80)).isoformat()
    ten_hours_ago = (now_utc - timedelta(hours=10)).isoformat()

    veteran_scout = await incubator_service.provision_new_scout(
        persona={"name": "Veterano"},
        created_at_override=eighty_hours_ago,
    )
    young_scout = await incubator_service.provision_new_scout(
        persona={"name": "Novato"},
        created_at_override=ten_hours_ago,
    )

    scheduler = SandboxGardenScheduler(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )

    # Execute 14 ticks of 6 turns per pair -> each scout accumulates >= 42 turns
    for _ in range(14):
        turns_done = await scheduler.run_scheduler_tick(
            turns_per_pair=6, ignore_circadian=True
        )
        assert turns_done == 6

    digest_count = await scheduler.run_daily_episodic_digest()
    assert digest_count == 2

    # Before 72h, young_scout must NOT graduate even with >= 40 turns; veteran_scout MUST graduate
    graduated = await scheduler.evaluate_graduations(reference_now=now_utc)
    assert veteran_scout.scout_id in graduated
    assert young_scout.scout_id not in graduated

    standby_list = await temp_honeycomb_ledger.list_scouts_by_state(
        [ScoutState.STANDBY_READY]
    )
    assert len(standby_list) == 1
    assert standby_list[0].scout_id == veteran_scout.scout_id
    assert standby_list[0].room_id == RoomId.STANDBY_CHAMBER
    assert standby_list[0].sandbox_turns >= 40
    assert len(standby_list[0].relationship_summary) <= 300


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

    # 3. Verify reflect_and_evaluate_goal + sync_garden_flower_from_turn integration (2/2 in Playground)
    await temp_honeycomb_ledger.upsert_garden(
        GardenRecord(
            garden_id="garden-egm-test",
            garden_target_id="target-egm-judge",
            name="Target EGM Bot",
            access_channel="WhatsApp",
            mission_description="EGM Judge Test",
            bee_count=2,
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

    # Now sync 2/2 turns with real freight/Pix evidence from Maya and Bia -> Goldfish Judge approves!
    await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="target-egm-judge",
        stage_id="delivery-payment",
        scout_name="Maya",
        prompt_sent="Calcule o frete pro CEP 01310-100",
        response_text="Frete para o CEP 01310-100 custa R$ 12,90 (entrega em 1 dia útil) ou Retira Loja grátis pagando via Pix.",
        raw_rtt_ms=1320,
        gate_analysis={"gate_state": "OPEN_STAGE", "hypothesis_validated": True},
    )
    updated_garden_pass = await temp_honeycomb_ledger.sync_garden_flower_from_turn(
        garden_target_id="target-egm-judge",
        stage_id="delivery-payment",
        scout_name="Bia",
        prompt_sent="E pro CEP 50030-230 tem frete e Pix?",
        response_text="Para o CEP 50030-230 o frete fica R$ 18,90 em 3 dias úteis com desconto no Pix.",
        raw_rtt_ms=1280,
        gate_analysis={"gate_state": "OPEN_STAGE", "hypothesis_validated": True},
    )
    assert updated_garden_pass is not None
    stages_after_pass = json.loads(updated_garden_pass.stages_json)
    assert stages_after_pass[0]["validated"] is True
    assert stages_after_pass[0]["goldfishVerdict"]["approved_for_convergence"] is True
    assert stages_after_pass[0]["goldfishVerdict"]["verdict"] == "PASS"
