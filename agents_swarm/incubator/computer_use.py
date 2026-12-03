"""Playground-isolated Headless Browser Computer Use runner and Live Screencast for the Incubator."""

import asyncio
import contextlib
import ipaddress
import json
import os
import shutil
import signal
import socket
import subprocess
import tempfile
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal, Protocol, runtime_checkable
from urllib.parse import quote, urlparse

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

ControlOwner = Literal["idle", "bot", "human"]

INCUBATOR_TARGET_PRESETS: dict[str, dict[str, str]] = {
    "sandbox": {
        "id": "sandbox",
        "label": "Sandbox · Consultor de Compras (Local)",
        "url": "/sandbox/webchat",
        "host": "127.0.0.1",
        "description": "Superfície local com loja e chat de vendas pronto para testar CEP e compras.",
    },
    "magalu": {
        "id": "magalu",
        "label": "Magalu · Televendas Chat",
        "url": "https://atendimento.magazineluiza.com.br/hc/pt-br/p/contatos",
        "host": "atendimento.magazineluiza.com.br",
        "description": "Portal de atendimento Magazine Luiza com widget de compra no chat.",
    },
    "renner": {
        "id": "renner",
        "label": "Lojas Renner · Atendimento",
        "url": "https://www.lojasrenner.com.br/atendimento",
        "host": "www.lojasrenner.com.br",
        "description": "Canal web de atendimento Lojas Renner.",
    },
    "boticario": {
        "id": "boticario",
        "label": "O Boticário · Atendimento",
        "url": "https://www.boticario.com.br/atendimento",
        "host": "www.boticario.com.br",
        "description": "Canal web de atendimento O Boticário.",
    },
    "bridge": {
        "id": "bridge",
        "label": "WhatsApp Bridge (:3001)",
        "url": "http://127.0.0.1:3001/",
        "host": "127.0.0.1",
        "description": "Painel local de sessões WhatsApp Baileys / QR Code.",
    },
}

_CEP_GEO_MAP: dict[str, tuple[float, float]] = {
    "0": (-23.5614, -46.6559),  # Grande SP
    "1": (-22.9056, -47.0608),  # Interior SP
    "2": (-22.9068, -43.1729),  # RJ / ES
    "3": (-19.9167, -43.9345),  # MG
    "4": (-12.9714, -38.5014),  # BA / SE
    "5": (-8.0476, -34.8770),   # PE / AL / PB / RN
    "6": (-3.7172, -38.5433),   # CE / Norte
    "7": (-15.7939, -47.8828),  # DF / Centro-Oeste
    "8": (-25.4284, -49.2733),  # PR / SC
    "9": (-30.0346, -51.2177),  # RS
}


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def resolve_cep_geolocation(cep: str) -> tuple[float, float]:
    """Map Brazilian CEP first digit to approximate latitude/longitude."""
    digits = "".join(ch for ch in (cep or "") if ch.isdigit())
    first = digits[0] if digits else "0"
    return _CEP_GEO_MAP.get(first, (-23.5614, -46.6559))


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


class LiveCursorState(BaseModel):
    x: float = 640.0
    y: float = 400.0
    visible: bool = False
    clicking: bool = False
    action: str = ""
    label: str = "Bot"


class LiveSessionSnapshot(BaseModel):
    session_id: str
    scout_id: str
    cep: str = "01310-100"
    preset_id: str = "sandbox"
    target_url: str
    page_title: str = ""
    mode: str = "local_cdp"
    control_owner: ControlOwner = "idle"
    bot_running: bool = False
    viewport_width: int = 1280
    viewport_height: int = 800
    fps: int = 0
    latency_ms: int = 0
    cursor: LiveCursorState = Field(default_factory=LiveCursorState)
    steps: list[ComputerUseStep] = Field(default_factory=list)
    last_frame_b64: str = ""
    blocked_reason: str | None = None
    error: str | None = None
    timestamp: str = Field(default_factory=_utc_now_iso)


def detect_waf_or_captcha_gate(title: str, body_text: str) -> str | None:
    """Detect third-party WAF blocks or human verification gates without attempting bypass."""
    combined = f"{title or ''}\n{body_text or ''}".lower()
    if (
        "um momento" in combined
        or "just a moment" in combined
        or "confirme que é humano" in combined
        or "verify you are human" in combined
        or "challenges.cloudflare.com" in combined
    ):
        return (
            "Verificação humana (Cloudflare Turnstile) detectada. A automação foi interrompida; "
            "conecte um browser externo autorizado via CDP Remoto (ex.: Donut Browser / Steel) "
            "ou assuma o controle manualmente."
        )
    if (
        "access denied" in combined
        or "edgesuite.net" in combined
        or "you don't have permission to access" in combined
    ):
        return (
            "Acesso negado pelo WAF (Akamai EdgeSuite). A automação foi interrompida; "
            "use um browser externo autorizado via CDP Remoto ou ambiente de homologação liberado."
        )
    if "i'm not a robot" in combined or "não sou um robô" in combined:
        return (
            "Desafio CAPTCHA detectado. A automação foi interrompida por segurança; "
            "conclua manualmente ou use um perfil autenticado via CDP Remoto."
        )
    return None


def validate_remote_cdp_url(raw_url: str) -> str:
    """Validate an external CDP endpoint URL (e.g., Donut Browser, Steel, Browserbase)."""
    cleaned = (raw_url or "").strip().rstrip("/")
    if not cleaned:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise ValueError(
            f"Unsupported remote CDP scheme '{parsed.scheme}'; expected http:// or https://."
        )
    if not (parsed.hostname or "").strip():
        raise ValueError("Remote CDP URL must include a valid hostname.")
    return cleaned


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


