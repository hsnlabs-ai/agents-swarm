"""Unit and API tests for Playground-isolated Incubator Headless Computer Use."""

import base64
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.incubator.computer_use import (
    HeadlessCdpIncubatorBrowser,
    IncubatorComputerUseService,
    LiveCdpSession,
    SimulatedIncubatorBrowser,
    detect_waf_or_captcha_gate,
    discover_local_chrome_binary,
    validate_incubator_target_url,
    validate_live_target_url,
    validate_remote_cdp_url,
)
from agents_swarm.incubator.sandbox_webchat import render_sandbox_webchat_html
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


def test_validate_live_target_url_and_sandbox_html() -> None:
    safe_magalu = validate_live_target_url(
        "https://atendimento.magazineluiza.com.br/hc/pt-br/p/contatos",
        "127.0.0.1,localhost",
        preset_id="magalu",
    )
    assert safe_magalu.startswith("https://atendimento.magazineluiza.com.br/")

    with pytest.raises(ValueError, match="SSRF|blocked"):
        validate_live_target_url(
            "http://10.0.0.5/internal",
            "127.0.0.1,localhost,10.0.0.5",
            preset_id="sandbox",
        )

    with pytest.raises(ValueError, match="scheme"):
        validate_live_target_url("chrome://settings", "127.0.0.1,localhost", preset_id="sandbox")

    rendered = render_sandbox_webchat_html(cep="50030-230", agent="flora<script>")
    assert "50030-230" in rendered
    assert "flora&lt;script&gt;" in rendered
    assert 'id="btn-start-purchase"' in rendered
    assert 'id="chat-input"' in rendered
    assert 'id="chat-send"' in rendered


@pytest.mark.asyncio
async def test_live_session_screencast_ws_and_human_lock(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    hive_settings.hive_edition = "playground"
    hive_settings.enable_incubator_computer_use = True
    hive_settings.incubator_cu_mode = "simulated"

    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)
    with TestClient(app) as client:
        sandbox_res = client.get("/sandbox/webchat?cep=01310-100&agent=flora")
        assert sandbox_res.status_code == 200
        assert "Compre com nosso consultor" in sandbox_res.text

        presets_res = client.get("/api/incubator/computer-use/presets?cep=01310-100&scout_id=flora")
        assert presets_res.status_code == 200
        preset_ids = [p["id"] for p in presets_res.json()["presets"]]
        assert preset_ids[:2] == ["sandbox", "magalu"]

        start_res = client.post(
            "/api/incubator/computer-use/session/start",
            json={"scout_id": "flora", "cep": "01310-100", "preset_id": "sandbox"},
        )
        assert start_res.status_code == 200
        session_data = start_res.json()
        session_id = session_data["session_id"]
        assert session_id == "cu-flora"
        assert session_data["control_owner"] == "idle"
        assert session_data["preset_id"] == "sandbox"

        driver = app.state.incubator_cu.get_live_session(session_id)
        assert driver is not None

        # Human input rejected while control_owner != 'human'
        assert await driver.handle_human_input({"kind": "mouse", "event": "down", "x": 100, "y": 100}) is False

        # Switch to human control -> human input accepted
        ctrl_human = client.post(
            f"/api/incubator/computer-use/session/{session_id}/control",
            json={"action": "set_control", "owner": "human"},
        )
        assert ctrl_human.status_code == 200
        assert ctrl_human.json()["control_owner"] == "human"
        assert await driver.handle_human_input({"kind": "mouse", "event": "down", "x": 220, "y": 310}) is True

        # WebSocket streams initial state, frame, and executes mission
        with client.websocket_connect(f"/ws/incubator/computer-use/{session_id}") as ws:
            msg_state = ws.receive_json()
            assert msg_state["type"] == "state"
            msg_frame = ws.receive_json()
            assert msg_frame["type"] == "frame"
            assert len(msg_frame["data"]) > 10

            ws.send_json({"type": "start_mission", "mission": "commerce_chat"})
            seen_cursor = False
            for _ in range(12):
                evt = ws.receive_json()
                if evt.get("type") == "cursor":
                    seen_cursor = True
                    break
            assert seen_cursor is True

        del_res = client.delete(f"/api/incubator/computer-use/session/{session_id}")
        assert del_res.status_code == 200
        assert app.state.incubator_cu.get_live_session(session_id) is None


