"""Tests for Model A SPA static serving and History API fallback in FastAPI."""

from pathlib import Path

from fastapi.testclient import TestClient

from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.server.app import create_app


def _build_test_app(tmp_path: Path, dist_dir: Path) -> TestClient:
    db_path = str(tmp_path / "test_hive.db")
    settings = HiveSettings(honeycomb_db_path=db_path)
    ledger = HoneycombLedger(db_path=db_path, read_pool_size=1)
    app = create_app(
        ledger=ledger,
        settings=settings,
        frontend_dist_dir=dist_dir,
    )
    return TestClient(app)


def test_spa_routes_return_index_html_when_dist_present(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    assets_dir = dist_dir / "assets"
    assets_dir.mkdir(parents=True)

    index_html = "<!doctype html><html><head><title>Agents Swarm</title></head><body><div id='root'></div></body></html>"
    (dist_dir / "index.html").write_text(index_html, encoding="utf-8")
    (assets_dir / "app.js").write_text("console.log('hive');", encoding="utf-8")

    with _build_test_app(tmp_path, dist_dir) as client:
        for spa_path in [
            "/",
            "/hive/queen",
            "/hive/swarm",
            "/hive/incubator",
            "/gardens/new",
            "/gardens/sandbox",
            "/settings/onboarding",
            "/settings/channels",
            "/preview/spatial",
            "/unknown-client-path",
        ]:
            res = client.get(spa_path)
            assert res.status_code == 200, f"Expected 200 for {spa_path}"
            assert "text/html" in res.headers.get("content-type", "")
            assert "<div id='root'></div>" in res.text

        asset_res = client.get("/assets/app.js")
        assert asset_res.status_code == 200
        assert "console.log('hive');" in asset_res.text


def test_api_and_ws_unknown_routes_preserve_json_404(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    dist_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html></html>", encoding="utf-8")

    with _build_test_app(tmp_path, dist_dir) as client:
        for non_spa_path in ["/api", "/api/unknown-endpoint", "/ws", "/ws/unknown"]:
            res = client.get(non_spa_path)
            assert res.status_code == 404
            assert "application/json" in res.headers.get("content-type", "")
            assert res.json() == {"detail": "Not Found"}


def test_path_traversal_does_not_escape_dist_root(tmp_path: Path) -> None:
    secret_file = tmp_path / "secret.txt"
    secret_file.write_text("TOP_SECRET_HIVE_KEY", encoding="utf-8")

    dist_dir = tmp_path / "dist"
    dist_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html>safe</html>", encoding="utf-8")

    with _build_test_app(tmp_path, dist_dir) as client:
        res = client.get("/..%2Fsecret.txt")
        assert "TOP_SECRET_HIVE_KEY" not in res.text
        assert res.status_code == 404


def test_missing_dist_dir_returns_404_without_startup_error(tmp_path: Path) -> None:
    missing_dist = tmp_path / "does_not_exist"

    with _build_test_app(tmp_path, missing_dist) as client:
        snap_res = client.get("/api/hive/snapshot")
        assert snap_res.status_code == 200

        settings_res = client.get("/api/settings")
        assert settings_res.status_code == 200

        spa_res = client.get("/hive/queen")
        assert spa_res.status_code == 404
        assert spa_res.json() == {"detail": "Not Found"}


def test_no_cache_headers_and_build_version_tracking_for_f5_reload(
    tmp_path: Path,
) -> None:
    import os

    dist_dir = tmp_path / "dist"
    assets_dir = dist_dir / "assets"
    assets_dir.mkdir(parents=True)

    index_file = dist_dir / "index.html"
    index_file.write_text("<html><body>v1</body></html>", encoding="utf-8")
    (assets_dir / "app.js").write_text("console.log('v1');", encoding="utf-8")

    with _build_test_app(tmp_path, dist_dir) as client:
        ver_res1 = client.get("/api/version")
        assert ver_res1.status_code == 200
        v1_data = ver_res1.json()
        from agents_swarm import __version__

        assert v1_data["version"] == __version__
        build_id_1 = v1_data["build_id"]
        assert build_id_1
        assert ver_res1.headers.get("X-Hive-Build-Id") == build_id_1
        assert "no-store" in ver_res1.headers.get("Cache-Control", "")

        spa_res = client.get("/")
        assert spa_res.status_code == 200
        assert "no-store" in spa_res.headers.get("Cache-Control", "")
        assert spa_res.headers.get("X-Hive-Build-Id") == build_id_1

        snap_res = client.get("/api/hive/snapshot?force_sync=1")
        assert snap_res.status_code == 200
        assert "no-store" in snap_res.headers.get("Cache-Control", "")
        assert snap_res.headers.get("X-Hive-Build-Id") == build_id_1

        # Simulate a new frontend build updating index.html mtime
        st = index_file.stat()
        os.utime(index_file, ns=(st.st_atime_ns, st.st_mtime_ns + 5_000_000_000))

        ver_res2 = client.get("/api/version")
        assert ver_res2.status_code == 200
        build_id_2 = ver_res2.json()["build_id"]
        assert build_id_2 != build_id_1
        assert ver_res2.headers.get("X-Hive-Build-Id") == build_id_2


def test_mac_app_bundle_installer_generates_valid_plist_and_signature(
    tmp_path: Path,
) -> None:
    import subprocess
    import sys

    if sys.platform != "darwin":
        return

    repo_root = Path(__file__).resolve().parent.parent
    script_path = repo_root / "scripts" / "install_mac_app.sh"
    app_bundle = tmp_path / "Agents Swarm.app"

    res = subprocess.run(
        [str(script_path), str(app_bundle)],
        cwd=str(repo_root),
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Installer failed: {res.stderr}"

    info_plist = app_bundle / "Contents" / "Info.plist"
    binary_path = app_bundle / "Contents" / "MacOS" / "AgentsSwarm"
    assert info_plist.is_file()
    assert binary_path.is_file()

    lint_res = subprocess.run(
        ["/usr/bin/plutil", "-lint", str(info_plist)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert lint_res.returncode == 0, f"Invalid Info.plist: {lint_res.stdout} {lint_res.stderr}"

    sign_res = subprocess.run(
        ["/usr/bin/codesign", "--verify", "--deep", "--strict", str(app_bundle)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert sign_res.returncode == 0, f"Invalid signature: {sign_res.stderr}"


def test_studio_and_static_routes_support_head_requests(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    assets_dir = dist_dir / "assets"
    assets_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text("<!doctype html><html></html>", encoding="utf-8")
    (assets_dir / "test.js").write_text("console.log('test');", encoding="utf-8")

    with _build_test_app(tmp_path, dist_dir) as client:
        studio_head = client.head("/studio")
        assert studio_head.status_code == 200

        studio_sub_head = client.head("/studio/thread")
        assert studio_sub_head.status_code == 200

        asset_head = client.head("/assets/test.js")
        assert asset_head.status_code == 200
        assert "javascript" in asset_head.headers.get("content-type", "")



