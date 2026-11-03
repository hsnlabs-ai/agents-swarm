#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Native macOS 24/7 Architecture Setup (Opção A)
#
# Sets up:
# 1. External Vault (~/.agents-swarm/) for WhatsApp sessions, SQLite WAL DB, .env & backups
# 2. Stable Production Directory (~/Apps/agents-swarm-stable) isolated from Antigravity Dev
# 3. Three macOS launchd Daemons (KeepAlive + RunAtLoad + caffeinate -di):
#    - ai.hsnlabs.agents-swarm.bridge   (:3001 WhatsApp Multi-Device Bridge)
#    - ai.hsnlabs.agents-swarm.backend  (:8090 Stable FastAPI Backend, NO --reload)
#    - ai.hsnlabs.agents-swarm.frontend (:5173 Stable Frontend UI)
# ==============================================================================
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"
NODE_BIN="$(command -v node)"
NPM_BIN="$(command -v npm)"

DEV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VAULT_DIR="$HOME/.agents-swarm"
STABLE_DIR="$HOME/Apps/agents-swarm-stable"
LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
UID_NUM="$(id -u)"
BIND_HOST="${HIVE_BIND_HOST:-127.0.0.1}"

DEV_PYTHON="$DEV_DIR/.venv/bin/python"
if [[ ! -x "$DEV_PYTHON" ]]; then
  DEV_PYTHON="$(command -v python3)"
fi

echo "🐝 [Agents Swarm] Iniciando configuração da Arquitetura Blindada (Opção A)..."
echo "   • Workspace Dev (Antigravity) : $DEV_DIR"
echo "   • Cofre de Estado (Vault)     : $VAULT_DIR"
echo "   • Diretório Stable (Produção) : $STABLE_DIR"
echo "   • Bind Host                   : $BIND_HOST"

# 1. Create Vault directories
mkdir -p "$VAULT_DIR/whatsapp-sessions"
mkdir -p "$VAULT_DIR/data"
mkdir -p "$VAULT_DIR/backups"
mkdir -p "$VAULT_DIR/logs"
mkdir -p "$HOME/Apps"
mkdir -p "$LAUNCH_AGENTS_DIR"

# 2. Migrate / Initialize .env in Vault without losing existing user keys
if [[ ! -f "$VAULT_DIR/.env" ]]; then
  if [[ -f "$DEV_DIR/.env" ]]; then
    cp "$DEV_DIR/.env" "$VAULT_DIR/.env"
    echo "✅ .env copiado para o Cofre ($VAULT_DIR/.env)."
  elif [[ -f "$DEV_DIR/.env.example" ]]; then
    cp "$DEV_DIR/.env.example" "$VAULT_DIR/.env"
    echo "✅ .env inicializado a partir de .env.example em $VAULT_DIR/.env."
  else
    touch "$VAULT_DIR/.env"
  fi
fi

# Update paths in Vault .env and Dev .env using Python for clean key-value updates
"$DEV_PYTHON" - "$VAULT_DIR/.env" "$DEV_DIR/.env" "$VAULT_DIR" <<'PY'
import sys
from pathlib import Path

vault_env_path = Path(sys.argv[1])
dev_env_path = Path(sys.argv[2])
vault_dir = Path(sys.argv[3])

def upsert_env(path: Path, overrides: dict[str, str], only_if_default: dict[str, tuple[str, str]] | None = None) -> None:
    lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    seen = set()
    out = []
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            out.append(line)
            continue
        k, v = stripped.split("=", 1)
        key = k.strip()
        val = v.strip().strip('"').strip("'")
        if key in overrides:
            out.append(f'{key}="{overrides[key]}"')
            seen.add(key)
        elif only_if_default and key in only_if_default:
            old_default, new_val = only_if_default[key]
            if val in ("", old_default):
                out.append(f'{key}="{new_val}"')
            else:
                out.append(line)
            seen.add(key)
        else:
            out.append(line)
    for k, v in overrides.items():
        if k not in seen:
            out.append(f'{k}="{v}"')
    if only_if_default:
        for k, (_, new_val) in only_if_default.items():
            if k not in seen:
                out.append(f'{k}="{new_val}"')
    path.write_text("\n".join(out) + "\n", encoding="utf-8")