@pytest.mark.asyncio
async def test_sandbox_webchat_blocked_in_alpha_edition(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    hive_settings.hive_edition = "alpha"
    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)
    with TestClient(app) as client:
        res = client.get("/sandbox/webchat")
        assert res.status_code == 403


@pytest.mark.asyncio
async def test_live_session_idle_reaper_cancels_and_reaps(
    temp_honeycomb_ledger: HoneycombLedger,
) -> None:
    import asyncio

    cfg = HiveSettings(
        hive_edition="playground",
        enable_incubator_computer_use=True,
        incubator_cu_mode="simulated",
    )
    service = IncubatorComputerUseService(settings=cfg, ledger=temp_honeycomb_ledger)
    driver = await service.start_or_get_live_session(scout_id="flora", cep="01310-100")
    sid = driver.snapshot().session_id

    # Schedule reap and cancel quickly -> session stays alive
    service.schedule_idle_reap(sid, delay_s=0.05)
    service.cancel_idle_reap(sid)
    await asyncio.sleep(0.08)
    assert service.get_live_session(sid) is not None

    # Schedule reap without cancelling -> session is reaped cleanly
    service.schedule_idle_reap(sid, delay_s=0.04)
    await asyncio.sleep(0.1)
    assert service.get_live_session(sid) is None


def test_detect_waf_or_captcha_gate_identifies_turnstile_and_akamai() -> None:
    turnstile_msg = detect_waf_or_captcha_gate(
        "Um momento...",
        "atendimento.magazineluiza.com.br Executando verificação de segurança Confirme que é humano",
    )
    assert turnstile_msg is not None
    assert "Cloudflare Turnstile" in turnstile_msg

    akamai_msg = detect_waf_or_captcha_gate(
        "Access Denied",
        "You don't have permission to access this server. https://errors.edgesuite.net/123",
    )
    assert akamai_msg is not None
    assert "Akamai EdgeSuite" in akamai_msg

    assert (
        detect_waf_or_captcha_gate(
            "Central de Ajuda",
            "Lojas Renner · Qual a sua dúvida? Vale-troca e Reembolso",
        )
        is None
    )


def test_validate_remote_cdp_url_rules() -> None:
    assert validate_remote_cdp_url("http://127.0.0.1:9222/") == "http://127.0.0.1:9222"
    assert validate_remote_cdp_url("https://connect.steel.dev/v1") == "https://connect.steel.dev/v1"
    assert validate_remote_cdp_url("") == ""
    with pytest.raises(ValueError, match="expected http:// or https://"):
        validate_remote_cdp_url("file:///tmp/cdp")


