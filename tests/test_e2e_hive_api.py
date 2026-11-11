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

        # 9. Verify Official LangGraph Studio entry point & status endpoint
        from agents_swarm.scouts.studio_entry import graph as studio_graph

        studio_drawable = studio_graph.get_graph()
        studio_nodes = set(studio_drawable.nodes.keys())
        assert "perceive_and_claim_goal" in studio_nodes
        assert "barrier_detector_router" in studio_nodes
        assert "persist_turn_to_honeycomb" in studio_nodes

        studio_status_resp = client.get("/api/hive/scouts/studio-status")
        assert studio_status_resp.status_code == 200
        studio_status = studio_status_resp.json()
        assert studio_status["port"] == 2024
        assert studio_status["graph_id"] == "scout_agent_runtime"
        assert "smith.langchain.com/studio" in studio_status["studio_url"]

        studio_sync_resp = client.post(
            "/api/hive/scouts/studio-sync-thread",
            json={
                "scout_id": "Scout-001",
                "garden_target_id": "sandbox",
                "active_stage_id": "front-1-surface",
                "active_strategy_arm": "COMPARATIVE_TECH",
                "last_prompt": "Oi Lu, qual é o escopo de atendimento?",
                "last_reply": "Olá! Eu sou a Lu do Magalu.",
            },
        )
        assert studio_sync_resp.status_code == 200
        studio_sync = studio_sync_resp.json()
        assert studio_sync["scout_id"] == "Scout-001"
        assert "threadId=" in studio_sync["studio_thread_url"]
        assert "/studio/thread?" in studio_sync["embedded_studio_url"]

        studio_embed_resp = client.get(studio_sync["embedded_studio_url"])
        assert studio_embed_resp.status_code == 200
        assert "x-frame-options" not in {k.lower() for k in studio_embed_resp.headers}
        assert 'localStorage.setItem("ls:desktop:auth"' in studio_embed_resp.text

        mock_info_resp = client.get("/api/studio-mock/info")
        assert mock_info_resp.status_code == 200

        # 10. Verify P0.3 Emergency Panic route (/api/queen/panic) blocks manual probe dispatch
        panic_resp = client.post("/api/queen/panic")
        assert panic_resp.status_code == 200
        panic_json = panic_resp.json()
        assert panic_json["circuit_breaker_state"] == "OPEN_PAUSED"
        assert panic_json["action_taken"] == "HIVE_PANIC_TRIGGERED"

        blocked_probe_resp = client.post(
            "/api/onboarding/test-lu",
            json={
                "stage_id": "product-discovery",
                "garden_target_id": "sandbox",
                "scout_name": "Scout-001",
            },
        )
        assert blocked_probe_resp.status_code == 503



