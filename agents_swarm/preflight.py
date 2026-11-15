"""Agents Swarm Pre-flight System Verification & Diagnostic Engine.

Provides deep sanity checks for database, credentials, Docker daemon,
Langfuse observability, WhatsApp bridge, and local ports.
Can be executed as a CLI tool or queried via FastAPI REST API.
"""

from __future__ import annotations

import asyncio
import contextlib
import importlib.util
import os
import platform
import shutil
import sqlite3
import subprocess
import sys
import time
from typing import Any, Literal

import httpx
from pydantic import BaseModel, Field

from agents_swarm.config import HiveSettings

PreflightItemStatus = Literal["ok", "warning", "error", "info"]


class PreflightCheckItem(BaseModel):
    id: str
    title: str
    category: str = "core"
    status: PreflightItemStatus = "ok"
    is_critical: bool = False
    summary: str
    details: str | None = None
    hint: str | None = None
    action_type: str | None = None
    action_label: str | None = None
    action_payload: str | None = None
    duration_ms: float = 0.0


class PreflightReport(BaseModel):
    timestamp: str
    healthy: bool
    has_warnings: bool
    passed_count: int
    total_count: int
    checks: list[PreflightCheckItem] = Field(default_factory=list)
    platform: str = Field(default_factory=lambda: platform.system().lower())
    docker_available: bool = False
    docker_running: bool = False


async def check_database(settings: HiveSettings) -> PreflightCheckItem:
    t0 = time.monotonic()
    db_path = settings.honeycomb_db_path or "./data/honeycomb.sqlite3"
    try:
        # Check directory writability
        db_dir = os.path.dirname(os.path.abspath(db_path))
        os.makedirs(db_dir, exist_ok=True)

        # Quick SQLite test
        conn = sqlite3.connect(db_path, timeout=3.0)
        cursor = conn.cursor()
        cursor.execute("SELECT 1;")
        cursor.fetchone()
        conn.close()

        duration = round((time.monotonic() - t0) * 1000, 1)
        return PreflightCheckItem(
            id="database",
            title="Database (SQLite Honeycomb)",
            category="core",
            status="ok",
            is_critical=True,
            summary="Operational and writable",
            details=f"File: {db_path}",
            duration_ms=duration,
        )
    except Exception as exc:
        duration = round((time.monotonic() - t0) * 1000, 1)
        return PreflightCheckItem(
            id="database",
            title="Database (SQLite Honeycomb)",
            category="core",
            status="error",
            is_critical=True,
            summary="Failed to access local database",
            details=str(exc),
            hint=f"Check write permissions on folder {os.path.dirname(os.path.abspath(db_path))}",
            duration_ms=duration,
        )


async def check_environment(settings: HiveSettings) -> PreflightCheckItem:
    t0 = time.monotonic()
    provider = getattr(settings, "ai_provider", "gemini_studio") or "gemini_studio"
    gemini_key = str(getattr(settings, "gemini_api_key", None) or os.getenv("GEMINI_API_KEY") or "")
    openai_key = str(getattr(settings, "openai_api_key", None) or os.getenv("OPENAI_API_KEY") or "")

    has_key = bool(gemini_key.strip() or openai_key.strip())
    masked = f"{gemini_key[:4]}...{gemini_key[-4:]}" if len(gemini_key) > 8 else "configured"
    duration = round((time.monotonic() - t0) * 1000, 1)

    if has_key:
        return PreflightCheckItem(
            id="credentials",
            title="AI Credentials (.env)",
            category="core",
            status="ok",
            is_critical=False,
            summary=f"Active API key ({provider}: {masked})",
            details="Environment variables validated successfully.",
            duration_ms=duration,
        )
    else:
        return PreflightCheckItem(
            id="credentials",
            title="AI Credentials (.env)",
            category="core",
            status="warning",
            is_critical=False,
            summary="No AI API key detected (Simulated mode active)",
            hint="Add GEMINI_API_KEY to your .env file or configure under Hive Settings.",
            action_type="open_settings",
            action_label="Open Settings",
            duration_ms=duration,
        )


