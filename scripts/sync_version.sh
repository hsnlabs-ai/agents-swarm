#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Sincronizador Universal de Versão (SemVer)
#
# Propaga a versão definida no arquivo raiz VERSION (ou passada por argumento)
# para todos os manifestos do projeto:
#   - VERSION
#   - pyproject.toml
#   - agents_swarm/__init__.py (fallback)
#   - frontend/package.json
#   - whatsapp_bridge/package.json
#   - whatsapp_bridge/package-lock.json
# ==============================================================================
set -euo pipefail

ROOT_DIR="$(cd -L "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -L)"
VERSION_FILE="$ROOT_DIR/VERSION"

if [[ $# -ge 1 && -n "${1:-}" ]]; then
  NEW_VERSION="${1#v}"
  echo "$NEW_VERSION" > "$VERSION_FILE"
elif [[ -f "$VERSION_FILE" ]]; then
  NEW_VERSION="$(tr -d '[:space:]' < "$VERSION_FILE")"
  NEW_VERSION="${NEW_VERSION#v}"
else
  echo "❌ Arquivo VERSION não encontrado em $ROOT_DIR" >&2
  exit 1
fi

if ! [[ "$NEW_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$ ]]; then
  echo "❌ Versão inválida para SemVer: '$NEW_VERSION' (esperado: MAJOR.MINOR.PATCH)" >&2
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

# 2. pyproject.toml
pyproject_path = root / "pyproject.toml"
if pyproject_path.is_file():
    content = pyproject_path.read_text(encoding="utf-8")
    content = re.sub(
        r'(^version\s*=\s*)"[^"]+"',
        f'\\1"{version}"',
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

# 4. JSON manifests (frontend/package.json, whatsapp_bridge/package.json, whatsapp_bridge/package-lock.json)
for rel in ("frontend/package.json", "whatsapp_bridge/package.json"):
    pkg_path = root / rel
    if pkg_path.is_file():
        data = json.loads(pkg_path.read_text(encoding="utf-8"))
        data["version"] = version
        pkg_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

lock_path = root / "whatsapp_bridge" / "package-lock.json"
if lock_path.is_file():
    lock_data = json.loads(lock_path.read_text(encoding="utf-8"))
    lock_data["version"] = version
    if isinstance(lock_data.get("packages"), dict) and "" in lock_data["packages"]:
        lock_data["packages"][""]["version"] = version
    lock_path.write_text(json.dumps(lock_data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

print(f"✅ Versão SemVer sincronizada para v{version} em todos os manifestos.")
PYEOF
