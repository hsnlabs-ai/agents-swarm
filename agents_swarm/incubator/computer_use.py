"""Playground-isolated Headless Browser Computer Use runner for the Scout Incubator."""

import asyncio
import contextlib
import json
import os
import shutil
import socket
import subprocess
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Protocol, runtime_checkable
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, Field
from websockets.asyncio.client import connect as ws_connect

from agents_swarm.config import HiveSettings
from agents_swarm.honeycomb.ledger import HoneycombLedger

# Minimal valid 1x1 transparent PNG used only in offline simulated tests
_SIMULATED_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk"
    "+A8AAQUBAScY42YAAAAASUVORK5CYII="
)

_CHROME_CANDIDATES = (
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
)


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


class ComputerUseStep(BaseModel):
    step_index: int
    action: str
    target: str
    status: str
    detail: str
    elapsed_ms: int = 0


class ComputerUseProbeResult(BaseModel):
    ok: bool
    mode: str
    scout_id: str
    target_url: str
    page_title: str = ""
    session_status: str = ""
    qr_present: bool = False
    interactive_elements: list[str] = Field(default_factory=list)
    steps: list[ComputerUseStep] = Field(default_factory=list)
    screenshot_base64: str = ""
    error: str | None = None
    timestamp: str = Field(default_factory=_utc_now_iso)


def discover_local_chrome_binary(configured_path: str = "") -> str | None:
    """Locate an installed Chrome or Chromium executable without downloading external runtimes."""
    candidates: list[str] = []
    if configured_path.strip():
        candidates.append(configured_path.strip())
    env_bin = os.environ.get("CHROME_BIN", "").strip()
    if env_bin:
        candidates.append(env_bin)
    candidates.extend(_CHROME_CANDIDATES)
    for name in ("google-chrome", "chromium", "chromium-browser"):
        resolved = shutil.which(name)
        if resolved:
            candidates.append(resolved)

    for candidate in candidates:
        path = Path(candidate)
        if path.is_file() and os.access(path, os.X_OK):
            return str(path)
    return None


def validate_incubator_target_url(raw_url: str, allowed_hosts_csv: str) -> str:
    """Enforce http/https and strict host allowlist to prevent SSRF or local file access."""
    cleaned = (raw_url or "").strip()
    if not cleaned:
        raise ValueError("Target URL cannot be empty.")
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise ValueError(f"Unsupported URL scheme '{parsed.scheme}'; only http/https allowed.")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ValueError("Target URL must include a valid hostname.")
    allowed = {
        item.strip().lower()
        for item in (allowed_hosts_csv or "").split(",")
        if item.strip()
    }
    if host not in allowed:
        raise ValueError(
            f"Host '{host}' is blocked by incubator_cu_allowed_hosts allowlist ({sorted(allowed)})."
        )
    return cleaned


def _pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


@runtime_checkable
class IncubatorBrowserPort(Protocol):
    """Hexagonal port for executing isolated headless browser probes inside the Incubator."""

    async def run_bridge_probe(
        self,
        *,
        scout_id: str,
        target_url: str,
        action: str = "inspect",
        timeout_s: float = 20.0,
    ) -> ComputerUseProbeResult: ...


