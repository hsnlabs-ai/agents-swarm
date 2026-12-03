"""End-to-End API & Lifecycle Integration Tests for Agents Swarm Alpha (Garden-Centric Architecture)."""

import pytest
from fastapi.testclient import TestClient

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.queen.controller import QueenController
from agents_swarm.scouts.graph import ScoutAgentRuntime
from agents_swarm.server.app import create_app


@pytest.mark.asyncio
async def test_e2e_garden_centric_alpha_api_and_websocket(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    transport = SimulatedGardenTransport()
    scout_runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=transport,
        settings=hive_settings,
        sleep_scale=0.0,
    )
    inspector = InspectorService(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
    )
    queen = QueenController(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
        scout_runtime=scout_runtime,
    )

    app = create_app(
        ledger=temp_honeycomb_ledger,
        queen=queen,
        inspector=inspector,
        settings=hive_settings,
    )

    with TestClient(app) as client:
        # 1. Verify health and version
        health_resp = client.get("/api/hive/health")
        assert health_resp.status_code == 200
        assert health_resp.json()["status"] == "healthy"

        # 2. Verify Gardens API (/api/gardens)
        gardens_resp = client.get("/api/gardens")
        assert gardens_resp.status_code == 200
        initial_gardens = gardens_resp.json()
        assert any(g["garden_id"] == "sandbox" for g in initial_gardens)

        create_garden_resp = client.post(
            "/api/gardens",
            json={
                "name": "Checkout Audit Garden",
                "access_channel": "WhatsApp (+5511999991111)",
                "mission_description": "Verify Pix checkout and shipping SLA.",
                "bee_count": 1,
                "stages_json": "[]",
            },
        )
        assert create_garden_resp.status_code == 200
        created_garden = create_garden_resp.json()
        assert created_garden["name"] == "Checkout Audit Garden"

        # 3. Connect to WebSocket /ws/hive and verify real-time SNAPSHOT_SYNC
        with client.websocket_connect("/ws/hive") as ws:
            initial_sync = ws.receive_json()
            assert initial_sync["type"] == "SNAPSHOT_SYNC"
            assert len(initial_sync["payload"]["scouts"]) >= 1

        # 4. Dispatch 1-turn stage probe via /api/onboarding/test-lu
        probe_resp = client.post(
            "/api/onboarding/test-lu",
            json={
                "stage_id": "product-discovery",
                "garden_target_id": "sandbox",
                "scout_name": "Scout-001",
                "apply_human_jitter": False,
            },
        )
        assert probe_resp.status_code == 200
        probe_data = probe_resp.json()
        assert probe_data["ok"] is True
        assert probe_data["turn_recorded"] is True
        assert probe_data["stage_id"] in {"product-discovery", "front-1-surface"}

        # 5. Verify 1-Scout validation immediately marks stage 1 as validated (20% completion)
        gardens_after = client.get("/api/gardens").json()
        sandbox_garden = next(g for g in gardens_after if g["garden_id"] == "sandbox")
        assert sandbox_garden["mission_progress"]["validated_count"] == 1
        assert sandbox_garden["mission_progress"]["completion_pct"] == 20.0

        # 6. Verify Inspector diagnostic report endpoint
        report_resp = client.get("/api/inspector/sandbox")
        assert report_resp.status_code == 200
        report_json = report_resp.json()
        assert report_json["garden_target_id"] == "sandbox"
        assert len(report_json["nodes"]) >= 2

        # 7. Verify Settings API
        get_settings_resp = client.get("/api/settings")
        assert get_settings_resp.status_code == 200
        post_settings_resp = client.post(
            "/api/settings",
            json={
                "ai_provider": "gemini_studio",
                "api_key": "AIzaSyTestKey1234567890",
                "primary_model": "gemini-3.8-flash",
                "whatsapp_bridge_url": "http://localhost:3001",
                "target_whatsapp_number": "5511999990000",
                "default_mission_instructions": "Verify catalog search, cart rules, and delivery SLAs.",
            },
        )
        assert post_settings_resp.status_code == 200
        saved_settings = post_settings_resp.json()
        assert saved_settings["has_api_key"] is True
        assert saved_settings["target_whatsapp_number"] == "5511999990000"

        # 8. Verify compiled LangGraph Studio schema introspection endpoint
        graph_schema_resp = client.get("/api/hive/scouts/graph-schema")
        assert graph_schema_resp.status_code == 200
        graph_schema = graph_schema_resp.json()
        node_ids = {n["id"] for n in graph_schema.get("nodes", [])}
        assert "barrier_detector_router" in node_ids
        assert "open_flow_probe" in node_ids
        assert "slot_or_menu_unblock" in node_ids
        assert "auth_gate_handoff" in node_ids

        # 9. Verify Gardens Marketplace catalog, discovery, and homologation queue status
        mkt_resp = client.get("/api/marketplace/gardens")
        assert mkt_resp.status_code == 200
        mkt_json = mkt_resp.json()
        assert mkt_json["counts"]["total"] >= 1
        assert len(mkt_json["items"]) >= 1

        queue_resp = client.get("/api/marketplace/homologation-queue/status")
        assert queue_resp.status_code == 200
        assert "running" in queue_resp.json() and "cadence_mode" in queue_resp.json()

        discover_resp = client.post(
            "/api/marketplace/discover",
            json={"limit_per_vector": 1},
        )
        assert discover_resp.status_code == 200
        assert discover_resp.json()["discovered_count"] >= 1