def _cleanup_profile_locks_and_orphaned_chrome(
    profile_dir: str,
    *,
    exclude_pids: set[int] | None = None,
) -> None:
    """Terminate orphaned headless Chrome bound to profile_dir and remove stale Singleton locks."""
    clean_dir = (profile_dir or "").strip()
    if not clean_dir:
        return
    resolved_dir = str(Path(clean_dir).resolve())
    marker = f"--user-data-dir={clean_dir}"
    resolved_marker = f"--user-data-dir={resolved_dir}"
    protected = set(exclude_pids or ())

    with contextlib.suppress(Exception):
        ps_out = subprocess.check_output(
            ["ps", "-axo", "pid=,command="],
            text=True,
            timeout=3.0,
        )
        for line in ps_out.splitlines():
            stripped = line.strip()
            if not stripped:
                continue
            parts = stripped.split(None, 1)
            if len(parts) < 2:
                continue
            try:
                pid = int(parts[0])
            except ValueError:
                continue
            if pid in protected or pid == os.getpid():
                continue
            cmd_line = parts[1]
            if (
                "--headless" in cmd_line
                and "--type=" not in cmd_line
                and (marker in cmd_line or resolved_marker in cmd_line)
            ):
                with contextlib.suppress(OSError):
                    os.kill(pid, signal.SIGTERM)
                deadline = time.monotonic() + 1.5
                while time.monotonic() < deadline:
                    try:
                        os.kill(pid, 0)
                        time.sleep(0.1)
                    except OSError:
                        break
                else:
                    with contextlib.suppress(OSError):
                        os.kill(pid, signal.SIGKILL)

    profile_path = Path(clean_dir)
    for lock_name in ("SingletonLock", "SingletonSocket", "SingletonCookie"):
        lock_file = profile_path / lock_name
        with contextlib.suppress(OSError):
            if lock_file.is_symlink() or lock_file.exists():
                lock_file.unlink()


def _is_blocked_private_or_metadata_host(host: str) -> bool:
    clean = (host or "").strip().lower()
    if clean in {"127.0.0.1", "localhost"}:
        return False
    try:
        ip_obj = ipaddress.ip_address(clean)
        return bool(
            ip_obj.is_private
            or ip_obj.is_link_local
            or ip_obj.is_loopback
            or ip_obj.is_reserved
            or ip_obj.is_multicast
            or ip_obj.is_unspecified
        )
    except ValueError:
        return clean in {"metadata.google.internal"}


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
    if _is_blocked_private_or_metadata_host(host):
        raise ValueError(f"Host '{host}' is blocked by SSRF private/metadata network protection.")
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


def validate_live_target_url(
    raw_url: str,
    allowed_hosts_csv: str,
    preset_id: str = "",
) -> str:
    """Validate URLs for live sessions, permitting explicit known Playground presets safely."""
    clean_preset = (preset_id or "").strip().lower()
    extra_hosts: list[str] = [
        h.strip() for h in (allowed_hosts_csv or "").split(",") if h.strip()
    ]
    if clean_preset in INCUBATOR_TARGET_PRESETS:
        preset_host = INCUBATOR_TARGET_PRESETS[clean_preset].get("host", "")
        if preset_host and preset_host not in extra_hosts:
            extra_hosts.append(preset_host)
    return validate_incubator_target_url(raw_url, ",".join(extra_hosts))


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

    async def _open_cdp_target(
        self,
        base_http_url: str,
        timeout_s: float = 8.0,
        *,
        prefer_new_tab: bool = False,
        proc: subprocess.Popen[bytes] | None = None,
    ) -> tuple[str, str]:
        deadline = time.monotonic() + timeout_s
        clean_base = base_http_url.strip().rstrip("/")
        async with httpx.AsyncClient(timeout=2.0) as client:
            while time.monotonic() < deadline:
                if proc is not None and proc.poll() is not None:
                    raise RuntimeError(
                        f"Headless Chrome exited early with code {proc.returncode} before CDP became ready at {base_http_url}."
                    )
                try:
                    if prefer_new_tab:
                        for method_name in ("PUT", "GET"):
                            create_res = await client.request(
                                method_name, f"{clean_base}/json/new?about:blank"
                            )
                            if create_res.status_code == 200:
                                created = create_res.json()
                                if isinstance(created, dict) and created.get("webSocketDebuggerUrl"):
                                    return str(created["webSocketDebuggerUrl"]), str(created.get("id") or "")
                    res = await client.get(f"{clean_base}/json/list")
                    if res.status_code == 200:
                        targets = res.json()
                        if isinstance(targets, list):
                            for tgt in targets:
                                if tgt.get("type") == "page" and tgt.get("webSocketDebuggerUrl"):
                                    return str(tgt["webSocketDebuggerUrl"]), str(tgt.get("id") or "")
                            create_res = await client.put(f"{clean_base}/json/new?about:blank")
                            if create_res.status_code == 200:
                                created = create_res.json()
                                if isinstance(created, dict) and created.get("webSocketDebuggerUrl"):
                                    return str(created["webSocketDebuggerUrl"]), str(created.get("id") or "")
                except Exception:
                    pass
                await asyncio.sleep(0.2)
        raise RuntimeError(f"Headless browser CDP endpoint not ready at {base_http_url}.")

    async def _wait_for_cdp_endpoint(
        self,
        base_http_url: str,
        timeout_s: float = 8.0,
        *,
        prefer_new_tab: bool = False,
    ) -> str:
        ws_url, _target_id = await self._open_cdp_target(
            base_http_url,
            timeout_s=timeout_s,
            prefer_new_tab=prefer_new_tab,
        )
        return ws_url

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


LiveListener = Callable[[dict[str, Any]], Awaitable[None]]


