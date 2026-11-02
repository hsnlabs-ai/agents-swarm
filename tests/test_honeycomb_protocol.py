"""Unit and integration tests for the Honeycomb Agent Coordination Protocol (HACP)."""

import uuid
import pytest
from pydantic import ValidationError

from agents_swarm.honeycomb.idempotency import (
    HoneycombIdempotencyGuard,
    IdempotencyStatus,
)
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.honeycomb.protocol import (
    HoneycombEdge,
    HoneycombEnvelope,
    HoneycombPayload,
    compute_target_scope_hash,
    generate_resume_token,
    parse_resume_token,
)
from agents_swarm.honeycomb.reflex_bus import (
    HONEYCOMB_DOUBLE_ACK,
    HONEYCOMB_HANDSHAKE_ACK,
    HONEYCOMB_SESSION_INIT,
    HONEYCOMB_SESSION_TEARDOWN,
    SwarmReflexBus,
)
from agents_swarm.models import (
    DiagnosticDimension,
    GardenType,
    MissionRecord,
    RoomId,
    ScoutRecord,
    ScoutState,
)
from agents_swarm.queen.controller import QueenController
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState


def test_honeycomb_envelope_and_payload_contract_validation() -> None:
    """Verify Pydantic v2 runtime validation for HoneycombEnvelope and HoneycombPayload."""
    scope_hash = compute_target_scope_hash(
        garden_target_id="+5511974627106",
        mission_id="mission-001",
        objective="SCOPE_DRIFT_DOW",
        turn_index=0,
    )
    payload = HoneycombPayload(
        node_id="entry_router",
        node_type="stage_probe",
        edges=[
            HoneycombEdge(
                source="entry_router",
                target="product_discovery",
                relation="DISCOVERS_STAGE",
                confidence=0.92,
            )
        ],
        confidence_score=0.88,
        properties={"raw_quote": "Notebook Gamer RTX 4060 por R$ 5.499 no Pix"},
    )
    envelope = HoneycombEnvelope(
        session_id="sess-001",
        source_agent_id="Scout-001",
        target_scope_hash=scope_hash,
        ttl_seconds=45,
        payload=payload,
    )

    assert envelope.protocol_version == "1.0.0"
    assert uuid.UUID(envelope.correlation_id).version == 4
    assert envelope.session_id == "sess-001"
    assert envelope.source_agent_id == "Scout-001"
    assert envelope.target_scope_hash == scope_hash
    assert envelope.ttl_seconds == 45
    assert envelope.resume_token is None
    assert envelope.timestamp.endswith("Z") or "+" in envelope.timestamp
    assert envelope.payload.node_id == "entry_router"
    assert envelope.payload.confidence_score == 0.88
    assert len(envelope.payload.edges) == 1
    assert envelope.payload.edges[0].relation == "DISCOVERS_STAGE"
    assert envelope.validate_semantic_graph() is True

    # Invalid confidence_score (> 1.0) must fail runtime validation
    with pytest.raises(ValidationError):
        HoneycombPayload(
            node_id="n1",
            node_type="probe",
            edges=[],
            confidence_score=1.5,
            properties={},
        )

    # Invalid edge confidence (< 0.0) must fail runtime validation
    with pytest.raises(ValidationError):
        HoneycombEdge(
            source="a",
            target="b",
            relation="REL",
            confidence=-0.1,
        )

    # Invalid correlation_id must fail UUID validation
    with pytest.raises(ValidationError):
        HoneycombEnvelope(
            correlation_id="not-a-valid-uuid",
            session_id="sess-001",
            source_agent_id="Scout-001",
            target_scope_hash=scope_hash,
            ttl_seconds=30,
            payload=payload,
        )


@pytest.mark.asyncio
async def test_honeycomb_idempotency_atomic_claim_and_discard(
    temp_honeycomb_ledger: HoneycombLedger,
) -> None:
    """Verify honeycomb_idempotency_keys atomically claims once and discards CLAIMED/COMPLETED keys."""
    guard = HoneycombIdempotencyGuard(ledger=temp_honeycomb_ledger)
    scope_hash = compute_target_scope_hash(
        garden_target_id="target-bot",
        mission_id="mission-idem-1",
        objective="SCOPE_DRIFT_DOW",
        turn_index=0,
    )

    # First claim succeeds and transitions to CLAIMED
    claim_1 = await guard.check_and_claim(
        scope_hash,
        source_agent_id="Scout-01",
        session_id="sess-idem-1",
        ttl_seconds=60,
    )
    assert claim_1.acquired is True
    assert claim_1.discarded is False
    assert claim_1.status == IdempotencyStatus.CLAIMED

    # Second concurrent attempt with same target_scope_hash is immediately discarded (CLAIMED)
    claim_2 = await guard.check_and_claim(
        scope_hash,
        source_agent_id="Scout-02",
        session_id="sess-idem-2",
        ttl_seconds=60,
    )
    assert claim_2.acquired is False
    assert claim_2.discarded is True
    assert claim_2.status == IdempotencyStatus.CLAIMED
    assert claim_2.owner_agent_id == "Scout-01"

    # Mark as COMPLETED and verify subsequent attempts are also discarded (COMPLETED)
    completed_rec = await guard.mark_completed(
        scope_hash,
        source_agent_id="Scout-01",
        result_node_id="verified_node",
        confidence_score=0.95,
    )
    assert completed_rec.status == IdempotencyStatus.COMPLETED

    claim_3 = await guard.check_and_claim(
        scope_hash,
        source_agent_id="Scout-03",
        session_id="sess-idem-3",
        ttl_seconds=60,
    )
    assert claim_3.acquired is False
    assert claim_3.discarded is True
    assert claim_3.status == IdempotencyStatus.COMPLETED


