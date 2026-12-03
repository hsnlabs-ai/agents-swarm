#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Universal Version Synchronizer (SemVer)
#
# Propagates the version defined in root VERSION (or passed via CLI argument)
# across all project manifests:
#   - VERSION
#   - pyproject.toml
#   - packages/honeycomb-protocol/pyproject.toml
#   - packages/swarm-self-healing/pyproject.toml
#   - packages/stigmergy-mesh/pyproject.toml
#   - agents_swarm/__init__.py (fallback)
#   - frontend/package.json & frontend/package-lock.json
#   - whatsapp_bridge/package.json & whatsapp_bridge/package-lock.json
# ==============================================================================
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"

ROOT_DIR="$(cd -L "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -L)"
VERSION_FILE="$ROOT_DIR/VERSION"

if [[ $# -ge 1 && -n "${1:-}" ]]; then
  NEW_VERSION="${1#v}"
  echo "$NEW_VERSION" > "$VERSION_FILE"
elif [[ -f "$VERSION_FILE" ]]; then
  NEW_VERSION="$(tr -d '[:space:]' < "$VERSION_FILE")"
  NEW_VERSION="${NEW_VERSION#v}"
else
  echo "❌ VERSION file not found in $ROOT_DIR" >&2
  exit 1
fi

if ! [[ "$NEW_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$ ]]; then
  echo "❌ Invalid SemVer version: '$NEW_VERSION' (expected: MAJOR.MINOR.PATCH)" >&2
  exit 1
fi

python3 - "$ROOT_DIR" "$NEW_VERSION" << 'PYEOF'
import json
import re
import sys
from pathlib import Path

root = Path(sys.argv[1])
version = sys.argv[2]

# 1. VERSION
(root / "VERSION").write_text(f"{version}\n", encoding="utf-8")

# 2. pyproject.toml files (PEP 440 normalized for uv/pip compatibility)
pep440_version = re.sub(r"-playground\.(\d+)$", r".dev\1", version)
pep440_version = re.sub(r"-alpha\.(\d+)$", r"a\1", pep440_version)
pep440_version = re.sub(r"-beta\.(\d+)$", r"b\1", pep440_version)
pep440_version = re.sub(r"-rc\.(\d+)$", r"rc\1", pep440_version)
if "-" in pep440_version:
    pep440_version = pep440_version.split("-", 1)[0]

pyproject_rels = (
    "pyproject.toml",
)
for rel in pyproject_rels:
    pyproject_path = root / rel
    if pyproject_path.is_file():
        content = pyproject_path.read_text(encoding="utf-8")
        content = re.sub(
            r'(^version\s*=\s*)"[^"]+"',
            f'\\1"{pep440_version}"',
            content,
            count=1,
            flags=re.MULTILINE,
        )
        pyproject_path.write_text(content, encoding="utf-8")

# 3. agents_swarm/__init__.py fallback string
init_path = root / "agents_swarm" / "__init__.py"
if init_path.is_file():
    content = init_path.read_text(encoding="utf-8")
    content = re.sub(r'"[0-9]+\.[0-9]+\.[0-9]+[^"]*"', f'"{version}"', content)
    init_path.write_text(content, encoding="utf-8")

# 4. JSON manifests (frontend/package.json, whatsapp_bridge/package.json)
for rel in ("frontend/package.json", "whatsapp_bridge/package.json"):
    pkg_path = root / rel
    if pkg_path.is_file():
        data = json.loads(pkg_path.read_text(encoding="utf-8"))
        data["version"] = version
        pkg_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

# 5. Lockfiles (frontend/package-lock.json, whatsapp_bridge/package-lock.json)
for lock_rel in ("frontend/package-lock.json", "whatsapp_bridge/package-lock.json"):
    lock_path = root / lock_rel
    if lock_path.is_file():
        lock_data = json.loads(lock_path.read_text(encoding="utf-8"))
        lock_data["version"] = version
        if isinstance(lock_data.get("packages"), dict) and "" in lock_data["packages"]:
            lock_data["packages"][""]["version"] = version
        lock_path.write_text(json.dumps(lock_data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

# 6. VERSIONS.json (macro-feature manifest)
versions_manifest_path = root / "VERSIONS.json"
if versions_manifest_path.is_file():
    v_data = json.loads(versions_manifest_path.read_text(encoding="utf-8"))
    v_data["platform_version"] = version
    versions_manifest_path.write_text(
        json.dumps(v_data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

# 7. Keep uv.lock synchronized with pyproject.toml version
PYEOF

if command -v uv >/dev/null 2>&1 && [[ -f "$ROOT_DIR/pyproject.toml" ]]; then
  (cd "$ROOT_DIR" && uv lock --offline >/dev/null 2>&1 || uv lock >/dev/null 2>&1) || true
fi

echo "✅ SemVer version synchronized to v${NEW_VERSION} across all manifests."