class BaseLiveSessionDriver:
    """Shared state, subscriber broadcast, and bot/human mutual-exclusion lock."""

    def __init__(
        self,
        *,
        session_id: str,
        scout_id: str,
        cep: str,
        preset_id: str,
        target_url: str,
        mode: str,
    ) -> None:
        self._state = LiveSessionSnapshot(
            session_id=session_id,
            scout_id=scout_id,
            cep=cep,
            preset_id=preset_id,
            target_url=target_url,
            mode=mode,
            control_owner="idle",
            cursor=LiveCursorState(label=scout_id.capitalize() or "Bot"),
        )
        self._listeners: set[LiveListener] = set()
        self._mission_task: asyncio.Task[None] | None = None
        self._resume_event = asyncio.Event()
        self._resume_event.set()
        self._closed = False

    def snapshot(self) -> LiveSessionSnapshot:
        return self._state.model_copy(deep=True)

    def subscribe(self, cb: LiveListener) -> None:
        self._listeners.add(cb)

    def unsubscribe(self, cb: LiveListener) -> None:
        self._listeners.discard(cb)

    def subscriber_count(self) -> int:
        return len(self._listeners)

    def is_alive(self) -> bool:
        return not self._closed

    async def _broadcast(self, event: dict[str, Any]) -> None:
        for cb in list(self._listeners):
            try:
                await cb(event)
            except Exception:
                self._listeners.discard(cb)

    async def _emit_state(self) -> None:
        self._state.timestamp = _utc_now_iso()
        await self._broadcast(
            {"type": "state", "payload": self._state.model_dump(exclude={"last_frame_b64"})}
        )

    def _append_step(self, action: str, target: str, status: str, detail: str, elapsed_ms: int = 0) -> None:
        step = ComputerUseStep(
            step_index=len(self._state.steps) + 1,
            action=action,
            target=target,
            status=status,
            detail=detail,
            elapsed_ms=elapsed_ms,
        )
        self._state.steps = [*self._state.steps[-14:], step]

    async def set_control_owner(self, owner: ControlOwner) -> LiveSessionSnapshot:
        if owner not in {"idle", "bot", "human"}:
            raise ValueError("Invalid control_owner; expected 'idle', 'bot', or 'human'.")
        self._state.control_owner = owner
        if owner == "human":
            self._resume_event.clear()
            self._state.cursor.visible = False
            self._append_step("takeover", "human", "PAUSED", "Controle assumido pelo operador humano.")
        elif owner == "bot":
            self._resume_event.set()
            self._state.cursor.visible = self._state.bot_running
            self._append_step("resume", "bot", "OK", "Controle devolvido ao bot.")
        else:
            self._resume_event.set()
            await self.stop_mission()
        await self._emit_state()
        return self.snapshot()

    async def stop_mission(self) -> LiveSessionSnapshot:
        task = self._mission_task
        self._mission_task = None
        if task is not None and not task.done():
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task
        self._state.bot_running = False
        self._state.cursor.visible = False
        self._state.cursor.clicking = False
        if self._state.control_owner == "bot":
            self._state.control_owner = "idle"
        await self._emit_state()
        return self.snapshot()

    async def _wait_if_human_paused(self) -> bool:
        """Freeze bot loop while human holds lock; return False if session stopped."""
        while not self._closed:
            if self._state.control_owner == "bot":
                return True
            if self._state.control_owner == "idle":
                return False
            await self._resume_event.wait()
        return False

    async def start(self) -> None:
        raise NotImplementedError

    async def navigate(self, url: str, cep: str = "", preset_id: str = "") -> None:
        raise NotImplementedError

    async def start_mission(self, mission: str = "commerce_chat") -> LiveSessionSnapshot:
        raise NotImplementedError

    async def handle_human_input(self, payload: dict[str, Any]) -> bool:
        raise NotImplementedError

    async def close(self) -> None:
        raise NotImplementedError


class LiveSimulatedSession(BaseLiveSessionDriver):
    """Offline deterministic live session driver for CI/pytest and no-Chrome fallback."""

    def __init__(
        self,
        *,
        session_id: str,
        scout_id: str,
        cep: str,
        preset_id: str,
        target_url: str,
    ) -> None:
        super().__init__(
            session_id=session_id,
            scout_id=scout_id,
            cep=cep,
            preset_id=preset_id,
            target_url=target_url,
            mode="simulated",
        )
        self._state.page_title = "Atendimento > Compre com nosso consultor (Simulated)"
        self._state.latency_ms = 12
        self._state.fps = 15
        self._state.last_frame_b64 = _SIMULATED_PNG_B64

    async def start(self) -> None:
        self._append_step("navigate", self._state.target_url, "OK", f"Superfície carregada ({self._state.preset_id}).", 14)
        await self._emit_state()

    async def navigate(self, url: str, cep: str = "", preset_id: str = "") -> None:
        if cep:
            self._state.cep = cep
        if preset_id:
            self._state.preset_id = preset_id
        self._state.target_url = url
        self._append_step("navigate", url, "OK", f"Navegou para {url} (CEP {self._state.cep}).", 18)
        await self._emit_state()

    async def start_mission(self, mission: str = "commerce_chat") -> LiveSessionSnapshot:
        _ = mission
        await self.stop_mission()
        if self._state.blocked_reason:
            self._append_step(
                "mission_halted",
                self._state.target_url,
                "BLOCKED",
                self._state.blocked_reason,
            )
            await self._emit_state()
            return self.snapshot()
        self._state.control_owner = "bot"
        self._state.bot_running = True
        self._state.cursor.visible = True
        self._resume_event.set()
        self._mission_task = asyncio.create_task(self._run_simulated_mission())
        await self._emit_state()
        return self.snapshot()

    async def _run_simulated_mission(self) -> None:
        script: list[tuple[float, float, bool, str, str, str]] = [
            (920.0, 435.0, False, "mouse_move", "#btn-start-purchase", "Movendo cursor para 'Fazer uma compra'"),
            (920.0, 435.0, True, "click", "#btn-start-purchase", "Clicou em 'Fazer uma compra'"),
            (955.0, 742.0, False, "mouse_move", "#chat-input", "Focando caixa de mensagem do consultor"),
            (955.0, 742.0, True, "type", "#chat-input", f"Digitando pedido com CEP {self._state.cep}"),
            (1175.0, 742.0, True, "click", "#chat-send", "Enviou mensagem no chat ao vivo"),
        ]
        try:
            for x, y, clicking, act, target, detail in script:
                if not await self._wait_if_human_paused():
                    return
                self._state.cursor = LiveCursorState(
                    x=x,
                    y=y,
                    visible=True,
                    clicking=clicking,
                    action=act,
                    label=self._state.scout_id.capitalize() or "Bot",
                )
                self._append_step(act, target, "OK", detail, 45)
                await self._broadcast({"type": "cursor", "payload": self._state.cursor.model_dump()})
                await self._emit_state()
                await asyncio.sleep(0.35)
                if clicking:
                    self._state.cursor.clicking = False
                    await self._broadcast({"type": "cursor", "payload": self._state.cursor.model_dump()})
            self._state.bot_running = False
            self._state.cursor.visible = False
            if self._state.control_owner == "bot":
                self._state.control_owner = "idle"
            await self._emit_state()
        except asyncio.CancelledError:
            raise

    async def handle_human_input(self, payload: dict[str, Any]) -> bool:
        if self._state.control_owner != "human":
            return False
        kind = str(payload.get("kind") or "")
        if kind == "mouse":
            x = float(payload.get("x") or 0.0)
            y = float(payload.get("y") or 0.0)
            evt = str(payload.get("event") or "move")
            if evt == "down":
                self._append_step("human_click", f"({int(x)}, {int(y)})", "OK", "Clique humano encaminhado (simulado).")
                await self._emit_state()
        elif kind == "key":
            text = str(payload.get("text") or payload.get("key") or "")
            if text:
                self._append_step("human_key", "keyboard", "OK", f"Tecla humana '{text[:24]}' (simulado).")
                await self._emit_state()
        return True

    async def close(self) -> None:
        self._closed = True
        self._resume_event.set()
        await self.stop_mission()


