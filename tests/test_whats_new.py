import pytest
from fastapi.testclient import TestClient

from agents_swarm import __version__
from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.server.app import create_app
from agents_swarm.server.whats_new import parse_changelog


def test_parse_changelog_sample():
    sample = """# Changelog

## [2.12.0-alpha.2] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `platform` (`v1.6.0` -> `v1.6.1`)

### Added (`feat`)
- feat(ui): add whats new modal with interactive scenes
- feat(draw): enable draw with framey and visual agent annotations

### Improved (`perf`)
- perf(render): smooth ink strokes and tapered tips

### Fixed (`fix`)
- fix(release): support prerelease tags when computing next semver
"""
    parsed = parse_changelog(sample, "2.12.0-alpha.2")
    assert parsed is not None
    assert parsed["version"] == "2.12.0-alpha.2"
    assert parsed["build"] == "v2.12.0-alpha.2"
    assert len(parsed["new"]) == 2
    assert len(parsed["improved"]) == 1
    assert len(parsed["fixed"]) == 1
    assert "add whats new modal" in parsed["new"][0]


@pytest.mark.asyncio
async def test_system_whats_new_api_endpoint(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
):
    app = create_app(
        settings=hive_settings,
        ledger=temp_honeycomb_ledger,
    )
    client = TestClient(app)

    response = client.get("/api/v1/system/whats-new")
    assert response.status_code == 200
    data = response.json()
    assert data["schema"] == 1
    assert "version" in data
    assert "scenes" in data
    assert len(data["scenes"]) >= 1

    version_resp = client.get("/api/v1/system/version")
    assert version_resp.status_code == 200
    vdata = version_resp.json()
    assert vdata["current_version"] == __version__
    assert vdata["update_available"] is False

    update_resp = client.post("/api/v1/system/update/check")
    assert update_resp.status_code == 200
    udata = update_resp.json()
    assert udata["status"] == "up-to-date"
    assert udata["update_available"] is False
    assert udata["message"] == "Latest Version"

    # Simulate update available branch
    sim_resp = client.post("/api/v1/system/update/check", json={"simulate": True})
    assert sim_resp.status_code == 200
    sdata = sim_resp.json()
    assert sdata["status"] == "update-available"
    assert sdata["update_available"] is True