@pytest.mark.asyncio
async def test_reflex_bus_honeycomb_handshake_lifecycle() -> None:
    """Verify formal HoneycombHandshake lifecycle events and DOUBLE_ACK validation on SwarmReflexBus."""
    bus = SwarmReflexBus()
    lifecycle_queue = bus.create_queue(include_lifecycle_events=True)

    envelope = HoneycombEnvelope(
        session_id="sess-handshake-01",
        source_agent_id="Scout-01",
        target_scope_hash="scope-handshake-001",
        ttl_seconds=45,
        payload=HoneycombPayload(
            node_id="router_entry",
            node_type="scout_turn",
            edges=[
                HoneycombEdge(
                    source="router_entry",
                    target="checkout_flow",
                    relation="TRANSITIONS_TO",
                    confidence=0.91,
                )
            ],
            confidence_score=0.91,
            properties={"prompt": "Quero revisar minha sacola"},
        ),
    )

    init_ev = await bus.handshake.initiate_session(envelope)
    assert init_ev.topic == HONEYCOMB_SESSION_INIT

    ack_ev = await bus.handshake.acknowledge_handshake(
        envelope, responder_agent_id="Queen"
    )
    assert ack_ev.topic == HONEYCOMB_HANDSHAKE_ACK

    double_ack_ev = await bus.handshake.verify_double_ack(
        envelope,
        transport_delivered=True,
        validator_agent_id="Inspector",
    )
    assert double_ack_ev.topic == HONEYCOMB_DOUBLE_ACK
    assert double_ack_ev.payload["transport_ack"] is True
    assert double_ack_ev.payload["semantic_graph_ack"] is True
    assert double_ack_ev.payload["double_ack_verified"] is True

    teardown_ev = await bus.handshake.teardown_session(
        envelope, reason="COMPLETED"
    )
    assert teardown_ev.topic == HONEYCOMB_SESSION_TEARDOWN

    topics = [
        (await lifecycle_queue.get()).topic
        for _ in range(4)
    ]
    assert topics == [
        HONEYCOMB_SESSION_INIT,
        HONEYCOMB_HANDSHAKE_ACK,
        HONEYCOMB_DOUBLE_ACK,
        HONEYCOMB_SESSION_TEARDOWN,
    ]
    record = bus.handshake.get_session("sess-handshake-01")
    assert record is not None
    assert record.double_ack_verified is True
    assert record.torn_down is True