class LiveCdpSession(BaseLiveSessionDriver):
    """Persistent Chrome CDP session with Page.startScreencast and human/bot input lock."""

    def __init__(
        self,
        *,
        session_id: str,
        scout_id: str,
        cep: str,
        preset_id: str,
        target_url: str,
        chrome_bin: str = "",
        remote_cdp_url: str = "",
        profile_dir: str = "",
    ) -> None:
        super().__init__(
            session_id=session_id,
            scout_id=scout_id,
            cep=cep,
            preset_id=preset_id,
            target_url=target_url,
            mode="remote_cdp" if remote_cdp_url.strip() else "local_cdp",
        )
        self._chrome_bin = chrome_bin
        self._remote_cdp_url = remote_cdp_url.strip().rstrip("/")
        self._remote_target_id: str = ""
        self._profile_dir = profile_dir.strip()
        self._proc: subprocess.Popen[bytes] | None = None
        self._temp_profile: tempfile.TemporaryDirectory[str] | None = None
        self._ws: Any = None
        self._reader_task: asyncio.Task[None] | None = None
        self._gate_refresh_task: asyncio.Task[None] | None = None
        self._navigating = False
        self._req_seq = 0
        self._pending: dict[int, asyncio.Future[dict[str, Any]]] = {}
        self._frame_times: list[float] = []

    async def start(self) -> None:
        t0 = time.monotonic()
        if self._remote_cdp_url:
            cdp_http = self._remote_cdp_url
        else:
            exe = discover_local_chrome_binary(self._chrome_bin)
            if not exe:
                raise RuntimeError("Chrome/Chromium executable not found on host.")
            port = _pick_free_port()
            if self._profile_dir:
                Path(self._profile_dir).mkdir(parents=True, exist_ok=True)
                _cleanup_profile_locks_and_orphaned_chrome(self._profile_dir)
                user_data_dir = self._profile_dir
            else:
                self._temp_profile = tempfile.TemporaryDirectory(prefix=f"swarm-live-{self._state.scout_id}-")
                user_data_dir = self._temp_profile.name
            cmd = [
                exe,
                "--headless=new",
                "--disable-gpu",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-extensions",
                "--window-size=1280,800",
                f"--remote-debugging-port={port}",
                f"--user-data-dir={user_data_dir}",
                "about:blank",
            ]
            self._proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            cdp_http = f"http://127.0.0.1:{port}"

        helper = HeadlessCdpIncubatorBrowser(chrome_bin=self._chrome_bin, remote_cdp_url=self._remote_cdp_url)
        ws_url, target_id = await helper._open_cdp_target(
            cdp_http,
            timeout_s=12.0,
            prefer_new_tab=bool(self._remote_cdp_url),
            proc=self._proc,
        )
        if self._remote_cdp_url:
            self._remote_target_id = target_id
        self._ws = await ws_connect(ws_url, max_size=16 * 1024 * 1024)
        self._reader_task = asyncio.create_task(self._reader_loop())

        await self._call("Page.enable")
        await self._call("Runtime.enable")
        await self._call("DOM.enable")
        await self._apply_cep_geolocation(self._state.cep)
        self._state.latency_ms = int((time.monotonic() - t0) * 1000)
        await self.navigate(self._state.target_url, cep=self._state.cep, preset_id=self._state.preset_id)
        await self._call(
            "Page.startScreencast",
            {"format": "jpeg", "quality": 76, "maxWidth": 1280, "maxHeight": 800, "everyNthFrame": 1},
        )

    def is_alive(self) -> bool:
        if self._closed or self._ws is None:
            return False
        return self._proc is None or self._proc.poll() is None

    async def _apply_cep_geolocation(self, cep: str) -> None:
        lat, lon = resolve_cep_geolocation(cep)
        with contextlib.suppress(Exception):
            await self._call(
                "Emulation.setGeolocationOverride",
                {"latitude": lat, "longitude": lon, "accuracy": 50},
            )

    async def _call(
        self,
        method: str,
        params: dict[str, Any] | None = None,
        timeout_s: float = 10.0,
    ) -> dict[str, Any]:
        if self._ws is None:
            raise RuntimeError("CDP WebSocket is not connected.")
        self._req_seq += 1
        req_id = self._req_seq
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[dict[str, Any]] = loop.create_future()
        self._pending[req_id] = fut
        await self._ws.send(json.dumps({"id": req_id, "method": method, "params": params or {}}))
        try:
            return await asyncio.wait_for(fut, timeout=timeout_s)
        finally:
            self._pending.pop(req_id, None)

    async def _reader_loop(self) -> None:
        try:
            async for raw in self._ws:
                msg = json.loads(raw)
                msg_id = msg.get("id")
                if msg_id is not None and msg_id in self._pending:
                    fut = self._pending[msg_id]
                    if not fut.done():
                        if "error" in msg:
                            fut.set_exception(RuntimeError(f"CDP error: {msg['error']}"))
                        else:
                            res = msg.get("result")
                            fut.set_result(dict(res) if isinstance(res, dict) else {})
                    continue

                method = msg.get("method")
                params = msg.get("params") or {}
                if method == "Page.screencastFrame":
                    frame_b64 = str(params.get("data") or "")
                    session_ack_id = params.get("sessionId")
                    if session_ack_id is not None:
                        asyncio.create_task(
                            self._ack_screencast_frame(int(session_ack_id))
                        )
                    if frame_b64:
                        now = time.monotonic()
                        self._frame_times = [t for t in self._frame_times if now - t <= 1.0]
                        self._frame_times.append(now)
                        self._state.fps = len(self._frame_times)
                        self._state.last_frame_b64 = frame_b64
                        await self._broadcast(
                            {
                                "type": "frame",
                                "data": frame_b64,
                                "fps": self._state.fps,
                                "timestamp": _utc_now_iso(),
                            }
                        )
                elif method == "Page.frameNavigated":
                    frame = params.get("frame") or {}
                    if not frame.get("parentId") and frame.get("url"):
                        self._state.target_url = str(frame["url"])
                        await self._emit_state()
                        if not self._navigating and (
                            self._state.control_owner == "human" or self._state.blocked_reason is not None
                        ):
                            self._schedule_gate_refresh(delay_s=0.4)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            self._state.error = str(exc)
            for fut in self._pending.values():
                if not fut.done():
                    fut.set_exception(exc)

    async def _ack_screencast_frame(self, session_ack_id: int) -> None:
        with contextlib.suppress(Exception):
            await self._call("Page.screencastFrameAck", {"sessionId": session_ack_id}, timeout_s=3.0)

    async def _evaluate_page_gate(self) -> tuple[str, str | None]:
        gate_reason: str | None = None
        title = self._state.page_title
        with contextlib.suppress(Exception):
            gate_res = await self._call(
                "Runtime.evaluate",
                {
                    "expression": (
                        "(() => ({"
                        "title: document.title || '',"
                        "text: (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 1200)"
                        "}))()"
                    ),
                    "returnByValue": True,
                },
            )
            gate_val = gate_res.get("result", {}).get("value") or {}
            title = str(gate_val.get("title") or "")
            if title:
                self._state.page_title = title
            gate_reason = detect_waf_or_captcha_gate(
                title,
                str(gate_val.get("text") or ""),
            )
        return title, gate_reason

    async def _capture_and_emit_frame(self) -> None:
        with contextlib.suppress(Exception):
            shot_res = await self._call("Page.captureScreenshot", {"format": "jpeg", "quality": 78})
            shot_b64 = str(shot_res.get("data") or "")
            if shot_b64:
                self._state.last_frame_b64 = shot_b64
                await self._broadcast(
                    {
                        "type": "frame",
                        "data": shot_b64,
                        "fps": max(1, self._state.fps),
                        "timestamp": _utc_now_iso(),
                    }
                )

    async def _refresh_page_gate_state(self) -> None:
        if self._closed or self._ws is None:
            return
        prev_reason = self._state.blocked_reason
        prev_title = self._state.page_title
        new_title, new_reason = await self._evaluate_page_gate()
        self._state.blocked_reason = new_reason
        if prev_reason and not new_reason:
            self._append_step(
                "manual_unlock",
                self._state.target_url,
                "OK",
                f"Verificação concluída manualmente ({new_title or self._state.target_url}); sessão liberada.",
            )
            await self._capture_and_emit_frame()
            await self._emit_state()
        elif not prev_reason and new_reason:
            self._append_step("waf_gate", self._state.target_url, "BLOCKED", new_reason)
            await self._capture_and_emit_frame()
            await self._emit_state()
        elif new_title and new_title != prev_title:
            await self._emit_state()

    def _schedule_gate_refresh(self, delay_s: float = 0.45) -> None:
        if self._closed:
            return
        if self._gate_refresh_task is not None and not self._gate_refresh_task.done():
            self._gate_refresh_task.cancel()

        async def _delayed_refresh() -> None:
            try:
                await asyncio.sleep(delay_s)
                await self._refresh_page_gate_state()
            except asyncio.CancelledError:
                raise
            except Exception:
                return

        self._gate_refresh_task = asyncio.create_task(_delayed_refresh())

    async def navigate(self, url: str, cep: str = "", preset_id: str = "") -> None:
        t0 = time.monotonic()
        self._navigating = True
        try:
            if cep:
                self._state.cep = cep
                await self._apply_cep_geolocation(cep)
            if preset_id:
                self._state.preset_id = preset_id
            self._state.target_url = url
            await self._call("Page.navigate", {"url": url})
            for _ in range(25):
                ready_res = await self._call(
                    "Runtime.evaluate",
                    {
                        "expression": "({ready: document.readyState, title: document.title || ''})",
                        "returnByValue": True,
                    },
                )
                val = ready_res.get("result", {}).get("value") or {}
                if val.get("title"):
                    self._state.page_title = str(val["title"])
                if val.get("ready") == "complete":
                    break
                await asyncio.sleep(0.2)
            await asyncio.sleep(0.15)
            _title, gate_reason = await self._evaluate_page_gate()
            self._state.blocked_reason = gate_reason
            await self._capture_and_emit_frame()
            if gate_reason:
                self._append_step(
                    "waf_gate",
                    url,
                    "BLOCKED",
                    gate_reason,
                    int((time.monotonic() - t0) * 1000),
                )
            else:
                self._append_step(
                    "navigate",
                    url,
                    "OK",
                    f"Página carregada ({self._state.page_title or url}).",
                    int((time.monotonic() - t0) * 1000),
                )
            await self._emit_state()
        finally:
            self._navigating = False

    async def _move_cursor_smoothly(self, to_x: float, to_y: float, action: str) -> None:
        from_x = self._state.cursor.x
        from_y = self._state.cursor.y
        steps = 6
        for idx in range(1, steps + 1):
            if not await self._wait_if_human_paused():
                return
            ratio = idx / steps
            nx = from_x + (to_x - from_x) * ratio
            ny = from_y + (to_y - from_y) * ratio
            await self._call(
                "Input.dispatchMouseEvent",
                {"type": "mouseMoved", "x": nx, "y": ny},
            )
            self._state.cursor.x = nx
            self._state.cursor.y = ny
            self._state.cursor.visible = True
            self._state.cursor.clicking = False
            self._state.cursor.action = action
            await self._broadcast({"type": "cursor", "payload": self._state.cursor.model_dump()})
            await asyncio.sleep(0.04)

    async def _click_at(self, x: float, y: float) -> None:
        self._state.cursor.clicking = True
        await self._broadcast({"type": "cursor", "payload": self._state.cursor.model_dump()})
        await self._call(
            "Input.dispatchMouseEvent",
            {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1},
        )
        await asyncio.sleep(0.05)
        await self._call(
            "Input.dispatchMouseEvent",
            {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1},
        )
        await asyncio.sleep(0.18)
        self._state.cursor.clicking = False
        await self._broadcast({"type": "cursor", "payload": self._state.cursor.model_dump()})

    async def _type_text(self, text: str) -> None:
        chunk_size = 3
        for idx in range(0, len(text), chunk_size):
            if not await self._wait_if_human_paused():
                return
            await self._call("Input.insertText", {"text": text[idx : idx + chunk_size]})
            await asyncio.sleep(0.055)

    async def start_mission(self, mission: str = "commerce_chat") -> LiveSessionSnapshot:
        _ = mission
        await self.stop_mission()
        if self._state.blocked_reason:
            self._append_step(
                "mission_halted",
                self._state.target_url,
                "BLOCKED",
                self._state.blocked_reason,
            )
            await self._emit_state()
            return self.snapshot()
        self._state.control_owner = "bot"
        self._state.bot_running = True
        self._state.cursor.visible = True
        self._resume_event.set()
        self._mission_task = asyncio.create_task(self._run_cdp_mission())
        await self._emit_state()
        return self.snapshot()

    async def _find_dom_candidate(self, kind: str) -> dict[str, Any] | None:
        """Locate a visible interactive CTA, text input, or submit control on arbitrary pages."""
        expr = f"""
        (() => {{
          const kind = {json.dumps(kind)};
          const visibleBox = (el) => {{
            if (!el) return null;
            const style = window.getComputedStyle(el);
            if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return null;
            el.scrollIntoView({{block: 'center', inline: 'center'}});
            const r = el.getBoundingClientRect();
            if (r.width < 16 || r.height < 12) return null;
            return {{x: r.left + r.width / 2, y: r.top + r.height / 2}};
          }};
          const describe = (el, fallback) => (
            (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.innerText || el.id || fallback || '')
              .trim()
              .replace(/\\s+/g, ' ')
              .slice(0, 60)
          );
          if (kind === 'cta') {{
            const exact = document.querySelector('#btn-start-purchase');
            const exactBox = visibleBox(exact);
            if (exactBox) return {{...exactBox, label: describe(exact, '#btn-start-purchase'), tag: 'button'}};
            const nodes = Array.from(document.querySelectorAll('button, a, [role="button"]'));
            const allowRe = /(fazer uma compra|comprar pelo chat|falar no chat|atendimento online|iniciar chat|chat online|fale conosco)/i;
            const denyRe = /(finalizar|pagar|excluir|apagar|sair|logout)/i;
            for (const el of nodes) {{
              const txt = describe(el, '');
              if (!txt || denyRe.test(txt) || !allowRe.test(txt)) continue;
              const box = visibleBox(el);
              if (box) return {{...box, label: txt, tag: el.tagName.toLowerCase()}};
            }}
            return null;
          }}
          if (kind === 'input') {{
            const selectors = [
              '#chat-input',
              'textarea:not([disabled])',
              'input[placeholder*="dúvida" i]:not([disabled])',
              'input[placeholder*="mensagem" i]:not([disabled])',
              'input[placeholder*="message" i]:not([disabled])',
              'input[placeholder*="escreva" i]:not([disabled])',
              'input[type="search"]:not([disabled])',
              'input[type="text"]:not([disabled])',
              '[contenteditable="true"]'
            ];
            for (const sel of selectors) {{
              const candidates = Array.from(document.querySelectorAll(sel));
              for (const el of candidates) {{
                const box = visibleBox(el);
                if (box) return {{...box, label: describe(el, sel), tag: el.tagName.toLowerCase(), isChat: sel === '#chat-input' || /mensagem|message/i.test(sel)}};
              }}
            }}
            return null;
          }}
          if (kind === 'submit') {{
            const exact = document.querySelector('#chat-send');
            const exactBox = visibleBox(exact);
            if (exactBox) return {{...exactBox, label: describe(exact, '#chat-send'), tag: 'button'}};
            const nodes = Array.from(document.querySelectorAll('button[type="submit"], button[aria-label*="enviar" i], button[aria-label*="buscar" i], button[aria-label*="pesquisar" i]'));
            for (const el of nodes) {{
              const box = visibleBox(el);
              if (box) return {{...box, label: describe(el, 'submit'), tag: 'button'}};
            }}
            return null;
          }}
          return null;
        }})()
        """
        res = await self._call("Runtime.evaluate", {"expression": expr, "returnByValue": True})
        val = res.get("result", {}).get("value")
        return val if isinstance(val, dict) and "x" in val and "y" in val else None

    async def _run_cdp_mission(self) -> None:
        try:
            if not await self._wait_if_human_paused():
                return
            cta = await self._find_dom_candidate("cta")
            if cta is not None:
                cx, cy = float(cta["x"]), float(cta["y"])
                cta_label = str(cta.get("label") or "CTA")
                await self._move_cursor_smoothly(cx, cy, "mouse_move")
                self._append_step("mouse_move", cta_label, "OK", f"Cursor movido para '{cta_label}'.")
                await self._emit_state()
                if not await self._wait_if_human_paused():
                    return
                await self._click_at(cx, cy)
                self._append_step("click", cta_label, "OK", f"Clicou em '{cta_label}'.")
                await self._emit_state()
                await asyncio.sleep(0.6)

            field = await self._find_dom_candidate("input")
            if field is not None:
                if not await self._wait_if_human_paused():
                    return
                fx, fy = float(field["x"]), float(field["y"])
                field_label = str(field.get("label") or "input")
                await self._move_cursor_smoothly(fx, fy, "mouse_move")
                await self._click_at(fx, fy)
                if field.get("isChat") or self._state.preset_id == "sandbox":
                    msg_text = f"Quero comprar uma Smart TV para o CEP {self._state.cep}"
                else:
                    msg_text = f"Entrega e compra pelo atendimento para o CEP {self._state.cep}"
                self._append_step("type", field_label, "OK", f"Digitando em '{field_label}': '{msg_text}'.")
                await self._emit_state()
                await self._type_text(msg_text)

                submit = await self._find_dom_candidate("submit")
                if submit is not None and await self._wait_if_human_paused():
                    sx, sy = float(submit["x"]), float(submit["y"])
                    submit_label = str(submit.get("label") or "Enviar")
                    await self._move_cursor_smoothly(sx, sy, "click")
                    await self._click_at(sx, sy)
                else:
                    submit_label = "Enter"
                    await self._call(
                        "Input.dispatchKeyEvent",
                        {"type": "keyDown", "key": "Enter", "code": "Enter", "windowsVirtualKeyCode": 13},
                    )
                    await self._call(
                        "Input.dispatchKeyEvent",
                        {"type": "keyUp", "key": "Enter", "code": "Enter", "windowsVirtualKeyCode": 13},
                    )
                self._append_step("send_message", submit_label, "OK", f"Consulta/mensagem enviada via '{submit_label}'.")
                await self._emit_state()
                await asyncio.sleep(0.7)
            else:
                self._append_step(
                    "inspect",
                    "dom",
                    "SKIPPED",
                    f"Nenhum campo de chat ou busca visível localizado em '{self._state.page_title or self._state.target_url}'.",
                )
                await self._emit_state()

            self._state.bot_running = False
            self._state.cursor.visible = False
            if self._state.control_owner == "bot":
                self._state.control_owner = "idle"
            await self._emit_state()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            self._state.error = str(exc)
            self._state.bot_running = False
            self._state.cursor.visible = False
            self._state.control_owner = "idle"
            await self._emit_state()

    async def handle_human_input(self, payload: dict[str, Any]) -> bool:
        if self._state.control_owner != "human":
            return False
        kind = str(payload.get("kind") or "")
        if kind == "mouse":
            x = max(0.0, min(float(self._state.viewport_width), float(payload.get("x") or 0.0)))
            y = max(0.0, min(float(self._state.viewport_height), float(payload.get("y") or 0.0)))
            evt = str(payload.get("event") or "move")
            if evt == "move":
                await self._call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})
            elif evt == "down":
                await self._call(
                    "Input.dispatchMouseEvent",
                    {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1},
                )
            elif evt == "up":
                await self._call(
                    "Input.dispatchMouseEvent",
                    {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1},
                )
                self._schedule_gate_refresh(delay_s=0.45)
            elif evt == "wheel":
                dy = float(payload.get("delta_y") or 0.0)
                await self._call(
                    "Input.dispatchMouseEvent",
                    {"type": "mouseWheel", "x": x, "y": y, "deltaX": 0, "deltaY": dy},
                )
            return True
        if kind == "key":
            text = str(payload.get("text") or "")
            key = str(payload.get("key") or "")
            if text and len(text) == 1 and ord(text) >= 32:
                await self._call("Input.insertText", {"text": text})
                return True
            key_codes = {"Enter": 13, "Backspace": 8, "Tab": 9, "Escape": 27}
            if key in key_codes:
                code_num = key_codes[key]
                await self._call(
                    "Input.dispatchKeyEvent",
                    {"type": "keyDown", "key": key, "code": key, "windowsVirtualKeyCode": code_num},
                )
                await self._call(
                    "Input.dispatchKeyEvent",
                    {"type": "keyUp", "key": key, "code": key, "windowsVirtualKeyCode": code_num},
                )
                if key == "Enter":
                    self._schedule_gate_refresh(delay_s=0.45)
                return True
        return False

    async def close(self) -> None:
        self._closed = True
        self._resume_event.set()
        if self._gate_refresh_task is not None and not self._gate_refresh_task.done():
            self._gate_refresh_task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._gate_refresh_task
            self._gate_refresh_task = None
        await self.stop_mission()
        if self._ws is not None:
            with contextlib.suppress(Exception):
                await self._call("Page.stopScreencast", timeout_s=2.0)
            with contextlib.suppress(Exception):
                await self._ws.close()
            self._ws = None
        if self._remote_cdp_url and self._remote_target_id:
            with contextlib.suppress(Exception):
                async with httpx.AsyncClient(timeout=2.0) as client:
                    await client.get(f"{self._remote_cdp_url}/json/close/{self._remote_target_id}")
            self._remote_target_id = ""
        if self._reader_task is not None and not self._reader_task.done():
            self._reader_task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._reader_task
            self._reader_task = None
        if self._proc is not None and self._proc.poll() is None:
            with contextlib.suppress(Exception):
                self._proc.terminate()
                self._proc.wait(timeout=3)
            if self._proc.poll() is None:
                with contextlib.suppress(Exception):
                    self._proc.kill()
                    self._proc.wait(timeout=2)
            self._proc = None
        if self._temp_profile is not None:
            with contextlib.suppress(Exception):
                self._temp_profile.cleanup()
            self._temp_profile = None


