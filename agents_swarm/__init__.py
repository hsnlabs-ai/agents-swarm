"""Agents Swarm: Biomimetic Hive Architecture & Spatial Workspace."""

from pathlib import Path

_VERSION_FILE = Path(__file__).resolve().parent.parent / "VERSION"
try:
    __version__ = _VERSION_FILE.read_text(encoding="utf-8").strip() or "1.35.0-playground.3"
except OSError:
    __version__ = "1.35.0-playground.3"

__all__ = ["__version__"]
