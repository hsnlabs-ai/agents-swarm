#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — SemVer Auto-Bump + Changelog + Automated Release Commit
#
# Usage:
#   ./scripts/auto_commit_release.sh "change description" [--push] [--no-promote]
#
# What this script automates:
# 1. Detects Conventional Commits prefix (feat:, fix:, docs:, etc.) if omitted
# 2. Computes the next SemVer version (MAJOR, MINOR, or PATCH) from VERSION,
#    supporting pre-release channels (-alpha.N and -playground.N)
# 3. Synchronizes VERSION, pyproject.toml (root + packages), package.json & __init__.py
# 4. Updates CHANGELOG.md automatically with today's ISO date
# 5. Runs git add + git commit + git tag vX.Y.Z (and git push if --push is passed)
# 6. Promotes automatically to Stable on macOS (~/Apps/agents-swarm-stable -> :8090 / :5173)
# ==============================================================================
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"

ROOT_DIR="$(cd -L "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -L)"
cd "$ROOT_DIR"

RAW_MSG="${1:-}"
PUSH_FLAG="${2:-}"
PROMOTE_FLAG="${3:-}"

if [[ -z "$RAW_MSG" ]]; then
  RAW_MSG="feat: update Agents Swarm features"
fi

PATTERN='^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-zA-Z0-9_./-]+\))?!?: .+'
if ! [[ "$RAW_MSG" =~ $PATTERN ]]; then
  LOWER_MSG="$(echo "$RAW_MSG" | tr '[:upper:]' '[:lower:]')"
  PREFIX="feat"
  if [[ "$LOWER_MSG" =~ (corrig|bug|erro|fix|ajust|consert|falha|crash) ]]; then
    PREFIX="fix"
  elif [[ "$LOWER_MSG" =~ (doc|readme|changelog) ]]; then
    PREFIX="docs"
  elif [[ "$LOWER_MSG" =~ (refator|refactor) ]]; then
    PREFIX="refactor"
  fi
  COMMIT_MSG="${PREFIX}: ${RAW_MSG}"
else
  COMMIT_MSG="$RAW_MSG"
fi

# Preflight quality gate (deterministic CI parity)
if [[ -x "$ROOT_DIR/.githooks/pre-commit" ]]; then
  "$ROOT_DIR/.githooks/pre-commit"
fi

# Stage all modified and untracked workspace files (respecting .gitignore) if none are currently staged
if git diff --cached --quiet; then
  git add -A
fi

NEXT_VERSION="$(python3 - "$ROOT_DIR" "$COMMIT_MSG" << 'PYEOF'
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

root = Path(sys.argv[1])
msg = sys.argv[2].strip()

cur = (root / "VERSION").read_text(encoding="utf-8").strip().lstrip("v") if (root / "VERSION").is_file() else "1.1.0"
m = re.match(r"^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+)(?:\.(\d+))?)?", cur)
if m:
    major, minor, patch = int(m.group(1)), int(m.group(2)), int(m.group(3))
    channel = m.group(4) or ""
    pre_num = int(m.group(5)) if m.group(5) is not None else None
else:
    major, minor, patch, channel, pre_num = 1, 1, 0, "", None

bump_kind = "patch"
if re.match(r"^[a-zA-Z]+(\([^)]+\))?!:", msg) or "BREAKING CHANGE" in msg:
    bump_kind = "major"
    major += 1
    minor = 0
    patch = 0
    if pre_num is not None:
        pre_num = 1
    section_title = "### Changed (`BREAKING`)"
elif re.match(r"^feat(\([^)]+\))?:", msg):
    bump_kind = "minor"
    minor += 1
    patch = 0
    if pre_num is not None:
        pre_num = 1
    section_title = "### Added (`feat`)"
elif re.match(r"^(fix|perf)(\([^)]+\))?:", msg):
    if pre_num is not None:
        pre_num += 1
    else:
        patch += 1
    section_title = "### Fixed (`fix`)"
elif re.match(r"^docs(\([^)]+\))?:", msg):
    if pre_num is not None:
        pre_num += 1
    else:
        patch += 1
    section_title = "### Documentation (`docs`)"
else:
    if pre_num is not None:
        pre_num += 1
    else:
        patch += 1
    section_title = "### Maintenance (`chore` / `refactor`)"

if channel and pre_num is not None:
    next_ver = f"{major}.{minor}.{patch}-{channel}.{pre_num}"
elif channel:
    next_ver = f"{major}.{minor}.{patch}-{channel}"
else:
    next_ver = f"{major}.{minor}.{patch}"
today = datetime.now().strftime("%Y-%m-%d")

# Detect touched macro-features via commit scope + git diff --cached --name-only
scope_match = re.match(r"^[a-zA-Z]+\(([^)]+)\)!?:", msg)
commit_scope = scope_match.group(1).strip().lower() if scope_match else ""

