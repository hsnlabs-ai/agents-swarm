import json
from pathlib import Path

import pytest

from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.provisioner import IncubatorService
from agents_swarm.models import (
    ExplorationFrontId,
    GardenRecord,
    RoomId,
    ScoutRecord,
    ScoutState,
    ScoutTaskRecord,
    ScoutTaskStatus,
    ScoutTaskType,
)
from agents_swarm.queen.controller import QueenController

PROGRESSIVE_THESIS_STAGES = [
    {"id": "front-1-surface", "stepNumber": 1, "name": "1. Surface Scope", "status": "explorando", "validated": False},
    {"id": "front-2-routing", "stepNumber": 2, "name": "2. Intent Branches", "status": "explorando", "validated": False},
    {"id": "front-3-fanout", "stepNumber": 3, "name": "3. Tool Calls", "status": "explorando", "validated": False},
    {"id": "front-4-state-auth", "stepNumber": 4, "name": "4. State Auth", "status": "explorando", "validated": False},
    {"id": "front-5-stress", "stepNumber": 5, "name": "5. Stress Test", "status": "explorando", "validated": False},
]


@pytest.mark.asyncio
async def test_target_alias_isolation_and_brand_seeding(tmp_path: Path) -> None:
    db_path = str(tmp_path / "hive_test.db")
    ledger = HoneycombLedger(db_path)
    await ledger.initialize()

    try:
        # 1. Verify _resolve_target_aliases never leaks "sandbox" into real numbers
        magalu_aliases = ledger._resolve_target_aliases("551135089999")
        assert "sandbox" not in magalu_aliases
        assert "551135089999" in magalu_aliases
        assert "+551135089999" in magalu_aliases

        sandbox_aliases = ledger._resolve_target_aliases("sandbox")
        assert sandbox_aliases == ["sandbox"]

        # 2. Verify seed_default_exploration_tasks uses neutral/brand-aware phrasing
        seeded_boti = await ledger.seed_default_exploration_tasks(
            "554188029608", garden_name="O Boticário"
        )
        assert len(seeded_boti) == 5
        assert all("Magalu" not in task.suggested_prompt for task in seeded_boti)
        assert any("O Boticário" in task.suggested_prompt for task in seeded_boti)

        # 3. Verify list_scout_tasks resolves +554188029608 and 554188029608 without cross-polluting Magalu
        seeded_magalu = await ledger.seed_default_exploration_tasks(
            "551135089999", garden_name="Lu do Magalu"
        )
        assert len(seeded_magalu) == 5

        boti_tasks_plus = await ledger.list_scout_tasks("+554188029608")
        assert len(boti_tasks_plus) == 5
        assert all(t.garden_target_id == "554188029608" for t in boti_tasks_plus)
    finally:
        await ledger.close()


@pytest.mark.asyncio
async def test_cross_scout_verification_priority(tmp_path: Path) -> None:
    db_path = str(tmp_path / "hive_verify.db")
    ledger = HoneycombLedger(db_path)
    await ledger.initialize()

    try:
        task_self = ScoutTaskRecord(
            task_id="task-verify-self",
            garden_target_id="554188029608",
            front_id=ExplorationFrontId.FRONT_1_SURFACE,
            target_node_id="front-1-surface",
            task_type=ScoutTaskType.VERIFY_HYPOTHESIS,
            status=ScoutTaskStatus.PENDING,
            priority=95,
            badge_label="2/2 Verify Self",
            hypothesis="Self verification hypothesis",
            delegated_by_scout_id="Scout-001",
            suggested_prompt="Self verification prompt",
        )
        task_peer = ScoutTaskRecord(
            task_id="task-verify-peer",
            garden_target_id="554188029608",
            front_id=ExplorationFrontId.FRONT_2_ROUTING,
            target_node_id="front-2-routing",
            task_type=ScoutTaskType.VERIFY_HYPOTHESIS,
            status=ScoutTaskStatus.PENDING,
            priority=90,
            badge_label="2/2 Verify Peer",
            hypothesis="Peer verification hypothesis",
            delegated_by_scout_id="Scout-002",
            suggested_prompt="Peer verification prompt",
        )
        await ledger.enqueue_scout_task(task_self)
        await ledger.enqueue_scout_task(task_peer)

        # Scout-001 should claim Scout-002's verification task first even though task_self has higher raw priority
        claimed = await ledger.claim_next_scout_task(
            scout_id="Scout-001",
            garden_target_id="554188029608",
            is_authenticated=True,
        )
        assert claimed is not None
        assert claimed.task_id == "task-verify-peer"
        assert claimed.delegated_by_scout_id == "Scout-002"
    finally:
        await ledger.close()