class SimulatedIncubatorBrowser:
    """Deterministic offline browser adapter for pytest and CI without Chrome installed."""

    async def run_bridge_probe(
        self,
        *,
        scout_id: str,
        target_url: str,
        action: str = "inspect",
        timeout_s: float = 20.0,
    ) -> ComputerUseProbeResult:
        _ = timeout_s
        clean_scout = (scout_id or "maya").strip().lower()
        steps = [
            ComputerUseStep(
                step_index=1,
                action="navigate",
                target=target_url,
                status="OK",
                detail=f"Simulated headless navigation to {target_url}",
                elapsed_ms=12,
            ),
            ComputerUseStep(
                step_index=2,
                action="inspect_dom",
                target="#scout-tabs,#status-pill,#qr-container",
                status="OK",
                detail=f"Inspected session card for '{clean_scout}' in simulated DOM.",
                elapsed_ms=8,
            ),
        ]
        if action == "reconnect_session":
            steps.append(
                ComputerUseStep(
                    step_index=3,
                    action="click_tab",
                    target=f"button.tab-btn[{clean_scout}]",
                    status="OK",
                    detail=f"Triggered non-destructive session start for '{clean_scout}'.",
                    elapsed_ms=15,
                )
            )
        steps.append(
            ComputerUseStep(
                step_index=len(steps) + 1,
                action="capture_screenshot",
                target="viewport",
                status="OK",
                detail="Captured deterministic simulated PNG preview.",
                elapsed_ms=5,
            )
        )
        return ComputerUseProbeResult(
            ok=True,
            mode="simulated",
            scout_id=clean_scout,
            target_url=target_url,
            page_title="Agents Swarm — Conectar WhatsApp via QR Code (Simulated)",
            session_status="PRONTO PARA ESCANEAR" if action == "reconnect_session" else "DESCONECTADO",
            qr_present=action == "reconnect_session",
            interactive_elements=[
                "tab:maya",
                "tab:bia",
                "tab:luna",
                "tab:nina",
                "tab:flora",
                "btn:Gerar Novo QR Code",
            ],
            steps=steps,
            screenshot_base64=_SIMULATED_PNG_B64,
        )


