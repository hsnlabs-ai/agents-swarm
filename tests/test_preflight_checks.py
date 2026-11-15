"""Unit tests for Agents Swarm Pre-flight System Verification & Diagnostic Engine."""

import pytest
from httpx import ASGITransport, AsyncClient

from agents_swarm.config import HiveSettings
from agents_swarm.preflight import (
    PreflightReport,
    check_database,
    check_docker,
    check_environment,
    check_incubator_computer_use,
    check_langfuse,
    check_whatsapp_bridge,
    execute_preflight_action,
    run_full_preflight,
)
from agents_swarm.server.app import create_app


@pytest.mark.asyncio
async def test_check_database_valid(tmp_path):
    db_file = tmp_path / "test_honeycomb.sqlite3"
    settings = HiveSettings(honeycomb_db_path=str(db_file))
    item = await check_database(settings)
    assert item.id == "database"
    assert item.status == "ok"
    assert item.is_critical is True
    assert "Operational" in item.summary


@pytest.mark.asyncio
async def test_check_environment():
    settings = HiveSettings()
    item = await check_environment(settings)
    assert item.id == "credentials"
    assert item.status in ("ok", "warning")
    assert item.is_critical is False


@pytest.mark.asyncio
async def test_check_docker():
    item, is_running = await check_docker()
    assert item.id == "docker"
    assert item.status in ("ok", "warning")
    assert isinstance(is_running, bool)


@pytest.mark.asyncio
async def test_check_langfuse_docker_offline():
    settings = HiveSettings()
    item = await check_langfuse(docker_running=False, settings=settings)
    assert item.id == "langfuse"
    assert item.status == "warning"
    assert item.action_type == "open_docker"
    assert "Docker" in item.summary


@pytest.mark.asyncio
async def test_check_whatsapp_bridge():
    settings = HiveSettings(whatsapp_bridge_url="http://127.0.0.1:99999")
    item = await check_whatsapp_bridge(settings)
    assert item.id == "whatsapp_bridge"
    assert item.status == "info"
    assert "Simulated" in item.summary


@pytest.mark.asyncio
async def test_run_full_preflight():
    report = await run_full_preflight()
    assert isinstance(report, PreflightReport)
    assert len(report.checks) >= 5
    assert report.total_count == len(report.checks)
    assert isinstance(report.healthy, bool)


@pytest.mark.asyncio
async def test_execute_preflight_action_unknown():
    res = await execute_preflight_action("unknown_action_xyz")
    assert res["ok"] is False
    assert "Unknown action" in res["message"]


@pytest.mark.asyncio
async def test_check_incubator_computer_use_preflight():
    alpha_item = await check_incubator_computer_use(HiveSettings(hive_edition="alpha"))
    assert alpha_item.id == "incubator_computer_use"
    assert alpha_item.status == "info"

    play_settings = HiveSettings(hive_edition="playground")
    play_report = await run_full_preflight(play_settings)
    cu_checks = [c for c in play_report.checks if c.id == "incubator_computer_use"]
    assert len(cu_checks) == 1
    assert cu_checks[0].status in ("ok", "warning")


@pytest.mark.asyncio
async def test_preflight_api_endpoint(tmp_path):
    db_file = tmp_path / "test_api_honeycomb.sqlite3"
    settings = HiveSettings(
        honeycomb_db_path=str(db_file),
        transport_mode="SIMULATED",
    )
    app = create_app(settings=settings)
    transport = ASGITransport(app=app)

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/api/v1/system/preflight")
        assert resp.status_code == 200
        data = resp.json()
        assert "checks" in data
        assert "healthy" in data
        assert "total_count" in data
        assert any(c["id"] == "docker" for c in data["checks"])

        # Test action endpoint
        action_resp = await client.post(
            "/api/v1/system/preflight/action",
            json={"action": "invalid_test_action"},
        )
        assert action_resp.status_code == 200
        assert action_resp.json()["ok"] is False
