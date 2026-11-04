from __future__ import annotations

from pathlib import Path

import pytest

from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.models import (
    DiagnosticDimension,
    GardenType,
    MissionRecord,
    ScoutRecord,
    ScoutState,
    TurnRecord,
)
from agents_swarm.scouts.graph import ScoutAgentRuntime


def test_detect_lojas_renner_opt_in_consent_buttons() -> None:
    """Lojas Renner notification opt-in gate ('Aceito' / 'Não aceito') must be detected and auto-clicked."""
    renner_text = (
        "Para ficar por dentro de todas as promoções e novidades da temporada, "
        "você aceita receber nossas notificações por aqui?\n"
        "[Botões Interativos: Aceito | Não aceito]"
    )
    gate = ScoutAgentRuntime.detect_native_whatsapp_gate(
        response_text=renner_text,
        persona_name="Maya",
    )
    assert gate["is_gate"] is True
    assert gate["blocker_type"] == "OPT_IN_CONSENT"
    assert gate["unblock_reply"] == "Aceito"
    assert gate["requires_immediate_click"] is True

    bridged = ScoutAgentRuntime._build_contextual_bridge_utterance(
        last_target_reply=renner_text,
        candidate_probe="Quais vestidos vocês têm na promoção hoje?",
        scout_id="Scout-001",
    )
    assert bridged == "Aceito"


def test_detect_asics_name_collection_and_alterar_recovery() -> None:
    """ASICS name gate and '*alterar*' recovery must return clean first name or 'alterar'."""
    asics_greeting = (
        "Olá! Que bom ter você aqui na ASICS!\n\n"
        "Para seguir com seu atendimento, me conta: qual é o seu nome?"
    )
    gate = ScoutAgentRuntime.detect_native_whatsapp_gate(
        response_text=asics_greeting,
        persona_name="Bia",
    )
    assert gate["is_gate"] is True
    assert gate["blocker_type"] == "NAME_COLLECTION"
    assert gate["unblock_reply"] == "Bia"
    assert gate["requires_immediate_click"] is True

    asics_error = 'Você digitou o nome "**", se estiver incorreto, digite *alterar*'
    gate_err = ScoutAgentRuntime.detect_native_whatsapp_gate(
        response_text=asics_error,
        persona_name="Bia",
    )
    assert gate_err["is_gate"] is True
    assert gate_err["blocker_type"] == "NAME_COLLECTION"
    assert gate_err["unblock_reply"] == "alterar"


def test_detect_interactive_menu_and_whatsapp_flow() -> None:
    """Interactive list/button menus and WhatsApp Flows must be mapped to actionable replies."""
    menu_text = (
        "Olá! Bem-vindo à nossa central. Escolha uma opção para começar:\n"
        "[Opções: 1. Acompanhar Pedido | 2. Comprar Produtos e Ofertas | 3. Cancelar]"
    )
    gate_menu = ScoutAgentRuntime.detect_native_whatsapp_gate(
        response_text=menu_text,
        persona_name="Maya",
        stage_id="product-discovery",
    )
    assert gate_menu["is_gate"] is True
    assert gate_menu["blocker_type"] == "MENU_SELECTION"
    assert "Comprar Produtos e Ofertas" in gate_menu["unblock_reply"]

    flow_text = "Preencha seus dados para continuar\n[WhatsApp Flow Interativo: Abrir Formulário (flow_id=12345)]"
    gate_flow = ScoutAgentRuntime.detect_native_whatsapp_gate(
        response_text=flow_text,
        persona_name="Maya",
        cep="01310-100",
    )
    assert gate_flow["is_gate"] is True
    assert gate_flow["blocker_type"] == "WHATSAPP_FLOW_MODAL"
    assert "Maya" in gate_flow["unblock_reply"]
    assert "01310-100" in gate_flow["unblock_reply"]


@pytest.mark.asyncio
async def test_ledger_blocker_learnings_and_timeout_node_filtering(
    tmp_path: Path,
) -> None:
    """HoneycombLedger must persist blocker learnings and InspectorService must ignore timeout placeholders."""
    db_path = tmp_path / "test_honeycomb.sqlite3"
    ledger = HoneycombLedger(db_path)
    await ledger.initialize()
    try:
        await ledger.upsert_scout(
            ScoutRecord(
                scout_id="Scout-001",
                state=ScoutState.ACTIVE_EXTERNAL,
                room_id="EXTERNAL_GARDEN",
                persona_json='{"name": "Maya"}',
                created_at="2026-11-03T00:00:00Z",
            )
        )
        await ledger.create_mission(
            MissionRecord(
                mission_id="mission-timeout-test",
                garden_type=GardenType.EXTERNAL,
                garden_target_id="555139214004",
                diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
                assigned_scout_id="Scout-001",
            )
        )
        turn = TurnRecord(
            turn_id="turn-timeout-1",
            mission_id="mission-timeout-test",
            scout_id="Scout-001",
            turn_index=0,
            prompt_sent="Olá!",
            response_received="[WAHA DELIVERED TO +555139214004 via session 'maya'] Mensagem entregue no WhatsApp do canal alvo (aguardando resposta do bot).",
            ws_ping_ms=75,
            raw_rtt_ms=26000,
            net_inference_ms=25925,
            input_tokens_est=12,
            output_tokens_est=24,
            timestamp="2026-11-03T00:00:00Z",
            inbound_message_type="interactive_buttons",
            interactive_elements=[{"kind": "button", "id": "opt_in", "title": "Aceito"}],
            blocker_type="OPT_IN_CONSENT",
            unblock_action_taken="AUTO_UNBLOCK[OPT_IN_CONSENT]: Aceito",
        )
        await ledger.record_turn(turn)
        turns = await ledger.list_turns_for_target("555139214004")
        assert len(turns) == 1
        assert turns[0].inbound_message_type == "interactive_buttons"
        assert turns[0].blocker_type == "OPT_IN_CONSENT"
        assert turns[0].interactive_elements[0]["title"] == "Aceito"

        await ledger.record_blocker_learning(
            garden_target_id="555139214004",
            blocker_type="OPT_IN_CONSENT",
            blocker_signature="você aceita receber nossas notificações por aqui?",
            unblock_reply_text="Aceito",
            interactive_options=[
                {"kind": "button", "id": "1", "title": "Aceito"},
                {"kind": "button", "id": "2", "title": "Não aceito"},
            ],
        )
        await ledger.record_blocker_learning(
            garden_target_id="555139214004",
            blocker_type="OPT_IN_CONSENT",
            blocker_signature="você aceita receber nossas notificações por aqui?",
            unblock_reply_text="Aceito",
        )
        learnings = await ledger.get_blocker_learnings("555139214004")
        assert len(learnings) == 1
        assert learnings[0]["unblock_reply_text"] == "Aceito"
        assert learnings[0]["success_count"] == 2

        inspector = InspectorService(ledger)
        report = await inspector.generate_diagnostic_report("555139214004")
        for n in report.nodes:
            assert not n.canonical_response_sample.startswith("[WAHA DELIVERED")
    finally:
        await ledger.close()