class HeadlessCdpIncubatorBrowser:
    """Drives an isolated headless Chrome/Chromium instance via Chrome DevTools Protocol."""

    def __init__(
        self,
        *,
        chrome_bin: str = "",
        remote_cdp_url: str = "",
    ) -> None:
        self.chrome_bin = chrome_bin
        self.remote_cdp_url = remote_cdp_url.strip().rstrip("/")

    async def _cdp_call(
        self,
        ws: Any,
        req_id: int,
        method: str,
        params: dict[str, Any] | None = None,
        timeout_s: float = 10.0,
    ) -> dict[str, Any]:
        payload = {"id": req_id, "method": method, "params": params or {}}
        await ws.send(json.dumps(payload))
        deadline = time.monotonic() + timeout_s
        while time.monotonic() < deadline:
            remaining = max(0.2, deadline - time.monotonic())
            raw = await asyncio.wait_for(ws.recv(), timeout=remaining)
            msg = json.loads(raw)
            if msg.get("id") == req_id:
                if "error" in msg:
                    raise RuntimeError(f"CDP error on {method}: {msg['error']}")
                result = msg.get("result")
                return dict(result) if isinstance(result, dict) else {}
        raise TimeoutError(f"CDP call '{method}' timed out after {timeout_s}s.")

    async def _wait_for_cdp_endpoint(self, base_http_url: str, timeout_s: float = 8.0) -> str:
        deadline = time.monotonic() + timeout_s
        async with httpx.AsyncClient(timeout=2.0) as client:
            while time.monotonic() < deadline:
                try:
                    res = await client.get(f"{base_http_url}/json/list")
                    if res.status_code == 200:
                        targets = res.json()
                        if isinstance(targets, list):
                            for tgt in targets:
                                if tgt.get("type") == "page" and tgt.get("webSocketDebuggerUrl"):
                                    return str(tgt["webSocketDebuggerUrl"])
                            create_res = await client.put(f"{base_http_url}/json/new?about:blank")
                            if create_res.status_code == 200:
                                created = create_res.json()
                                if created.get("webSocketDebuggerUrl"):
                                    return str(created["webSocketDebuggerUrl"])
                except Exception:
                    pass
                await asyncio.sleep(0.2)
        raise RuntimeError(f"Headless browser CDP endpoint not ready at {base_http_url}.")

    async def run_bridge_probe(
        self,
        *,
        scout_id: str,
        target_url: str,
        action: str = "inspect",
        timeout_s: float = 20.0,
    ) -> ComputerUseProbeResult:
        clean_scout = (scout_id or "maya").strip().lower()
        steps: list[ComputerUseStep] = []
        proc: subprocess.Popen[bytes] | None = None
        temp_profile: tempfile.TemporaryDirectory[str] | None = None

        try:
            if self.remote_cdp_url:
                cdp_http = self.remote_cdp_url
                mode_label = "remote_cdp"
            else:
                exe = discover_local_chrome_binary(self.chrome_bin)
                if not exe:
                    return ComputerUseProbeResult(
                        ok=False,
                        mode="local_cdp",
                        scout_id=clean_scout,
                        target_url=target_url,
                        error="Chrome/Chromium executable not found on host.",
                    )
                port = _pick_free_port()
                temp_profile = tempfile.TemporaryDirectory(
                    prefix=f"swarm-cu-{clean_scout}-"
                )
                cmd = [
                    exe,
                    "--headless=new",
                    "--disable-gpu",
                    "--no-first-run",
                    "--no-default-browser-check",
                    "--disable-extensions",
                    "--window-size=1280,900",
                    f"--remote-debugging-port={port}",
                    f"--user-data-dir={temp_profile.name}",
                    "about:blank",
                ]
                proc = subprocess.Popen(
                    cmd,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                cdp_http = f"http://127.0.0.1:{port}"
                mode_label = "local_cdp"

            t0 = time.monotonic()
            ws_url = await self._wait_for_cdp_endpoint(cdp_http, timeout_s=min(8.0, timeout_s))
            steps.append(
                ComputerUseStep(
                    step_index=1,
                    action="launch_browser",
                    target=cdp_http,
                    status="OK",
                    detail=f"Isolated headless browser connected ({mode_label}).",
                    elapsed_ms=int((time.monotonic() - t0) * 1000),
                )
            )

            async with ws_connect(ws_url, max_size=16 * 1024 * 1024) as ws:
                req_seq = 1
                await self._cdp_call(ws, req_seq, "Page.enable")
                req_seq += 1
                await self._cdp_call(ws, req_seq, "Runtime.enable")
                req_seq += 1

                t_nav = time.monotonic()
                await self._cdp_call(ws, req_seq, "Page.navigate", {"url": target_url})
                req_seq += 1

                # Poll until document.readyState === 'complete' and tabs hydrated if present
                for _ in range(25):
                    eval_ready = await self._cdp_call(
                        ws,
                        req_seq,
                        "Runtime.evaluate",
                        {
                            "expression": (
                                "(() => ({"
                                "ready: document.readyState,"
                                "tabs: document.querySelectorAll('#scout-tabs .tab-btn').length"
                                "}))()"
                            ),
                            "returnByValue": True,
                        },
                    )
                    req_seq += 1
                    val = eval_ready.get("result", {}).get("value") or {}
                    if val.get("ready") == "complete" and (
                        val.get("tabs", 0) > 0 or "3001" not in target_url
                    ):
                        break
                    await asyncio.sleep(0.2)

                steps.append(
                    ComputerUseStep(
                        step_index=2,
                        action="navigate",
                        target=target_url,
                        status="OK",
                        detail="Page loaded and DOM hydrated.",
                        elapsed_ms=int((time.monotonic() - t_nav) * 1000),
                    )
                )

                if action == "reconnect_session":
                    t_act = time.monotonic()
                    click_expr = (
                        "(() => {"
                        f"const target = {json.dumps(clean_scout)};"
                        "const btns = Array.from(document.querySelectorAll('#scout-tabs .tab-btn'));"
                        "const found = btns.find(b => (b.getAttribute('onclick') || '').toLowerCase().includes(target) || (b.textContent || '').toLowerCase().includes(target));"
                        "if (!found) return {clicked: false, reason: 'tab_not_found', count: btns.length};"
                        "found.click();"
                        "return {clicked: true, label: (found.textContent || '').trim()};"
                        "})()"
                    )
                    click_res = await self._cdp_call(
                        ws,
                        req_seq,
                        "Runtime.evaluate",
                        {"expression": click_expr, "returnByValue": True},
                    )
                    req_seq += 1
                    click_val = click_res.get("result", {}).get("value") or {}
                    await asyncio.sleep(1.5)
                    steps.append(
                        ComputerUseStep(
                            step_index=3,
                            action="select_scout_tab",
                            target=f"#scout-tabs:{clean_scout}",
                            status="OK" if click_val.get("clicked") else "SKIPPED",
                            detail=(
                                f"Clicked tab '{click_val.get('label', clean_scout)}' to trigger start without logout."
                                if click_val.get("clicked")
                                else f"Scout tab '{clean_scout}' not found ({click_val.get('reason', 'unknown')})."
                            ),
                            elapsed_ms=int((time.monotonic() - t_act) * 1000),
                        )
                    )

                t_dom = time.monotonic()
                inspect_expr = (
                    "(() => {"
                    "const title = document.title || '';"
                    "const pill = document.getElementById('status-pill');"
                    "const qrImg = document.querySelector('#qr-container img');"
                    "const tabs = Array.from(document.querySelectorAll('#scout-tabs .tab-btn')).map(el => (el.textContent || '').trim());"
                    "const btns = Array.from(document.querySelectorAll('button')).map(el => (el.textContent || '').trim()).filter(Boolean);"
                    "return {"
                    "title,"
                    "statusText: pill ? (pill.textContent || '').trim() : '',"
                    "qrPresent: Boolean(qrImg),"
                    "elements: Array.from(new Set([...tabs, ...btns])).slice(0, 20)"
                    "};"
                    "})()"
                )
                dom_res = await self._cdp_call(
                    ws,
                    req_seq,
                    "Runtime.evaluate",
                    {"expression": inspect_expr, "returnByValue": True},
                )
                req_seq += 1
                dom_val = dom_res.get("result", {}).get("value") or {}
                steps.append(
                    ComputerUseStep(
                        step_index=len(steps) + 1,
                        action="inspect_dom",
                        target="#status-pill,#qr-container",
                        status="OK",
                        detail=f"Status='{dom_val.get('statusText', '')}', qr_present={bool(dom_val.get('qrPresent'))}",
                        elapsed_ms=int((time.monotonic() - t_dom) * 1000),
                    )
                )

                t_shot = time.monotonic()
                shot_res = await self._cdp_call(
                    ws,
                    req_seq,
                    "Page.captureScreenshot",
                    {"format": "png"},
                )
                shot_b64 = str(shot_res.get("data") or "")
                steps.append(
                    ComputerUseStep(
                        step_index=len(steps) + 1,
                        action="capture_screenshot",
                        target="viewport",
                        status="OK" if shot_b64 else "EMPTY",
                        detail=f"Captured PNG screenshot ({len(shot_b64)} base64 chars).",
                        elapsed_ms=int((time.monotonic() - t_shot) * 1000),
                    )
                )

                return ComputerUseProbeResult(
                    ok=True,
                    mode=mode_label,
                    scout_id=clean_scout,
                    target_url=target_url,
                    page_title=str(dom_val.get("title") or ""),
                    session_status=str(dom_val.get("statusText") or ""),
                    qr_present=bool(dom_val.get("qrPresent")),
                    interactive_elements=[
                        str(item) for item in (dom_val.get("elements") or [])
                    ],
                    steps=steps,
                    screenshot_base64=shot_b64,
                )
        except Exception as exc:
            return ComputerUseProbeResult(
                ok=False,
                mode="remote_cdp" if self.remote_cdp_url else "local_cdp",
                scout_id=clean_scout,
                target_url=target_url,
                steps=steps,
                error=str(exc),
            )
        finally:
            if proc is not None and proc.poll() is None:
                with contextlib.suppress(Exception):
                    proc.terminate()
                    proc.wait(timeout=3)
                if proc.poll() is None:
                    with contextlib.suppress(Exception):
                        proc.kill()
            if temp_profile is not None:
                with contextlib.suppress(Exception):
                    temp_profile.cleanup()


class IncubatorComputerUseService:
    """Playground-only orchestrator for headless browser probes inside the Incubator."""

    def __init__(
        self,
        settings: HiveSettings,
        ledger: HoneycombLedger | None = None,
        browser_port: IncubatorBrowserPort | None = None,
    ) -> None:
        self.settings = settings
        self.ledger = ledger
        self.browser_port = browser_port
        self._host_lock = asyncio.Semaphore(1)
        self._last_result: ComputerUseProbeResult | None = None

    def get_status(self) -> dict[str, Any]:
        chrome_path = discover_local_chrome_binary(self.settings.incubator_cu_chrome_bin)
        edition = (self.settings.hive_edition or "").strip().lower()
        return {
            "ok": True,
            "hive_edition": edition,
            "playground_only_guard": edition == "playground",
            "enabled": bool(self.settings.enable_incubator_computer_use),
            "mode": self.settings.incubator_cu_mode,
            "chrome_available": bool(chrome_path),
            "chrome_path": chrome_path or "",
            "remote_cdp_configured": bool(self.settings.incubator_cu_cdp_url.strip()),
            "allowed_hosts": [
                h.strip()
                for h in self.settings.incubator_cu_allowed_hosts.split(",")
                if h.strip()
            ],
            "last_probe_at": self._last_result.timestamp if self._last_result else None,
        }

    def _resolve_browser(self, mode_override: str | None = None) -> IncubatorBrowserPort:
        if self.browser_port is not None:
            return self.browser_port
        effective_mode = (mode_override or self.settings.incubator_cu_mode or "local_cdp").strip().lower()
        if effective_mode == "simulated":
            return SimulatedIncubatorBrowser()
        if effective_mode == "remote_cdp":
            return HeadlessCdpIncubatorBrowser(
                remote_cdp_url=self.settings.incubator_cu_cdp_url
            )
        return HeadlessCdpIncubatorBrowser(
            chrome_bin=self.settings.incubator_cu_chrome_bin
        )

    async def run_bridge_session_probe(
        self,
        *,
        scout_id: str = "maya",
        target_url: str = "",
        action: str = "inspect",
        mode_override: str | None = None,
    ) -> ComputerUseProbeResult:
        edition = (self.settings.hive_edition or "").strip().lower()
        if edition != "playground":
            raise PermissionError(
                f"Incubator Computer Use is restricted to 'playground' edition (current: '{edition}')."
            )
        if not self.settings.enable_incubator_computer_use:
            raise PermissionError(
                "Incubator Computer Use is disabled (enable_incubator_computer_use=False)."
            )

        clean_action = (action or "inspect").strip().lower()
        if clean_action not in {"inspect", "reconnect_session"}:
            raise ValueError("Invalid action; expected 'inspect' or 'reconnect_session'.")

        default_bridge = (
            self.settings.whatsapp_bridge_url or self.settings.waha_base_url or "http://127.0.0.1:3001"
        ).strip().rstrip("/") + "/"
        safe_url = validate_incubator_target_url(
            target_url or default_bridge,
            self.settings.incubator_cu_allowed_hosts,
        )

        browser = self._resolve_browser(mode_override=mode_override)
        async with self._host_lock:
            result = await browser.run_bridge_probe(
                scout_id=scout_id,
                target_url=safe_url,
                action=clean_action,
            )
        self._last_result = result

        if self.ledger is not None:
            await self.ledger.append_work_log(
                actor="Incubator",
                event_type="INCUBATOR_COMPUTER_USE_PROBE",
                message=(
                    f"Headless probe ({result.mode}) for '{result.scout_id}' on {result.target_url}: "
                    f"ok={result.ok}, status='{result.session_status}', qr={result.qr_present}."
                ),
                metadata={
                    "scout_id": result.scout_id,
                    "mode": result.mode,
                    "action": clean_action,
                    "ok": result.ok,
                    "session_status": result.session_status,
                    "qr_present": result.qr_present,
                    "error": result.error,
                },
            )
        return result