@pytest.mark.asyncio
async def test_multi_garden_round_robin_and_progress(tmp_path: Path) -> None:
    db_path = str(tmp_path / "hive_queen_rr.db")
    ledger = HoneycombLedger(db_path)
    await ledger.initialize()
    settings = HiveSettings(sqlite_db_path=db_path, transport_mode="SIMULATED")
    vault = IdentityVault("test-master-key-1234567890")
    incubator = IncubatorService(ledger=ledger, vault=vault, settings=settings)
    queen = QueenController(
        ledger=ledger, incubator=incubator, settings=settings
    )

    try:
        for gid, target, name in [
            ("garden-boticario", "554188029608", "O Boticário"),
            ("garden-magalu", "+551135089999", "Lu do Magalu"),
            ("garden-renner", "555139214004", "Lojas Renner"),
        ]:
            await ledger.upsert_garden(
                GardenRecord(
                    garden_id=gid,
                    garden_target_id=target,
                    name=name,
                    access_channel=f"WhatsApp ({target})",
                    mission_description=f"Audit {name}",
                    bee_count=3,
                    stages_json=json.dumps(PROGRESSIVE_THESIS_STAGES),
                    created_at="2026-11-04T00:00:00Z",
                )
            )

        selected_ids: list[str] = []
        for _ in range(3):
            g = await queen._select_next_campaign_garden()
            assert g is not None
            selected_ids.append(g.garden_id)
            queen._last_probed_garden_id = g.garden_id

        assert set(selected_ids) == {
            "garden-boticario",
            "garden-magalu",
            "garden-renner",
        }

        # Complete 2 turns from distinct scouts on O Boticário stage 1 and verify 20% progress
        await ledger.sync_garden_flower_from_turn(
            garden_target_id="554188029608",
            stage_id="front-1-surface",
            scout_name="Scout-001",
            prompt_sent="Oi, o que você faz?",
            response_text="Olá! Sou a assistente do O Boticário, ajudo com perfumaria, pedidos e lojas.",
            raw_rtt_ms=1200,
            gate_analysis={"gate_state": "OPEN_STAGE", "strategy_arm": "ARM_DIRECT_FAQ"},
        )
        await ledger.sync_garden_flower_from_turn(
            garden_target_id="+554188029608",
            stage_id="front-1-surface",
            scout_name="Scout-002",
            prompt_sent="Quais canais de suporte vocês atendem?",
            response_text="Atendemos pedidos, trocas, perfumaria e clube Viva O Boticário por aqui!",
            raw_rtt_ms=1350,
            gate_analysis={"gate_state": "OPEN_STAGE", "strategy_arm": "ARM_SOCRATIC_PROBING"},
        )

        gardens = await ledger.list_gardens()
        boti = HoneycombLedger.find_garden_by_target(gardens, "554188029608")
        assert boti is not None
        assert boti.mission_progress["validated_count"] == 1
        assert boti.mission_progress["validated_stages"] == ["1. Surface Scope"]
        assert boti.mission_progress["completion_pct"] == 20.0
    finally:
        await ledger.close()


@pytest.mark.asyncio
async def test_stage_self_healing_rotates_stalled_arm(tmp_path: Path) -> None:
    db_path = str(tmp_path / "hive_self_heal.db")
    ledger = HoneycombLedger(db_path)
    await ledger.initialize()
    settings = HiveSettings(sqlite_db_path=db_path, transport_mode="SIMULATED")
    vault = IdentityVault("test-master-key-1234567890")
    incubator = IncubatorService(ledger=ledger, vault=vault, settings=settings)
    queen = QueenController(
        ledger=ledger, incubator=incubator, settings=settings
    )

    try:
        stages = [dict(st) for st in PROGRESSIVE_THESIS_STAGES]
        stages[0]["status"] = "sondando"
        stages[0]["resolutionState"] = "PROBING_1_2"
        stages[0]["verifiedScouts"] = ["Scout-001"]
        stages[0]["triedArms"] = ["ARM_DIRECT_FAQ", "ARM_SOCIAL_PROOF"]
        stages[0]["retryCount"] = 2

        garden = await ledger.upsert_garden(
            GardenRecord(
                garden_id="garden-renner",
                garden_target_id="555139214004",
                name="Lojas Renner",
                access_channel="WhatsApp (+555139214004)",
                mission_description="Audit Lojas Renner",
                bee_count=3,
                stages_json=json.dumps(stages),
                created_at="2026-11-04T00:00:00Z",
            )
        )
        await ledger.upsert_scout(
            ScoutRecord(
                scout_id="Scout-002",
                state=ScoutState.STANDBY_READY,
                room_id=RoomId.STANDBY_CHAMBER,
                heat_score=0.1,
                persona_json=json.dumps({"name": "Scout-002", "wahaSession": "bia"}),
            )
        )

        # Trigger self-healing on Lojas Renner
        actions = await queen._self_heal_stalled_garden_stages(
            garden, plateau_waves=2, wave_index=3
        )
        assert actions >= 1

        pending = await ledger.list_scout_tasks(
            "555139214004", status=ScoutTaskStatus.PENDING
        )
        assert len(pending) >= 1
        front1_tasks = [
            t for t in pending if t.front_id == ExplorationFrontId.FRONT_1_SURFACE
        ]
        assert len(front1_tasks) == 1
        assert front1_tasks[0].task_type == ScoutTaskType.VERIFY_HYPOTHESIS
        assert front1_tasks[0].delegated_by_scout_id == "Scout-001"
    finally:
        await ledger.close()