@pytest.mark.asyncio
async def test_blocked_mission_halts_without_bypass_and_toggle_accepts_remote_cdp(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
) -> None:
    hive_settings.hive_edition = "playground"
    hive_settings.enable_incubator_computer_use = True
    hive_settings.incubator_cu_mode = "simulated"
    app = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)

    with TestClient(app) as client:
        service: IncubatorComputerUseService = app.state.incubator_cu
        driver = await service.start_or_get_live_session(scout_id="flora", cep="01310-100")
        # Simulate a WAF-blocked page on the active driver and verify start_mission halts cleanly
        driver._state.blocked_reason = "Verificação humana (Cloudflare Turnstile) detectada."
        await driver.start_mission("commerce_chat")
        snap = driver.snapshot()
        assert snap.bot_running is False
        assert snap.blocked_reason is not None
        assert "Cloudflare Turnstile" in snap.blocked_reason
        assert snap.steps[-1].status == "BLOCKED"
        assert snap.steps[-1].action == "mission_halted"

        bad_toggle = client.post(
            "/api/incubator/computer-use/toggle",
            json={"enabled": True, "mode": "remote_cdp", "cdp_url": "file:///etc/passwd"},
        )
        assert bad_toggle.status_code == 400

        ok_toggle = client.post(
            "/api/incubator/computer-use/toggle",
            json={
                "enabled": True,
                "mode": "remote_cdp",
                "cdp_url": "http://127.0.0.1:9222/",
            },
        )
        assert ok_toggle.status_code == 200
        payload = ok_toggle.json()
        assert payload["mode"] == "remote_cdp"
        assert payload["remote_cdp_url"] == "http://127.0.0.1:9222"
        # Switching runtime cleanly shuts down stale live sessions
        assert service.get_live_session(snap.session_id) is None

        # Remote CDP mode without URL fails explicitly on session/start
        client.post(
            "/api/incubator/computer-use/toggle",
            json={"enabled": True, "mode": "remote_cdp", "cdp_url": ""},
        )
        missing_url_res = client.post(
            "/api/incubator/computer-use/session/start",
            json={"scout_id": "flora", "cep": "01310-100", "preset_id": "sandbox"},
        )
        assert missing_url_res.status_code == 400