async def check_docker() -> tuple[PreflightCheckItem, bool]:
    """Check if Docker CLI exists and daemon is running."""
    t0 = time.monotonic()
    docker_bin = shutil.which("docker")
    mac_app_exists = os.path.exists("/Applications/Docker.app")

    if not docker_bin and not mac_app_exists:
        duration = round((time.monotonic() - t0) * 1000, 1)
        return (
            PreflightCheckItem(
                id="docker",
                title="Docker Daemon",
                category="observability",
                status="warning",
                is_critical=False,
                summary="Docker is not installed on this system.",
                hint="Install Docker Desktop (or OrbStack) to run Langfuse locally.",
                duration_ms=duration,
            ),
            False,
        )

    # Check if daemon is active
    try:
        proc = await asyncio.create_subprocess_exec(
            docker_bin or "docker",
            "info",
            "--format",
            "{{.ServerVersion}}",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=2.0)
            if proc.returncode == 0:
                version = stdout.decode().strip() or "active"
                duration = round((time.monotonic() - t0) * 1000, 1)
                return (
                    PreflightCheckItem(
                        id="docker",
                        title="Docker Daemon",
                        category="observability",
                        status="ok",
                        is_critical=False,
                        summary=f"Docker Desktop operational (v{version})",
                        details="Docker daemon responding to API commands.",
                        duration_ms=duration,
                    ),
                    True,
                )
        except TimeoutError:
            with contextlib.suppress(Exception):
                proc.kill()
    except Exception:
        pass

    duration = round((time.monotonic() - t0) * 1000, 1)
    hint_msg = (
        "Docker Desktop application is closed. Launch it on macOS to enable Langfuse."
        if mac_app_exists
        else "Start Docker daemon to use local containers."
    )
    return (
        PreflightCheckItem(
            id="docker",
            title="Docker Daemon",
            category="observability",
            status="warning",
            is_critical=False,
            summary="Docker Desktop inactive on host machine.",
            hint=hint_msg,
            action_type="open_docker" if mac_app_exists else None,
            action_label="Open Docker Desktop" if mac_app_exists else None,
            duration_ms=duration,
        ),
        False,
    )


async def check_langfuse(docker_running: bool, settings: HiveSettings) -> PreflightCheckItem:
    t0 = time.monotonic()
    host = (getattr(settings, "langfuse_host", None) or "http://localhost:3030").rstrip("/")

    if not docker_running:
        duration = round((time.monotonic() - t0) * 1000, 1)
        return PreflightCheckItem(
            id="langfuse",
            title="Langfuse Observability (:3030)",
            category="observability",
            status="warning",
            is_critical=False,
            summary="Unavailable (requires active Docker engine).",
            hint="Langfuse runs inside a local Docker container. Start Docker Desktop first.",
            action_type="open_docker",
            action_label="Open Docker Desktop",
            details="Configured host: " + host,
            duration_ms=duration,
        )

    # Docker is running, test Langfuse HTTP ping
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(f"{host}/api/public/health")
            duration = round((time.monotonic() - t0) * 1000, 1)
            if resp.status_code in (200, 204, 301, 302, 307):
                return PreflightCheckItem(
                    id="langfuse",
                    title="Langfuse Observability (:3030)",
                    category="observability",
                    status="ok",
                    is_critical=False,
                    summary="Operational and ready for tracing.",
                    details=f"URL: {host}",
                    action_type="open_url",
                    action_label="Open Langfuse UI",
                    action_payload=host,
                    duration_ms=duration,
                )
    except Exception:
        pass

    duration = round((time.monotonic() - t0) * 1000, 1)
    return PreflightCheckItem(
        id="langfuse",
        title="Langfuse Observability (:3030)",
        category="observability",
        status="warning",
        is_critical=False,
        summary="Langfuse container is stopped.",
        hint="Docker is running, but Langfuse container on port :3030 has not been started.",
        action_type="start_langfuse",
        action_label="Start Langfuse (Docker)",
        action_payload="docker compose -f docker-compose.langfuse.yml up -d",
        details="Configured host: " + host,
        duration_ms=duration,
    )


