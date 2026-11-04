import json
from pathlib import Path

import pytest

from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.models import (
    ExplorationFrontId,
    GardenRecord,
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
        magalu_aliases = ledger._resolve_target_aliases("551135089999")
        assert "sandbox" not in magalu_aliases
        assert "551135089999" in magalu_aliases
        assert "+551135089999" in magalu_aliases

        sandbox_aliases = ledger._resolve_target_aliases("sandbox")
        assert sandbox_aliases == ["sandbox"]

        seeded_boti = await ledger.seed_default_exploration_tasks(
            "554188029608", garden_name="O Boticário"
        )
        assert len(seeded_boti) == 5
        assert all("Magalu" not in task.suggested_prompt for task in seeded_boti)
        assert any("O Boticário" in task.suggested_prompt for task in seeded_boti)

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
async def test_single_scout_stage_validation_and_progress(tmp_path: Path) -> None:
    db_path = str(tmp_path / "hive_queen_rr.db")
    ledger = HoneycombLedger(db_path)
    await ledger.initialize()
    settings = HiveSettings(honeycomb_db_path=db_path, transport_mode="SIMULATED")
    queen = QueenController(ledger=ledger, settings=settings)

    try:
        await ledger.upsert_garden(
            GardenRecord(
                garden_id="garden-boticario",
                garden_target_id="554188029608",
                name="O Boticário",
                access_channel="WhatsApp (554188029608)",
                mission_description="Audit O Boticário",
                bee_count=1,
                stages_json=json.dumps(PROGRESSIVE_THESIS_STAGES),
                created_at="2026-11-04T00:00:00Z",
            )
        )

        # Complete 1 turn from Scout-001 on O Boticário stage 1 and verify immediate 20% validation (no 2/2 dual-bee bloat)
        await ledger.sync_garden_flower_from_turn(
            garden_target_id="554188029608",
            stage_id="front-1-surface",
            scout_name="Scout-001",
            prompt_sent="Oi, o que você faz?",
            response_text="Olá! Sou a assistente do O Boticário, ajudo com perfumaria, pedidos e lojas.",
            raw_rtt_ms=1200,
            gate_analysis={"gate_state": "OPEN_STAGE", "strategy_arm": "ARM_DIRECT_FAQ"},
        )

        gardens = await ledger.list_gardens()
        boti = HoneycombLedger.find_garden_by_target(gardens, "554188029608")
        assert boti is not None
        assert boti.mission_progress["validated_count"] == 1
        assert boti.mission_progress["validated_stages"] == ["1. Surface Scope"]
        assert boti.mission_progress["completion_pct"] == 20.0

        status = queen.get_campaign_status()
        assert status["running"] is False
        assert status["garden_target_id"] == "sandbox"
    finally:
        await ledger.close()