class IncubatorComputerUseService:
    """Playground-only orchestrator for headless browser probes and live screencast sessions."""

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
        self._live_sessions: dict[str, BaseLiveSessionDriver] = {}
        self._reap_tasks: dict[str, asyncio.Task[None]] = {}
        self._live_lock = asyncio.Lock()

    def cancel_idle_reap(self, session_id: str) -> None:
        task = self._reap_tasks.pop(session_id, None)
        if task is not None and not task.done():
            task.cancel()

    def schedule_idle_reap(self, session_id: str, delay_s: float = 15.0) -> None:
        self.cancel_idle_reap(session_id)

        async def _reap_later() -> None:
            try:
                await asyncio.sleep(delay_s)
                driver = self._live_sessions.get(session_id)
                if driver is not None and driver.subscriber_count() == 0:
                    await self.close_live_session(session_id)
            except asyncio.CancelledError:
                raise

        self._reap_tasks[session_id] = asyncio.create_task(_reap_later())

    def _ensure_playground_enabled(self) -> None:
        edition = (self.settings.hive_edition or "").strip().lower()
        if edition != "playground":
            raise PermissionError(
                f"Incubator Computer Use is restricted to 'playground' edition (current: '{edition}')."
            )
        if not self.settings.enable_incubator_computer_use:
            raise PermissionError(
                "Incubator Computer Use is disabled (enable_incubator_computer_use=False)."
            )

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
            "remote_cdp_url": self.settings.incubator_cu_cdp_url.strip(),
            "allowed_hosts": [
                h.strip()
                for h in self.settings.incubator_cu_allowed_hosts.split(",")
                if h.strip()
            ],
            "active_live_sessions": len(self._live_sessions),
            "last_probe_at": self._last_result.timestamp if self._last_result else None,
        }

    def _normalize_local_base_url(self, base_url: str) -> str:
        clean_base = (base_url or "http://127.0.0.1:8091").strip().rstrip("/")
        parsed = urlparse(clean_base)
        if (parsed.hostname or "").lower() == "testserver":
            return "http://127.0.0.1:8091"
        return clean_base

    def get_presets(
        self,
        *,
        base_url: str = "http://127.0.0.1:8091",
        cep: str = "01310-100",
        scout_id: str = "flora",
    ) -> list[dict[str, str]]:
        clean_base = self._normalize_local_base_url(base_url)
        items: list[dict[str, str]] = []
        for preset in INCUBATOR_TARGET_PRESETS.values():
            url = preset["url"]
            if url.startswith("/"):
                url = f"{clean_base}{url}?cep={quote(cep)}&agent={quote(scout_id)}"
            items.append(
                {
                    "id": preset["id"],
                    "label": preset["label"],
                    "url": url,
                    "description": preset["description"],
                }
            )
        return items

    def resolve_preset_url(
        self,
        *,
        preset_id: str = "sandbox",
        target_url: str = "",
        cep: str = "01310-100",
        scout_id: str = "flora",
        base_url: str = "http://127.0.0.1:8091",
    ) -> tuple[str, str]:
        clean_preset = (preset_id or "sandbox").strip().lower()
        clean_base = self._normalize_local_base_url(base_url)
        if target_url.strip():
            safe = validate_live_target_url(
                target_url.strip(),
                self.settings.incubator_cu_allowed_hosts,
                preset_id=clean_preset,
            )
            return clean_preset, safe
        preset = INCUBATOR_TARGET_PRESETS.get(clean_preset, INCUBATOR_TARGET_PRESETS["sandbox"])
        raw = preset["url"]
        if raw.startswith("/"):
            raw = f"{clean_base}{raw}?cep={quote(cep)}&agent={quote(scout_id)}"
        safe = validate_live_target_url(
            raw,
            self.settings.incubator_cu_allowed_hosts,
            preset_id=preset["id"],
        )
        return preset["id"], safe

    async def start_or_get_live_session(
        self,
        *,
        scout_id: str = "flora",
        cep: str = "01310-100",
        preset_id: str = "sandbox",
        target_url: str = "",
        mode_override: str | None = None,
        base_url: str = "http://127.0.0.1:8091",
    ) -> BaseLiveSessionDriver:
        self._ensure_playground_enabled()
        clean_scout = (scout_id or "flora").strip().lower() or "flora"
        clean_cep = (cep or "01310-100").strip() or "01310-100"
        resolved_preset, safe_url = self.resolve_preset_url(
            preset_id=preset_id,
            target_url=target_url,
            cep=clean_cep,
            scout_id=clean_scout,
            base_url=base_url,
        )
        session_id = f"cu-{clean_scout}"

        async with self._live_lock:
            self.cancel_idle_reap(session_id)
            effective_mode = (
                mode_override or self.settings.incubator_cu_mode or "local_cdp"
            ).strip().lower()
            existing = self._live_sessions.get(session_id)
            desired_remote_cdp = (
                self.settings.incubator_cu_cdp_url.strip().rstrip("/")
                if effective_mode == "remote_cdp"
                else ""
            )
            if effective_mode == "remote_cdp" and not desired_remote_cdp:
                raise ValueError(
                    "Remote CDP URL is required when mode is 'remote_cdp' "
                    "(ex.: http://127.0.0.1:9222 para Donut Browser, Steel ou Chrome visível)."
                )
            if existing is not None:
                snap = existing.snapshot()
                mode_changed = snap.mode != effective_mode
                remote_changed = (
                    isinstance(existing, LiveCdpSession)
                    and existing._remote_cdp_url != desired_remote_cdp
                )
                if existing.is_alive() and not mode_changed and not remote_changed:
                    if snap.target_url != safe_url or snap.cep != clean_cep or snap.preset_id != resolved_preset:
                        await existing.navigate(safe_url, cep=clean_cep, preset_id=resolved_preset)
                    return existing
                self._live_sessions.pop(session_id, None)
                with contextlib.suppress(Exception):
                    await existing.close()

            chrome_path = discover_local_chrome_binary(self.settings.incubator_cu_chrome_bin)
            if effective_mode == "simulated" or (
                effective_mode == "local_cdp" and not chrome_path
            ):
                driver: BaseLiveSessionDriver = LiveSimulatedSession(
                    session_id=session_id,
                    scout_id=clean_scout,
                    cep=clean_cep,
                    preset_id=resolved_preset,
                    target_url=safe_url,
                )
            else:
                db_parent = Path(self.settings.honeycomb_db_path or "./data/honeycomb.sqlite3").resolve().parent
                persistent_profile = str(db_parent / "browser-profiles" / clean_scout)
                driver = LiveCdpSession(
                    session_id=session_id,
                    scout_id=clean_scout,
                    cep=clean_cep,
                    preset_id=resolved_preset,
                    target_url=safe_url,
                    chrome_bin=self.settings.incubator_cu_chrome_bin,
                    remote_cdp_url=desired_remote_cdp,
                    profile_dir=persistent_profile,
                )
            await driver.start()
            self._live_sessions[session_id] = driver
            return driver

    def get_live_session(self, session_id: str) -> BaseLiveSessionDriver | None:
        return self._live_sessions.get(session_id)

    async def close_live_session(self, session_id: str) -> None:
        self.cancel_idle_reap(session_id)
        async with self._live_lock:
            driver = self._live_sessions.pop(session_id, None)
        if driver is not None:
            await driver.close()

    async def shutdown_all_live_sessions(self) -> None:
        for sid in list(self._reap_tasks.keys()):
            self.cancel_idle_reap(sid)
        async with self._live_lock:
            drivers = list(self._live_sessions.values())
            self._live_sessions.clear()
        for driver in drivers:
            with contextlib.suppress(Exception):
                await driver.close()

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
        self._ensure_playground_enabled()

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