try:
    staged_out = subprocess.check_output(
        ["git", "diff", "--cached", "--name-only"],
        cwd=str(root),
        stderr=subprocess.DEVNULL,
    ).decode("utf-8")
    staged_files = [line.strip() for line in staged_out.splitlines() if line.strip()]
except Exception:
    staged_files = []

versions_path = root / "VERSIONS.json"
bumped_modules_summary = []

if versions_path.is_file():
    try:
        v_manifest = json.loads(versions_path.read_text(encoding="utf-8"))
        modules = v_manifest.get("modules", {})
        matched_keys = set()

        for mod_key, mod_info in modules.items():
            scopes = [s.lower() for s in mod_info.get("scopes", [])]
            if commit_scope and (commit_scope == mod_key.lower() or commit_scope in scopes):
                matched_keys.add(mod_key)
            for prefix in mod_info.get("paths", []):
                for fpath in staged_files:
                    if fpath == prefix or fpath.startswith(prefix):
                        matched_keys.add(mod_key)

        for mod_key in sorted(matched_keys):
            mod_info = modules[mod_key]
            old_mod_ver = str(mod_info.get("version", "1.0.0")).lstrip("v")
            mm = re.match(r"^(\d+)\.(\d+)\.(\d+)", old_mod_ver)
            m_maj, m_min, m_pat = (int(mm.group(1)), int(mm.group(2)), int(mm.group(3))) if mm else (1, 0, 0)
            if bump_kind == "major":
                m_maj, m_min, m_pat = m_maj + 1, 0, 0
            elif bump_kind == "minor":
                m_min, m_pat = m_min + 1, 0
            else:
                m_pat += 1
            new_mod_ver = f"{m_maj}.{m_min}.{m_pat}"
            mod_info["version"] = new_mod_ver
            mod_info["updated_at"] = today
            bumped_modules_summary.append(f"`{mod_key}` (`v{old_mod_ver}` -> `v{new_mod_ver}`)")

        v_manifest["platform_version"] = next_ver
        v_manifest["updated_at"] = today
        versions_path.write_text(json.dumps(v_manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    except Exception:
        pass

modules_line = ""
if bumped_modules_summary:
    modules_line = f"**Macro-Funcionalidades atualizadas**: {', '.join(bumped_modules_summary)}\n\n"

entry = f"## [{next_ver}] - {today}\n\n{modules_line}{section_title}\n- {msg}\n"
changelog_path = root / "CHANGELOG.md"
if changelog_path.is_file():
    existing = changelog_path.read_text(encoding="utf-8")
    if f"## [{next_ver}]" in existing:
        updated = existing
    else:
        marker = "\n## ["
        idx = existing.find(marker)
        if idx != -1:
            updated = existing[:idx] + "\n" + entry + "\n---\n" + existing[idx:]
        else:
            updated = existing.rstrip() + "\n\n" + entry
else:
    updated = "# Changelog\n\n" + entry

changelog_path.write_text(updated, encoding="utf-8")
print(next_ver)
PYEOF
)"

./scripts/sync_version.sh "$NEXT_VERSION"

# Always include version manifests and CHANGELOG.md in the release commit
MANIFEST_FILES=(
  VERSION
  VERSIONS.json
  CHANGELOG.md
  pyproject.toml
  uv.lock
  agents_swarm/__init__.py
  frontend/package.json
  whatsapp_bridge/package.json
  whatsapp_bridge/package-lock.json
)
if [[ -f "$ROOT_DIR/frontend/package-lock.json" ]]; then
  MANIFEST_FILES+=(frontend/package-lock.json)
fi
git add "${MANIFEST_FILES[@]}"

git commit -m "$COMMIT_MSG"
git tag -f -a "v${NEXT_VERSION}" -m "Release v${NEXT_VERSION}"

echo "✅ Commit created and version automatically bumped to v${NEXT_VERSION}!"

if [[ "$(uname -s 2>/dev/null || echo 'Unknown')" == "Darwin" && "$PUSH_FLAG" != "--no-promote" && "$PROMOTE_FLAG" != "--no-promote" && -x "$ROOT_DIR/scripts/promote.sh" && ( -d "$HOME/Apps/agents-swarm-stable" || "${HIVE_FORCE_PROMOTE:-0}" == "1" ) ]]; then
  echo "🔄 Promoting v${NEXT_VERSION} automatically to Stable instance (:8090 / :5173)..."
  "$ROOT_DIR/scripts/promote.sh"
fi

if [[ "$PUSH_FLAG" == "--push" || "$PROMOTE_FLAG" == "--push" ]]; then
  git push origin HEAD --follow-tags
  echo "🚀 Code and tag v${NEXT_VERSION} pushed to GitHub!"
fi
