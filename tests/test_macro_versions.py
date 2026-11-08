from __future__ import annotations

import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from fastapi.testclient import TestClient

from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.server.app import create_app


EXPECTED_MODULES = {
    "garden_ui",
    "scouts_studio",
    "queen",
    "honeycomb",
    "bridge",
    "inspector",
    "platform",
}


def test_versions_json_has_all_macro_features() -> None:
    versions_file = REPO_ROOT / "VERSIONS.json"
    assert versions_file.exists(), "VERSIONS.json must exist at repository root"

    data = json.loads(versions_file.read_text(encoding="utf-8"))
    assert "platform_version" in data
    modules = data.get("modules", {})
    assert set(modules.keys()) == EXPECTED_MODULES

    for key, mod in modules.items():
        assert mod.get("version"), f"Module {key} missing version"
        assert mod.get("label"), f"Module {key} missing label"
        assert isinstance(mod.get("scopes"), list) and mod["scopes"], f"Module {key} missing scopes"
        assert isinstance(mod.get("paths"), list) and mod["paths"], f"Module {key} missing paths"


def test_api_version_exposes_macro_modules(tmp_path: Path) -> None:
    ledger = HoneycombLedger(db_path=str(tmp_path / "test_hive.db"))
    app = create_app(ledger=ledger)
    client = TestClient(app)
    resp = client.get("/api/version")
    assert resp.status_code == 200
    info = resp.json()
    assert "modules" in info
    modules = info["modules"]
    assert set(modules.keys()) == EXPECTED_MODULES
    for key, mod in modules.items():
        assert "version" in mod
        assert "label" in mod
        assert "updated_at" in mod