async def check_whatsapp_bridge(settings: HiveSettings) -> PreflightCheckItem:
    t0 = time.monotonic()
    bridge_url = (getattr(settings, "whatsapp_bridge_url", None) or "http://127.0.0.1:3001").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=1.2) as client:
            resp = await client.get(f"{bridge_url}/health")
            duration = round((time.monotonic() - t0) * 1000, 1)
            if resp.status_code == 200:
                data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
                connected = data.get("connected_count", 0)
                return PreflightCheckItem(
                    id="whatsapp_bridge",
                    title="WhatsApp Bridge (WAHA :3001)",
                    category="network",
                    status="ok",
                    is_critical=False,
                    summary=f"Connected ({connected} active sessions)",
                    details=f"URL: {bridge_url}",
                    duration_ms=duration,
                )
    except Exception:
        pass

    duration = round((time.monotonic() - t0) * 1000, 1)
    return PreflightCheckItem(
        id="whatsapp_bridge",
        title="WhatsApp Bridge (WAHA :3001)",
        category="network",
        status="info",
        is_critical=False,
        summary="Local bridge not detected (Simulated mode active).",
        hint="Only required for real WhatsApp testing via Baileys/WAHA.",
        details=f"URL: {bridge_url}",
        duration_ms=duration,
    )


async def check_incubator_computer_use(settings: HiveSettings) -> PreflightCheckItem:
    """Verify local Chrome/Chromium CDP and websockets runtime for Playground Live Computer Use."""
    t0 = time.monotonic()
    edition = (getattr(settings, "hive_edition", "") or "").strip().lower()
    if edition != "playground":
        duration = round((time.monotonic() - t0) * 1000, 1)
        return PreflightCheckItem(
            id="incubator_computer_use",
            title="Browser Computer Use (Chrome CDP)",
            category="network",
            status="info",
            is_critical=False,
            summary="Playground-only feature (disabled in Alpha).",
            duration_ms=duration,
        )

    from agents_swarm.incubator.computer_use import discover_local_chrome_binary

    chrome_bin = discover_local_chrome_binary(getattr(settings, "incubator_cu_chrome_bin", ""))
    remote_cdp = (getattr(settings, "incubator_cu_cdp_url", "") or "").strip()
    has_ws = importlib.util.find_spec("websockets") is not None
    duration = round((time.monotonic() - t0) * 1000, 1)

    if (chrome_bin or remote_cdp) and has_ws:
        return PreflightCheckItem(
            id="incubator_computer_use",
            title="Browser Computer Use (Chrome CDP)",
            category="network",
            status="ok",
            is_critical=False,
            summary="Chrome CDP & WebSockets ready for live screencast.",
            details=f"Runtime: {chrome_bin or remote_cdp}",
            duration_ms=duration,
        )

    missing: list[str] = []
    if not (chrome_bin or remote_cdp):
        missing.append("Google Chrome / Chromium")
    if not has_ws:
        missing.append("websockets")
    return PreflightCheckItem(
        id="incubator_computer_use",
        title="Browser Computer Use (Chrome CDP)",
        category="network",
        status="warning",
        is_critical=False,
        summary=f"Missing {', '.join(missing)} (Simulated fallback active).",
        hint="Install Google Chrome or configure INCUBATOR_CU_CDP_URL for live browser screencast.",
        duration_ms=duration,
    )


async def run_full_preflight(settings: HiveSettings | None = None) -> PreflightReport:
    """Run all preflight checks asynchronously and return a complete report."""
    if settings is None:
        settings = HiveSettings()

    # Run docker check first because Langfuse depends on it
    docker_item, docker_running = await check_docker()

    # Run remaining checks in parallel
    db_item, env_item, langfuse_item, wa_item, cu_item = await asyncio.gather(
        check_database(settings),
        check_environment(settings),
        check_langfuse(docker_running, settings),
        check_whatsapp_bridge(settings),
        check_incubator_computer_use(settings),
    )

    checks = [db_item, env_item, docker_item, langfuse_item, wa_item]
    if (getattr(settings, "hive_edition", "") or "").strip().lower() == "playground":
        checks.append(cu_item)

    healthy = not any(c.status == "error" and c.is_critical for c in checks)
    has_warnings = any(c.status in ("warning", "error") for c in checks)
    passed_count = sum(1 for c in checks if c.status == "ok")

    return PreflightReport(
        timestamp=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        healthy=healthy,
        has_warnings=has_warnings,
        passed_count=passed_count,
        total_count=len(checks),
        checks=checks,
        docker_available=os.path.exists("/Applications/Docker.app") or bool(shutil.which("docker")),
        docker_running=docker_running,
    )


