"""Unit and API tests for Playground-isolated Incubator Headless Computer Use."""

import base64
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.computer_use import (
    IncubatorComputerUseService,
    SimulatedIncubatorBrowser,
    discover_local_chrome_binary,
    validate_incubator_target_url,
)
from agents_swarm.server.app import create_app


def test_validate_incubator_target_url_enforces_scheme_and_allowlist() -> None:
    assert (
        validate_incubator_target_url("http://127.0.0.1:3001/", "127.0.0.1,localhost")
        == "http://127.0.0.1:3001/"
    )
    assert (
        validate_incubator_target_url("http://localhost:3001/health", "127.0.0.1,localhost")
        == "http://localhost:3001/health"
    )
    with pytest.raises(ValueError, match="scheme"):
        validate_incubator_target_url("file:///etc/passwd", "127.0.0.1,localhost")
    with pytest.raises(ValueError, match="blocked"):
        validate_incubator_target_url("http://169.254.169.254/latest", "127.0.0.1,localhost")
    with pytest.raises(ValueError, match="blocked"):
        validate_incubator_target_url("https://example.com/", "127.0.0.1,localhost")


def test_discover_local_chrome_binary_accepts_explicit_executable(tmp_path: Path) -> None:
    fake_bin = tmp_path / "fake-chrome"
    fake_bin.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    fake_bin.chmod(0o755)
    assert discover_local_chrome_binary(str(fake_bin)) == str(fake_bin)


@pytest.mark.asyncio
async def test_computer_use_service_blocks_non_playground_and_disabled_flag(
    temp_honeycomb_ledger: HoneycombLedger,
) -> None:
    alpha_cfg = HiveSettings(
        hive_edition="alpha",
        enable_incubator_computer_use=True,
        incubator_cu_mode="simulated",
    )
    alpha_service = IncubatorComputerUseService(
        settings=alpha_cfg,
        ledger=temp_honeycomb_ledger,
    )
    with pytest.raises(PermissionError, match="playground"):
        await alpha_service.run_bridge_session_probe(scout_id="maya")

    disabled_cfg = HiveSettings(
        hive_edition="playground",
        enable_incubator_computer_use=False,
        incubator_cu_mode="simulated",
    )
    disabled_service = IncubatorComputerUseService(
        settings=disabled_cfg,
        ledger=temp_honeycomb_ledger,
    )
    with pytest.raises(PermissionError, match="disabled"):
        await disabled_service.run_bridge_session_probe(scout_id="maya")


@pytest.mark.asyncio
async def test_simulated_probe_and_reconnect_record_work_log(
    temp_honeycomb_ledger: HoneycombLedger,
) -> None:
    cfg = HiveSettings(
        hive_edition="playground",
        enable_incubator_computer_use=True,
        incubator_cu_mode="simulated",
    )
    service = IncubatorComputerUseService(
        settings=cfg,
        ledger=temp_honeycomb_ledger,
        browser_port=SimulatedIncubatorBrowser(),
    )

    inspect_res = await service.run_bridge_session_probe(
        scout_id="bia",
        target_url="http://127.0.0.1:3001/",
        action="inspect",
    )
    assert inspect_res.ok is True
    assert inspect_res.mode == "simulated"
    assert inspect_res.qr_present is False
    assert len(base64.b64decode(inspect_res.screenshot_base64)) > 10

    reconnect_res = await service.run_bridge_session_probe(
        scout_id="bia",
        target_url="http://127.0.0.1:3001/",
        action="reconnect_session",
    )
    assert reconnect_res.ok is True
    assert reconnect_res.qr_present is True
    assert reconnect_res.session_status == "PRONTO PARA ESCANEAR"
    assert any(s.action == "click_tab" for s in reconnect_res.steps)

    snap = await temp_honeycomb_ledger.get_hive_snapshot()
    cu_logs = [
        log for log in snap.work_log if log.event_type == "INCUBATOR_COMPUTER_USE_PROBE"
    ]
    assert len(cu_logs) == 2


