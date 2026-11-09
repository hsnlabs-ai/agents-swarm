"""Agents Swarm Pre-flight System Verification & Diagnostic Engine.

Provides deep sanity checks for database, credentials, Docker daemon,
Langfuse observability, WhatsApp bridge, and local ports.
Can be executed as a CLI tool or queried via FastAPI REST API.
"""

from __future__ import annotations

import asyncio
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
            title="Banco de Dados (SQLite Honeycomb)",
            category="core",
            status="ok",
            is_critical=True,
            summary="Operacional e gravável",
            details=f"Arquivo: {db_path}",
            duration_ms=duration,
        )
    except Exception as exc:
        duration = round((time.monotonic() - t0) * 1000, 1)
        return PreflightCheckItem(
            id="database",
            title="Banco de Dados (SQLite Honeycomb)",
            category="core",
            status="error",
            is_critical=True,
            summary="Falha ao acessar banco de dados local",
            details=str(exc),
            hint=f"Verifique as permissões de escrita na pasta {os.path.dirname(os.path.abspath(db_path))}",
            duration_ms=duration,
        )


async def check_environment(settings: HiveSettings) -> PreflightCheckItem:
    t0 = time.monotonic()
    provider = getattr(settings, "ai_provider", "gemini_studio") or "gemini_studio"
    gemini_key = getattr(settings, "gemini_api_key", None) or os.getenv("GEMINI_API_KEY", "")
    openai_key = getattr(settings, "openai_api_key", None) or os.getenv("OPENAI_API_KEY", "")

    has_key = bool(gemini_key.strip() or openai_key.strip())
    masked = f"{gemini_key[:4]}...{gemini_key[-4:]}" if len(gemini_key) > 8 else "configurada"
    duration = round((time.monotonic() - t0) * 1000, 1)

    if has_key:
        return PreflightCheckItem(
            id="credentials",
            title="Credenciais de IA (.env)",
            category="core",
            status="ok",
            is_critical=False,
            summary=f"Chave de API ativa ({provider}: {masked})",
            details="Variáveis de ambiente validadas com sucesso.",
            duration_ms=duration,
        )
    else:
        return PreflightCheckItem(
            id="credentials",
            title="Credenciais de IA (.env)",
            category="core",
            status="warning",
            is_critical=False,
            summary="Nenhuma chave de IA detectada (modo Simulado ativo)",
            hint="Adicione GEMINI_API_KEY no arquivo .env ou configure nas Configurações da Colmeia.",
            action_type="open_settings",
            action_label="Abrir Configurações",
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
                summary="Docker não está instalado no sistema.",
                hint="Instale o Docker Desktop (ou OrbStack) para executar o Langfuse localmente.",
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
                version = stdout.decode().strip() or "ativo"
                duration = round((time.monotonic() - t0) * 1000, 1)
                return (
                    PreflightCheckItem(
                        id="docker",
                        title="Docker Daemon",
                        category="observability",
                        status="ok",
                        is_critical=False,
                        summary=f"Docker Desktop operacional (v{version})",
                        details="Daemon do Docker respondendo a comandos da API.",
                        duration_ms=duration,
                    ),
                    True,
                )
        except asyncio.TimeoutError:
            with contextlib.suppress(Exception):
                proc.kill()
    except Exception:
        pass

    duration = round((time.monotonic() - t0) * 1000, 1)
    hint_msg = (
        "O aplicativo Docker Desktop está fechado. Abra-o no macOS para habilitar o Langfuse."
        if mac_app_exists
        else "Inicie o daemon do Docker para usar containers locais."
    )
    return (
        PreflightCheckItem(
            id="docker",
            title="Docker Daemon",
            category="observability",
            status="warning",
            is_critical=False,
            summary="Docker Desktop inativo no computador.",
            hint=hint_msg,
            action_type="open_docker" if mac_app_exists else None,
            action_label="Abrir Docker Desktop" if mac_app_exists else None,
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
            summary="Indisponível (requer Docker ativo).",
            hint="O Langfuse roda em um container Docker local. Inicie o Docker Desktop primeiro.",
            action_type="open_docker",
            action_label="Abrir Docker Desktop",
            details="Host configurado: " + host,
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
                    summary="Operacional e pronto para rastreamento.",
                    details=f"URL: {host}",
                    action_type="open_url",
                    action_label="Abrir Langfuse UI",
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
        summary="Container do Langfuse está parado.",
        hint="O Docker está rodando, mas o container do Langfuse na porta :3030 não foi iniciado.",
        action_type="start_langfuse",
        action_label="Iniciar Langfuse (Docker)",
        action_payload="docker compose -f docker-compose.langfuse.yml up -d",
        details="Host configurado: " + host,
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
                    summary=f"Conectado ({connected} sessões ativas)",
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
        summary="Bridge local não detectado (modo Simulado ativo).",
        hint="Necessário apenas para testes com WhatsApp real via Baileys/WAHA.",
        details=f"URL: {bridge_url}",
        duration_ms=duration,
    )


async def run_full_preflight(settings: HiveSettings | None = None) -> PreflightReport:
    """Run all preflight checks asynchronously and return a complete report."""
    if settings is None:
        settings = HiveSettings()

    # Run docker check first because Langfuse depends on it
    docker_item, docker_running = await check_docker()

    # Run remaining checks in parallel
    db_item, env_item, langfuse_item, wa_item = await asyncio.gather(
        check_database(settings),
        check_environment(settings),
        check_langfuse(docker_running, settings),
        check_whatsapp_bridge(settings),
    )

    checks = [db_item, env_item, docker_item, langfuse_item, wa_item]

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
                    "message": "Comando enviado: Docker Desktop está sendo inicializado no macOS.",
                }
            except Exception as e:
                return {"ok": False, "message": f"Erro ao abrir Docker Desktop: {e}"}
        return {"ok": False, "message": "Abertura automática de app suportada no macOS."}

    elif action == "start_langfuse":
        compose_file = os.path.join(root_dir, "docker-compose.langfuse.yml")
        if not os.path.exists(compose_file):
            return {"ok": False, "message": f"Arquivo não encontrado: {compose_file}"}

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
                    "message": "Containers do Langfuse iniciados com sucesso na porta :3030.",
                }
            return {
                "ok": False,
                "message": f"Falha ao iniciar Langfuse: {stderr.decode().strip()}",
            }
        except asyncio.TimeoutError:
            return {"ok": False, "message": "Timeout ao executar docker compose."}
        except Exception as e:
            return {"ok": False, "message": f"Erro ao iniciar Langfuse: {e}"}

    return {"ok": False, "message": f"Ação desconhecida: {action}"}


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
            icon = f"{yellow}▲ AVISO  {reset}"
        elif c.status == "info":
            icon = f"{cyan}ℹ INFO   {reset}"
        else:
            icon = f"{red}✖ ERRO   {reset}"

        time_str = f"{dim}({c.duration_ms:.0f}ms){reset}" if c.duration_ms else ""
        print(f" {bold}[{i}/{report.total_count}]{reset} {icon} {bold}{c.title:<35}{reset} {time_str}")
        print(f"       {dim}↳ {c.summary}{reset}")
        if c.hint:
            print(f"       {yellow}💡 Sugestão: {c.hint}{reset}")

    print(f"\n{dim}{'─' * 70}{reset}")
    if report.healthy and not report.has_warnings:
        print(f" {green}{bold}✔ Todos os subsistemas operacionais ({report.passed_count}/{report.total_count}). Inicializando...{reset}\n")
    elif report.healthy:
        print(f" {yellow}{bold}▲ Inicialização liberada com avisos ({report.passed_count}/{report.total_count} perfeitos).{reset}")
        print(f"   {dim}Os avisos acima não impedem a execução geral do Swarm.{reset}\n")
    else:
        print(f" {red}{bold}✖ Falhas críticas detectadas. Corrija os erros acima para continuar.{reset}\n")


if __name__ == "__main__":
    import contextlib

    report = asyncio.run(run_full_preflight())
    print_cli_report(report)
    if not report.healthy:
        sys.exit(1)