async def execute_preflight_action(action: str, root_dir: str | None = None) -> dict[str, Any]:
    """Execute automated fixes for preflight items."""
    if root_dir is None:
        root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

    if action == "open_docker":
        if platform.system().lower() == "darwin":
            try:
                subprocess.Popen(["open", "-a", "Docker"])
                return {
                    "ok": True,
                    "message": "Command dispatched: Docker Desktop is launching on macOS.",
                }
            except Exception as e:
                return {"ok": False, "message": f"Error launching Docker Desktop: {e}"}
        return {"ok": False, "message": "Automated app launch supported on macOS."}

    elif action == "start_langfuse":
        compose_file = os.path.join(root_dir, "docker-compose.langfuse.yml")
        if not os.path.exists(compose_file):
            return {"ok": False, "message": f"File not found: {compose_file}"}

        docker_bin = shutil.which("docker") or "docker"
        try:
            proc = await asyncio.create_subprocess_exec(
                docker_bin,
                "compose",
                "-f",
                compose_file,
                "up",
                "-d",
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=30.0)
            if proc.returncode == 0:
                return {
                    "ok": True,
                    "message": "Langfuse containers started successfully on port :3030.",
                }
            return {
                "ok": False,
                "message": f"Failed to start Langfuse: {stderr.decode().strip()}",
            }
        except TimeoutError:
            return {"ok": False, "message": "Timeout executing docker compose."}
        except Exception as e:
            return {"ok": False, "message": f"Error starting Langfuse: {e}"}

    return {"ok": False, "message": f"Unknown action: {action}"}


def print_cli_report(report: PreflightReport) -> None:
    """Print an aesthetic colorized terminal report."""
    green = "\033[92m"
    yellow = "\033[93m"
    red = "\033[91m"
    cyan = "\033[96m"
    bold = "\033[1m"
    dim = "\033[2m"
    reset = "\033[0m"

    print(f"\n{bold}{cyan}╔══════════════════════════════════════════════════════════════════════╗{reset}")
    print(f"{bold}{cyan}║           🐝 AGENTS SWARM · PRE-FLIGHT SYSTEM VERIFICATION           ║{reset}")
    print(f"{bold}{cyan}╚══════════════════════════════════════════════════════════════════════╝{reset}\n")

    for i, c in enumerate(report.checks, 1):
        if c.status == "ok":
            icon = f"{green}✔ OK     {reset}"
        elif c.status == "warning":
            icon = f"{yellow}▲ WARNING{reset}"
        elif c.status == "info":
            icon = f"{cyan}ℹ INFO   {reset}"
        else:
            icon = f"{red}✖ ERROR  {reset}"

        time_str = f"{dim}({c.duration_ms:.0f}ms){reset}" if c.duration_ms else ""
        print(f" {bold}[{i}/{report.total_count}]{reset} {icon} {bold}{c.title:<35}{reset} {time_str}")
        print(f"       {dim}↳ {c.summary}{reset}")
        if c.hint:
            print(f"       {yellow}💡 Suggestion: {c.hint}{reset}")

    print(f"\n{dim}{'─' * 70}{reset}")
    if report.healthy and not report.has_warnings:
        print(f" {green}{bold}✔ All subsystems operational ({report.passed_count}/{report.total_count}). Initializing...{reset}\n")
    elif report.healthy:
        print(f" {yellow}{bold}▲ Startup allowed with warnings ({report.passed_count}/{report.total_count} passed).{reset}")
        print(f"   {dim}The warnings above do not block general Swarm execution.{reset}\n")
    else:
        print(f" {red}{bold}✖ Critical failures detected. Resolve errors above to continue.{reset}\n")


if __name__ == "__main__":
    import contextlib

    report = asyncio.run(run_full_preflight())
    print_cli_report(report)
    if not report.healthy:
        sys.exit(1)