upsert_env(
    vault_env_path,
    overrides={
        "HIVE_ENV_FILE": str(vault_env_path),
        "HONEYCOMB_DB_PATH": str(vault_dir / "data" / "honeycomb.sqlite3"),
        "WAHA_BASE_URL": "http://127.0.0.1:3001",
        "WHATSAPP_BRIDGE_URL": "http://127.0.0.1:3001",
        "BAILEYS_SESSIONS_DIR": str(vault_dir / "whatsapp-sessions"),
    },
)

if dev_env_path.exists():
    upsert_env(
        dev_env_path,
        overrides={},
        only_if_default={
            "WAHA_BASE_URL": ("http://localhost:3000", "http://127.0.0.1:3001"),
            "WHATSAPP_BRIDGE_URL": ("http://localhost:3000", "http://127.0.0.1:3001"),
        },
    )
PY

# 3. Copy initial SQLite DB and any existing Baileys sessions to Vault if not present
if [[ ! -f "$VAULT_DIR/data/honeycomb.sqlite3" && -f "$DEV_DIR/data/honeycomb.sqlite3" ]]; then
  sqlite3 "$DEV_DIR/data/honeycomb.sqlite3" ".backup '$VAULT_DIR/data/honeycomb.sqlite3'"
  echo "✅ Banco SQLite copiado com segurança para $VAULT_DIR/data/honeycomb.sqlite3."
fi

if [[ -d "$DEV_DIR/data/baileys_sessions" ]]; then
  cp -Rn "$DEV_DIR/data/baileys_sessions/"* "$VAULT_DIR/whatsapp-sessions/" 2>/dev/null || true
fi

# 4. Sync workspace code to ~/Apps/agents-swarm-stable
echo "📦 Sincronizando código para $STABLE_DIR..."
mkdir -p "$STABLE_DIR"
rsync -a --delete \
  --exclude=".git" \
  --exclude=".venv" \
  --exclude=".env" \
  --exclude="01_Ideias_Internas_Hugo" \
  --exclude="data/*.sqlite3*" \
  --exclude="data/baileys_sessions" \
  --exclude=".waha_sessions" \
  --exclude="logs" \
  --exclude="artifacts" \
  --exclude="reports" \
  --exclude="traces" \
  "$DEV_DIR/" "$STABLE_DIR/"

# Fix editable install path inside Stable .venv if present, or fall back to Dev .venv
STABLE_PTH="$(find "$STABLE_DIR/.venv/lib" -name "_agents_swarm.pth" -o -name "agents_swarm.pth" 2>/dev/null | head -n 1 || true)"
if [[ -n "$STABLE_PTH" ]]; then
  echo "$STABLE_DIR" > "$STABLE_PTH"
fi

STABLE_PYTHON="$STABLE_DIR/.venv/bin/python"
if [[ ! -x "$STABLE_PYTHON" ]]; then
  STABLE_PYTHON="$DEV_PYTHON"
fi

# 5. Ensure npm dependencies & production build in Stable
echo "🔧 Verificando dependências do WhatsApp Bridge e Frontend Stable..."
if [[ ! -d "$STABLE_DIR/whatsapp_bridge/node_modules" ]]; then
  (cd "$STABLE_DIR/whatsapp_bridge" && "$NPM_BIN" install --silent)
fi
if [[ ! -d "$STABLE_DIR/frontend/node_modules" ]]; then
  (cd "$STABLE_DIR/frontend" && "$NPM_BIN" install --silent)
fi
(cd "$STABLE_DIR/frontend" && "$NPM_BIN" run build --silent)

# 6. Create LaunchAgent plists (Bridge :3001, Backend :8090, Frontend :5173)
BRIDGE_PLIST="$LAUNCH_AGENTS_DIR/ai.hsnlabs.agents-swarm.bridge.plist"
BACKEND_PLIST="$LAUNCH_AGENTS_DIR/ai.hsnlabs.agents-swarm.backend.plist"
FRONTEND_PLIST="$LAUNCH_AGENTS_DIR/ai.hsnlabs.agents-swarm.frontend.plist"