@pytest.mark.asyncio
async def test_cdp_manual_unlock_and_dynamic_dom_mission(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session = LiveCdpSession(
        session_id="cu-flora",
        scout_id="flora",
        cep="01310-100",
        preset_id="renner",
        target_url="https://atendimento.lojasrenner.com.br/s/",
    )
    session._ws = object()
    session._state.blocked_reason = "Verificação humana (Cloudflare Turnstile) detectada."

    dispatched: list[tuple[str, dict[str, object]]] = []

    async def fake_call(
        method: str,
        params: dict[str, object] | None = None,
        timeout_s: float = 10.0,
    ) -> dict[str, object]:
        _ = timeout_s
        p = params or {}
        dispatched.append((method, p))
        if method == "Runtime.evaluate":
            expr = str(p.get("expression") or "")
            if 'const kind = "cta"' in expr:
                return {"result": {"value": None}}
            if 'const kind = "input"' in expr:
                return {
                    "result": {
                        "value": {
                            "x": 520.0,
                            "y": 140.0,
                            "label": "Qual a sua dúvida",
                            "tag": "input",
                            "isChat": False,
                        }
                    }
                }
            if 'const kind = "submit"' in expr:
                return {
                    "result": {
                        "value": {"x": 880.0, "y": 140.0, "label": "Buscar", "tag": "button"}
                    }
                }
            if "slice(0, 1200)" in expr:
                return {
                    "result": {
                        "value": {
                            "title": "Central de Ajuda",
                            "text": "Lojas Renner · Qual a sua dúvida?",
                        }
                    }
                }
        if method == "Page.captureScreenshot":
            return {"data": "ZmFrZWpwZWc="}
        return {}

    monkeypatch.setattr(session, "_call", fake_call)
    await session._refresh_page_gate_state()
    assert session.snapshot().blocked_reason is None
    assert session.snapshot().page_title == "Central de Ajuda"
    assert session.snapshot().steps[-1].action == "manual_unlock"

    await session.start_mission("commerce_chat")
    if session._mission_task is not None:
        await session._mission_task
    snap = session.snapshot()
    assert snap.bot_running is False
    assert any(s.action == "type" and "Qual a sua dúvida" in s.target for s in snap.steps)
    assert any(s.action == "send_message" and "Buscar" in s.target for s in snap.steps)
    assert any(m == "Input.insertText" for m, _ in dispatched)


@pytest.mark.asyncio
async def test_remote_cdp_toggle_persists_across_restart_and_prefers_new_tab(
    temp_honeycomb_ledger: HoneycombLedger,
    hive_settings: HiveSettings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    hive_settings.hive_edition = "playground"
    hive_settings.enable_incubator_computer_use = True
    app1 = create_app(ledger=temp_honeycomb_ledger, settings=hive_settings)

    with TestClient(app1) as client1:
        res = client1.post(
            "/api/incubator/computer-use/toggle",
            json={"enabled": True, "mode": "remote_cdp", "cdp_url": "http://127.0.0.1:9222"},
        )
        assert res.status_code == 200

    restarted_settings = HiveSettings(
        hive_edition="playground",
        enable_incubator_computer_use=True,
        incubator_cu_mode="local_cdp",
        incubator_cu_cdp_url="",
    )
    app2 = create_app(ledger=temp_honeycomb_ledger, settings=restarted_settings)
    with TestClient(app2) as client2:
        status_res = client2.get("/api/incubator/computer-use/status")
        assert status_res.status_code == 200
        assert status_res.json()["mode"] == "remote_cdp"
        assert status_res.json()["remote_cdp_url"] == "http://127.0.0.1:9222"

    # Verify _open_cdp_target prefers /json/new when prefer_new_tab=True
    class FakeResp:
        def __init__(self, status_code: int, payload: object) -> None:
            self.status_code = status_code
            self._payload = payload

        def json(self) -> object:
            return self._payload

    calls: list[tuple[str, str]] = []

    class FakeAsyncClient:
        def __init__(self, *args: object, **kwargs: object) -> None:
            _ = args, kwargs

        async def __aenter__(self) -> "FakeAsyncClient":
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def request(self, method: str, url: str) -> FakeResp:
            calls.append((method, url))
            return FakeResp(
                200,
                {
                    "id": "TAB-NEW-99",
                    "type": "page",
                    "webSocketDebuggerUrl": "ws://127.0.0.1:9222/devtools/page/TAB-NEW-99",
                },
            )

        async def get(self, url: str) -> FakeResp:
            calls.append(("GET", url))
            return FakeResp(
                200,
                [{"id": "EXISTING-USER-TAB", "type": "page", "webSocketDebuggerUrl": "ws://existing"}],
            )

        async def put(self, url: str) -> FakeResp:
            return await self.request("PUT", url)

    monkeypatch.setattr("agents_swarm.incubator.computer_use.httpx.AsyncClient", FakeAsyncClient)
    browser = HeadlessCdpIncubatorBrowser(remote_cdp_url="http://127.0.0.1:9222")
    ws_url, target_id = await browser._open_cdp_target("http://127.0.0.1:9222", prefer_new_tab=True)
    assert target_id == "TAB-NEW-99"
    assert ws_url.endswith("/TAB-NEW-99")
    assert calls[0] == ("PUT", "http://127.0.0.1:9222/json/new?about:blank")


def test_cleanup_profile_locks_removes_stale_singleton_symlinks(tmp_path: Path) -> None:
    from agents_swarm.incubator.computer_use import _cleanup_profile_locks_and_orphaned_chrome

    profile_dir = tmp_path / "flora"
    profile_dir.mkdir(parents=True)
    (profile_dir / "SingletonLock").symlink_to("localhost-999999")
    (profile_dir / "SingletonSocket").symlink_to("/tmp/nonexistent-socket")
    (profile_dir / "SingletonCookie").write_text("12345", encoding="utf-8")

    _cleanup_profile_locks_and_orphaned_chrome(str(profile_dir))

    assert not (profile_dir / "SingletonLock").is_symlink()
    assert not (profile_dir / "SingletonSocket").is_symlink()
    assert not (profile_dir / "SingletonCookie").exists()


@pytest.mark.asyncio
async def test_open_cdp_target_fails_fast_when_chrome_exits_early() -> None:
    class ExitedProc:
        returncode = 1

        def poll(self) -> int:
            return 1

    browser = HeadlessCdpIncubatorBrowser()
    with pytest.raises(RuntimeError, match="exited early"):
        await browser._open_cdp_target(
            "http://127.0.0.1:65530",
            timeout_s=3.0,
            proc=ExitedProc(),  # type: ignore[arg-type]
        )





