"""Parser and service for What's New changelogs and system update status."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from agents_swarm import __version__


class ReleaseNoteScene(BaseModel):
    """Visual preview scene in the What's New modal."""

    headline: str
    line: str
    capture: str | None = None
    seconds: int = Field(default=5, ge=1, le=60)


class WhatsNewPayload(BaseModel):
    """Schema-compliant What's New response modeled after hyperframes / Keep a Changelog."""

    schema_version: int = Field(default=1, alias="schema")
    build: str
    version: str
    date: str
    title: str
    summary: str
    new: list[str] = Field(default_factory=list)
    improved: list[str] = Field(default_factory=list)
    fixed: list[str] = Field(default_factory=list)
    commits: list[str] = Field(default_factory=list)
    scenes: list[ReleaseNoteScene] = Field(default_factory=list)

    model_config = {"populate_by_name": True}


class SystemVersionInfo(BaseModel):
    """System version and update status."""

    current_version: str
    channel: str = "alpha"
    update_available: bool = False
    latest_version: str
    whats_new_available: bool = True
    build_label: str


def _clean_markdown_bullet(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith(("- ", "* ")):
        cleaned = cleaned[2:].strip()
    # Remove markdown link formatting e.g. [text](url) -> text
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    return cleaned


def parse_changelog(
    changelog_text: str, target_version: str | None = None
) -> dict[str, Any] | None:
    """Parse Keep a Changelog markdown into structured dictionary."""
    # Find version headers like '## [2.12.0-alpha.2] - 2026-11-09' or '## [2.12.0]'
    header_pattern = re.compile(
        r"^##\s+\[(?P<version>[^\]]+)\](?:\s+-\s+(?P<date>\d{4}-\d{2}-\d{2}))?",
        re.MULTILINE,
    )

    matches = list(header_pattern.finditer(changelog_text))
    if not matches:
        return None

    target_match = None
    target_idx = 0
    if target_version:
        for i, m in enumerate(matches):
            if m.group("version") == target_version:
                target_match = m
                target_idx = i
                break
    if not target_match:
        target_match = matches[0]
        target_idx = 0

    ver = target_match.group("version")
    date_str = target_match.group("date") or "2026-11-10"

    content_start = target_match.end()
    content_end = (
        matches[target_idx + 1].start()
        if target_idx + 1 < len(matches)
        else len(changelog_text)
    )
    block = changelog_text[content_start:content_end]

    # Split sections: ### Added, ### Fixed, ### Changed, ### Performance
    section_pattern = re.compile(r"^###\s+([A-Za-z]+)", re.MULTILINE)
    section_matches = list(section_pattern.finditer(block))

    new_items: list[str] = []
    improved_items: list[str] = []
    fixed_items: list[str] = []

    for idx, sm in enumerate(section_matches):
        sec_name = sm.group(1).lower()
        sec_start = sm.end()
        sec_end = (
            section_matches[idx + 1].start()
            if idx + 1 < len(section_matches)
            else len(block)
        )
        sec_text = block[sec_start:sec_end]
        bullets = [
            _clean_markdown_bullet(line)
            for line in sec_text.splitlines()
            if line.strip().startswith(("-", "*"))
        ]
        if sec_name in ("added", "new"):
            new_items.extend(bullets)
        elif sec_name in ("changed", "improved", "performance", "perf", "refactor"):
            improved_items.extend(bullets)
        elif sec_name in ("fixed", "fix", "security"):
            fixed_items.extend(bullets)

    # Extract first headline / summary from block
    summary_match = re.search(r"^\s*([A-Za-z0-9_].+)$", block, re.MULTILINE)
    summary = summary_match.group(1).strip() if summary_match else ""
    if summary.startswith("**Macro-Funcionalidades"):
        summary = "Melhorias de estabilidade, guardrails e atualizações contínuas da colmeia."
    elif not summary:
        summary = f"Agents Swarm versão {ver} com novas melhorias."

    return {
        "build": f"v{ver}",
        "version": ver,
        "date": date_str,
        "title": f"Agents Swarm v{ver}",
        "summary": summary,
        "new": new_items,
        "improved": improved_items,
        "fixed": fixed_items,
    }


def get_current_whats_new(
    repo_root: Path | None = None, target_version: str | None = None
) -> WhatsNewPayload:
    """Return structured What's New payload for the active release."""
    root = repo_root or Path(__file__).resolve().parents[2]
    changelog_path = root / "CHANGELOG.md"

    active_ver = target_version or __version__
    parsed = None
    if changelog_path.exists():
        try:
            content = changelog_path.read_text(encoding="utf-8")
            parsed = parse_changelog(content, active_ver)
        except Exception:
            parsed = None

    if not parsed:
        parsed = {
            "build": f"v{active_ver}",
            "version": active_ver,
            "date": "2026-11-10",
            "title": f"Agents Swarm v{active_ver}",
            "summary": "Melhorias operacionais, guardrails e interface reativa da colmeia.",
            "new": [
                "What's New Modal: modal nativo com visualizador de cenas e notas da release",
                "Draw with Framey & Agent: ferramenta de anotações visuais com pincel acoplado ao chat",
                "Update Notifier: indicador reativo de versão e atualizações contínuas",
            ],
            "improved": [
                "Traços de desenho com suavização e atenuação caligráfica (ink tapering)",
                "Feedback de pré-voo e telemetria de agentes otimizados",
            ],
            "fixed": [
                "Sincronização determinística entre instâncias dev, stable e playground",
            ],
        }

    # Ensure rich visual scenes are always available
    scenes = [
        ReleaseNoteScene(
            headline="Draw with Framey & Agent",
            line="Ative o modo de desenho: desenhe sobre a colmeia para guiar os agentes visualmente.",
            capture="/brand/draw-with-agent-preview.png",
            seconds=6,
        ),
        ReleaseNoteScene(
            headline="What's New Interativo",
            line="Acompanhe novidades, melhorias e correções a cada bump SemVer sem sair da colmeia.",
            capture="/brand/whats-new-preview.png",
            seconds=5,
        ),
        ReleaseNoteScene(
            headline="Atualizações Contínuas",
            line="Notificação reativa da versão com botão de atualização rápida e sem quebra de estado.",
            capture="/brand/update-notifier-preview.png",
            seconds=4,
        ),
    ]

    # Fetch recent git commits pushed to GitHub if available
    recent_commits: list[str] = []
    try:
        git_res = subprocess.run(
            ["git", "-C", str(root), "log", "-n", "8", "--pretty=format:%h %s"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if git_res.returncode == 0 and git_res.stdout.strip():
            recent_commits = [
                c.strip() for c in git_res.stdout.strip().splitlines() if c.strip()
            ]
    except Exception:
        recent_commits = []

    if not recent_commits and parsed:
        # Fallback to changelog bullet entries as commit representations
        recent_commits = (parsed["new"] + parsed["improved"] + parsed["fixed"])[:6]

    return WhatsNewPayload(
        schema=1,
        build=parsed["build"],
        version=parsed["version"],
        date=parsed["date"],
        title=parsed["title"],
        summary=parsed["summary"],
        new=parsed["new"],
        improved=parsed["improved"],
        fixed=parsed["fixed"],
        commits=recent_commits,
        scenes=scenes,
    )


def check_system_update(
    root_dir: Path | None = None,
    force_simulate: bool = False,
) -> dict[str, Any]:
    """Check if an update is available for Agents Swarm."""
    current_ver = __version__
    if force_simulate:
        return {
            "current_version": current_ver,
            "latest_version": f"{current_ver}+update",
            "update_available": True,
            "status": "update-available",
            "message": "Nova atualização disponível para instalação.",
        }

    flag_file = Path.home() / ".agents-swarm" / "update_available.flag"
    if flag_file.exists():
        return {
            "current_version": current_ver,
            "latest_version": f"{current_ver}+update",
            "update_available": True,
            "status": "update-available",
            "message": "Nova atualização disponível para instalação.",
        }

    if root_dir is None:
        root_dir = Path(__file__).resolve().parent.parent.parent

    update_available = False
    latest_ver = current_ver
    try:
        res = subprocess.run(
            ["git", "-C", str(root_dir), "status", "-uno"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if "Your branch is behind" in res.stdout:
            update_available = True
            latest_ver = f"{current_ver}+remote"
    except Exception:
        pass

    return {
        "current_version": current_ver,
        "latest_version": latest_ver,
        "update_available": update_available,
        "status": "update-available" if update_available else "up-to-date",
        "message": "Nova atualização disponível." if update_available else "Latest Version",
    }

