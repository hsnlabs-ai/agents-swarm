#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Auto-Versionamento SemVer + Changelog + Commit Automático
#
# Uso:
#   ./scripts/auto_commit_release.sh "descrição da mudança" [--push]
#
# O que este script faz sozinho:
# 1. Detecta o prefixo Conventional Commits (feat:, fix:, docs:, etc.) se omitido
# 2. Calcula a próxima versão SemVer (MAJOR, MINOR ou PATCH) a partir de VERSION
# 3. Sincroniza VERSION, pyproject.toml, package.json e __init__.py
# 4. Atualiza o CHANGELOG.md automaticamente com a data de hoje
# 5. Faz git add + git commit + git tag vX.Y.Z (e git push se --push for passado)
# 6. Promove automaticamente para a instância Stable (~/Apps/agents-swarm-stable -> :8090 / :5173)
# ==============================================================================
set -euo pipefail

ROOT_DIR="$(cd -L "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -L)"
cd "$ROOT_DIR"

RAW_MSG="${1:-}"
PUSH_FLAG="${2:-}"
PROMOTE_FLAG="${3:-}"

if [[ -z "$RAW_MSG" ]]; then
  RAW_MSG="feat: atualiza funcionalidades do Agents Swarm"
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

NEXT_VERSION="$(python3 - "$ROOT_DIR" "$COMMIT_MSG" << 'PYEOF'
import re
import sys
from datetime import datetime
from pathlib import Path

root = Path(sys.argv[1])
msg = sys.argv[2].strip()

cur = (root / "VERSION").read_text(encoding="utf-8").strip().lstrip("v") if (root / "VERSION").is_file() else "1.1.0"
major, minor, patch = [int(x) for x in cur.split(".")[:3]]

if re.match(r"^[a-zA-Z]+(\([^)]+\))?!:", msg) or "BREAKING CHANGE" in msg:
    major += 1
    minor = 0
    patch = 0
    section_title = "### Changed (`BREAKING`)"
elif re.match(r"^feat(\([^)]+\))?:", msg):
    minor += 1
    patch = 0
    section_title = "### Added (`feat`)"
elif re.match(r"^(fix|perf)(\([^)]+\))?:", msg):
    patch += 1
    section_title = "### Fixed (`fix`)"
elif re.match(r"^docs(\([^)]+\))?:", msg):
    patch += 1
    section_title = "### Documentation (`docs`)"
else:
    patch += 1
    section_title = "### Maintenance (`chore` / `refactor`)"

next_ver = f"{major}.{minor}.{patch}"
today = datetime.now().strftime("%Y-%m-%d")

entry = f"## [{next_ver}] - {today}\n\n{section_title}\n- {msg}\n"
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

# Se ainda não houver arquivos em stage, adiciona os arquivos rastreados modificados
if git diff --cached --quiet; then
  git add -u
fi

# Sempre inclui os manifestos de versão e o CHANGELOG.md no commit
git add VERSION CHANGELOG.md pyproject.toml agents_swarm/__init__.py frontend/package.json whatsapp_bridge/package.json whatsapp_bridge/package-lock.json

git commit -m "$COMMIT_MSG"
git tag -f -a "v${NEXT_VERSION}" -m "Release v${NEXT_VERSION}"

echo "✅ Commit realizado e versão atualizada automaticamente para v${NEXT_VERSION}!"

if [[ "$PUSH_FLAG" != "--no-promote" && "$PROMOTE_FLAG" != "--no-promote" && -x "$ROOT_DIR/scripts/promote.sh" ]]; then
  echo "🔄 Promovendo v${NEXT_VERSION} automaticamente para a instância Stable (:8090 / :5173)..."
  "$ROOT_DIR/scripts/promote.sh"
fi

if [[ "$PUSH_FLAG" == "--push" || "$PROMOTE_FLAG" == "--push" ]]; then
  git push origin HEAD --follow-tags
  echo "🚀 Código e tag v${NEXT_VERSION} enviados para o GitHub!"
fi