cat > "$BRIDGE_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>ai.hsnlabs.agents-swarm.bridge</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string>
    <string>-di</string>
    <string>$NODE_BIN</string>
    <string>$STABLE_DIR/whatsapp_bridge/server.mjs</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$STABLE_DIR/whatsapp_bridge</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>WA_BRIDGE_PORT</key>
    <string>3001</string>
    <key>BAILEYS_SESSIONS_DIR</key>
    <string>$VAULT_DIR/whatsapp-sessions</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>5</integer>
  <key>StandardOutPath</key>
  <string>$VAULT_DIR/logs/bridge.out.log</string>
  <key>StandardErrorPath</key>
  <string>$VAULT_DIR/logs/bridge.err.log</string>
</dict>
</plist>
EOF

cat > "$BACKEND_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>ai.hsnlabs.agents-swarm.backend</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string>
    <string>-di</string>
    <string>$STABLE_PYTHON</string>
    <string>-m</string>
    <string>uvicorn</string>
    <string>agents_swarm.server.app:app</string>
    <string>--host</string>
    <string>${HIVE_BIND_HOST:-127.0.0.1}</string>
    <string>--port</string>
    <string>8090</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$STABLE_DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>PYTHONPATH</key>
    <string>$STABLE_DIR</string>
    <key>HIVE_ENV_FILE</key>
    <string>$VAULT_DIR/.env</string>
    <key>HONEYCOMB_DB_PATH</key>
    <string>$VAULT_DIR/data/honeycomb.sqlite3</string>
    <key>WAHA_BASE_URL</key>
    <string>http://127.0.0.1:3001</string>
    <key>WHATSAPP_BRIDGE_URL</key>
    <string>http://127.0.0.1:3001</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>5</integer>
  <key>StandardOutPath</key>
  <string>$VAULT_DIR/logs/backend.out.log</string>
  <key>StandardErrorPath</key>
  <string>$VAULT_DIR/logs/backend.err.log</string>
</dict>
</plist>
EOF

cat > "$FRONTEND_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>ai.hsnlabs.agents-swarm.frontend</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string>
    <string>-di</string>
    <string>$NPM_BIN</string>
    <string>run</string>
    <string>preview</string>
    <string>--</string>
    <string>--host</string>
    <string>${HIVE_BIND_HOST:-127.0.0.1}</string>
    <string>--port</string>
    <string>5173</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$STABLE_DIR/frontend</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>VITE_PORT</key>
    <string>5173</string>
    <key>VITE_BACKEND_PORT</key>
    <string>8090</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>5</integer>
  <key>StandardOutPath</key>
  <string>$VAULT_DIR/logs/frontend.out.log</string>
  <key>StandardErrorPath</key>
  <string>$VAULT_DIR/logs/frontend.err.log</string>
</dict>
</plist>
EOF

# 7. Free ports 3001, 8090, 5173 if any ad-hoc process was holding them, then load LaunchAgents
for port in 3001 8090 5173; do
  pids="$(lsof -ti tcp:$port 2>/dev/null || true)"
  if [[ -n "$pids" ]]; then
    kill -9 $pids 2>/dev/null || true
  fi
done

for label in ai.hsnlabs.agents-swarm.bridge ai.hsnlabs.agents-swarm.backend ai.hsnlabs.agents-swarm.frontend; do
  plist="$LAUNCH_AGENTS_DIR/$label.plist"
  launchctl bootout "gui/$UID_NUM/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$UID_NUM" "$plist" 2>/dev/null || launchctl load -w "$plist"
  launchctl kickstart -k "gui/$UID_NUM/$label" 2>/dev/null || true
done

echo "✅ Serviços launchd carregados e iniciados!"
echo "   • WhatsApp Bridge (Cofre) : http://127.0.0.1:3001/health"
echo "   • Backend Stable (24/7)   : http://127.0.0.1:8090/api/onboarding/status"
echo "   • Frontend Stable (UI)    : http://127.0.0.1:5173"

if [[ -x "$DEV_DIR/scripts/install_mac_app.sh" ]]; then
  "$DEV_DIR/scripts/install_mac_app.sh" || true
fi