@pytest.mark.asyncio
async def test_fastapi_incubator_computer_use_endpoints(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    hive_settings.hive_edition = "playground"
    hive_settings.enable_incubator_computer_use = False
    hive_settings.incubator_cu_mode = "simulated"

    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)
    with TestClient(app) as client:
        status_res = client.get("/api/incubator/computer-use/status")
        assert status_res.status_code == 200
        status_json = status_res.json()
        assert status_json["playground_only_guard"] is True
        assert status_json["enabled"] is False

        # Probe blocked while disabled
        blocked_res = client.post(
            "/api/incubator/computer-use/probe",
            json={"scout_id": "maya", "action": "inspect"},
        )
        assert blocked_res.status_code == 403

        # Toggle on in playground
        toggle_res = client.post(
            "/api/incubator/computer-use/toggle",
            json={"enabled": True, "mode": "simulated"},
        )
        assert toggle_res.status_code == 200
        assert toggle_res.json()["enabled"] is True

        # SSRF blocked URL
        ssrf_res = client.post(
            "/api/incubator/computer-use/probe",
            json={
                "scout_id": "maya",
                "target_url": "https://evil.example.com/",
                "action": "inspect",
            },
        )
        assert ssrf_res.status_code == 400

        # Valid simulated probe succeeds
        probe_res = client.post(
            "/api/incubator/computer-use/probe",
            json={
                "scout_id": "maya",
                "target_url": "http://127.0.0.1:3001/",
                "action": "reconnect_session",
                "mode_override": "simulated",
            },
        )
        assert probe_res.status_code == 200
        payload = probe_res.json()
        assert payload["ok"] is True
        assert payload["scout_id"] == "maya"
        assert payload["qr_present"] is True
        assert len(payload["screenshot_base64"]) > 20


@pytest.mark.asyncio
async def test_incubator_queue_deduplicates_scouts_and_creates_agent(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    import json
    from unittest.mock import AsyncMock, patch

    hive_settings.hive_edition = "playground"
    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)
    incubator = app.state.incubator

    # Provision duplicate scouts for the same wahaSession ('bia') plus a healthy 'maya'
    s_bia_1 = await incubator.provision_new_scout(
        persona={"name": "Scout-002", "wahaSession": "bia"},
        auto_dispatch_sandbox=False,
    )
    s_bia_2 = await incubator.provision_new_scout(
        persona={"name": "Scout-002", "wahaSession": "bia"},
        auto_dispatch_sandbox=True,
    )
    assert s_bia_1.scout_id != s_bia_2.scout_id
    s_maya = await incubator.provision_new_scout(
        persona={"name": "Scout-001", "wahaSession": "maya"},
        auto_dispatch_sandbox=True,
    )
    assert json.loads(s_maya.persona_json)["wahaSession"] == "maya"

    fake_sessions = [
        {"name": "maya", "status": "WORKING", "wa_number": "5511900000001"},
        {
            "name": "bia",
            "status": "STOPPED",
            "wa_number": "5581900000002",
            "last_error": "Connection Terminated",
        },
    ]
    with (
        TestClient(app) as client,
        patch(
            "agents_swarm.bridge.whatsapp_client.HybridHiveTransport.list_waha_sessions",
            new=AsyncMock(return_value=(True, fake_sessions, None)),
        ),
    ):
        queue_res = client.get("/api/incubator/queue")
        assert queue_res.status_code == 200
        q_data = queue_res.json()
        assert q_data["bridge_online"] is True
        assert q_data["active_count"] == 1
        pending_sessions = [item["waha_session"] for item in q_data["pending"]]
        assert pending_sessions == ["bia"]
        assert "Connection Terminated" in q_data["pending"][0]["reason"]

        create_res = client.post(
            "/api/incubator/agents",
            json={
                "name": "Flora",
                "cep": "50030-230",
                "use_email": True,
                "email_address": "flora@hsnlabs.ai",
                "use_whatsapp": False,
                "whatsapp_number": "",
            },
        )
        assert create_res.status_code == 200
        created = create_res.json()
        assert created["ok"] is True
        assert created["waha_session"] == "flora"
        assert created["use_email"] is True
        assert created["use_whatsapp"] is False

        queue_res_2 = client.get("/api/incubator/queue")
        assert queue_res_2.status_code == 200
        pending_after = [item["waha_session"] for item in queue_res_2.json()["pending"]]
        assert "flora" in pending_after
        assert pending_after.count("bia") == 1

        # Independent Step 2 email auth works without needing WhatsApp connected
        auth_email_res = client.post(
            "/api/incubator/agents/flora/authenticate-email",
            json={"email_address": "flora@hsnlabs.ai"},
        )
        assert auth_email_res.status_code == 200
        assert auth_email_res.json()["email_auth_status"] == "VERIFIED"

        # Promote directly to Swarm without blocking on WhatsApp
        promote_res = client.post("/api/incubator/agents/flora/promote-swarm")
        assert promote_res.status_code == 200
        assert promote_res.json()["state"] == "STANDBY_READY"

        queue_res_3 = client.get("/api/incubator/queue")
        assert queue_res_3.status_code == 200
        pending_final = [item["waha_session"] for item in queue_res_3.json()["pending"]]
        assert "flora" not in pending_final