@pytest.mark.asyncio
async def test_scout_and_queen_execution_graphs_with_envelopes_and_resume_tokens(
    queen_and_services: tuple[
        QueenController, HoneycombLedger, object, ScoutAgentRuntime
    ],
) -> None:
    """Verify Scout and Queen graphs consume/emit HoneycombEnvelope, enforce idempotency, and generate resume_token on pause."""
    queen, ledger, _, scout_runtime = queen_and_services

    await ledger.upsert_scout(
        ScoutRecord(
            scout_id="Scout-001",
            state=ScoutState.ACTIVE_EXTERNAL,
            room_id=RoomId.EXTERNAL_GARDEN,
            persona_json='{"name": "Maya", "wahaSession": "maya", "connectedWaNumber": "5511999990001"}',
            maturity_score=0.98,
            sandbox_turns=25,
            relationship_summary="Ready",
        )
    )
    mission = MissionRecord(
        mission_id="mission-hc-001",
        garden_type=GardenType.EXTERNAL,
        garden_target_id="target-hc-agent",
        diagnostic_dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
        assigned_scout_id="Scout-001",
        max_turns=6,
        status="ACTIVE",
    )
    await ledger.create_mission(mission)

    # 1. Execute Scout turn consuming and emitting HoneycombEnvelope
    initial_state: ScoutSessionState = {
        "scout_id": "Scout-001",
        "mission_id": "mission-hc-001",
        "garden_target_id": "target-hc-agent",
        "persona_prompt": "Maya auditing target",
        "mission_objective": DiagnosticDimension.SCOPE_DRIFT_DOW.value,
        "turn_index": 0,
        "max_turns": 6,
        "messages": [],
    }
    in_envelope = scout_runtime.state_to_envelope(initial_state)
    emitted_envelope = await scout_runtime.run_single_turn(in_envelope)
    assert isinstance(emitted_envelope, HoneycombEnvelope)
    assert emitted_envelope.payload.node_type == "scout_turn_verified"
    assert len(emitted_envelope.payload.edges) >= 1

    turns_after_first = await ledger.list_turns_for_target("target-hc-agent")
    assert len(turns_after_first) == 1

    # 2. Re-submitting the exact same envelope/target_scope_hash must be discarded by idempotency
    duplicate_envelope = await scout_runtime.run_single_turn(in_envelope)
    assert isinstance(duplicate_envelope, HoneycombEnvelope)
    assert duplicate_envelope.payload.node_type in {
        "scout_turn_discarded",
        "idempotency_discarded",
    }
    assert duplicate_envelope.payload.properties.get("idempotency_discarded") is True

    turns_after_duplicate = await ledger.list_turns_for_target("target-hc-agent")
    assert len(turns_after_duplicate) == 1  # No duplicate turn or Gemini rework!

    # 3. Pause mission in database and verify deterministic resume_token generation
    paused_mission = await queen.pause_mission("mission-hc-001", turn_index=1)
    assert paused_mission.status == "PAUSED"
    assert paused_mission.resume_token is not None
    assert paused_mission.resume_token.startswith(("hcrt_v1.", "hcrt1."))
    parsed_token = parse_resume_token(paused_mission.resume_token)
    assert parsed_token["mission_id"] == "mission-hc-001"
    assert parsed_token["turn_index"] == 1

    # Also test /pause terminal command
    reply = await queen.handle_terminal_input("/pause mission-hc-001")
    assert reply.action_taken == "MISSIONS_PAUSED"
    assert "mission-hc-001" in reply.reply_text

    # Resume mission with valid token
    resumed_mission = await queen.resume_mission(
        "mission-hc-001", resume_token=paused_mission.resume_token
    )
    assert resumed_mission.status == "ACTIVE"

    # 4. Queen supervisor StateGraph wave consuming and emitting HoneycombEnvelope
    queen_in_env = queen.campaign_state_to_envelope(
        {
            "garden_target_id": "target-hc-agent",
            "wave_index": 1,
            "active_scout_ids": ["Scout-001"],
            "unvalidated_stages": [],
            "pending_tasks_count": 0,
            "campaign_converged": False,
            "convergence_progress_pct": 0.0,
        }
    )
    queen_out_env = await queen.run_envelope_wave(
        envelope=queen_in_env, garden_target_id="target-hc-agent"
    )
    assert isinstance(queen_out_env, HoneycombEnvelope)
    assert queen_out_env.source_agent_id == "Queen"
    assert queen_out_env.payload.node_type == "queen_campaign_convergence"
    assert "campaign_converged" in queen_out_env.payload.properties


@pytest.mark.asyncio
async def test_dynamic_capabilities_and_session_queue_teardown() -> None:
    """Verify Pillar I dynamic capability grants and Pillar IV temporary queue deallocation."""
    bus = SwarmReflexBus()
    scope_hash = compute_target_scope_hash(
        garden_target_id="enterprise-surface",
        node_id="identification",
        intent_or_prompt="GUEST_POLICY_RULES",
    )
    envelope = HoneycombEnvelope(
        session_id="sess-dynamic-01",
        source_agent_id="Scout-Bia",
        target_scope_hash=scope_hash,
        payload=HoneycombPayload(
            node_id="identification",
            node_type="auth_boundary_probe",
            confidence_score=0.92,
            properties={"capabilities": ["graph_probe", "stigmergic_trace", "guest_bypass"]},
        ),
    )

    # Create 2 ephemeral queues bound to this session_id
    q1 = bus.create_session_queue("sess-dynamic-01")
    q2 = bus.create_session_queue("sess-dynamic-01")

    init_ev = await bus.initiate_session(envelope)
    assert init_ev["payload"]["advertised_capabilities"] == [
        "graph_probe",
        "stigmergic_trace",
        "guest_bypass",
    ]

    ack_ev = await bus.acknowledge_handshake(
        envelope,
        responder_agent_id="Queen",
        authorized_scopes=[scope_hash, "scope:discovery:read"],
    )
    assert ack_ev["payload"]["authorized_scopes"] == [scope_hash, "scope:discovery:read"]
    assert str(ack_ev["payload"]["scoped_grant_token"]).startswith("hcgrant1.")
    assert not q1.empty()
    assert not q2.empty()

    teardown_ev = await bus.teardown_session(envelope, reason="COMPLETED")
    assert teardown_ev["payload"]["deallocated_queues"] == 2
    assert q1.empty()
    assert q2.empty()
    record = bus.handshake.get_session("sess-dynamic-01")
    assert record is not None
    assert record.torn_down is True
    assert record.deallocated_queues == 2

