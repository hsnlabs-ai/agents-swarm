#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Antigravity Development Server (:8091 Backend + :5174 Frontend)
#
# Runs entirely on separate ports (:8091 and :5174) and uses an isolated dev SQLite
# database (./data/honeycomb.dev.sqlite3) so code changes and hot-reload inside
# Antigravity NEVER stop or corrupt the 24/7 Stable instance (:8090 / :5173).
# ==============================================================================
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"
NODE_BIN="$(command -v node)"
NPM_BIN="$(command -v npm)"

DEV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VAULT_DIR="$HOME/.agents-swarm"
mkdir -p "$DEV_DIR/data"

DEV_PYTHON="$DEV_DIR/.venv/bin/python"
if [[ ! -x "$DEV_PYTHON" ]]; then
  DEV_PYTHON="$(command -v python3)"
fi

# Ensure local Conventional Commits git hook is active for collaborative SemVer
if [[ -d "$DEV_DIR/.githooks" ]]; then
  git -C "$DEV_DIR" config core.hooksPath .githooks 2>/dev/null || true
fi

# Seed dev SQLite DB from Vault DB if dev DB doesn't exist yet
if [[ ! -f "$DEV_DIR/data/honeycomb.dev.sqlite3" && -f "$VAULT_DIR/data/honeycomb.sqlite3" ]]; then
  sqlite3 "$VAULT_DIR/data/honeycomb.sqlite3" ".backup '$DEV_DIR/data/honeycomb.dev.sqlite3'"
fi

# Run Pre-flight System Verification before launching servers
echo "🔍 [Pre-flight] Executando diagnósticos do sistema antes da inicialização..."
HONEYCOMB_DB_PATH="$DEV_DIR/data/honeycomb.dev.sqlite3" "$DEV_PYTHON" -m agents_swarm.preflight || true

cleanup() {
  echo ""
  echo "🛑 Encerrando ambiente Dev (:8091 / :5174)... (A instância Stable :8090 segue rodando 24/7!)"
  kill $(jobs -p) 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "🧪 [Dev Mode] Iniciando Backend Dev em http://127.0.0.1:8091 (com --reload)..."
(
  cd "$DEV_DIR"
  HIVE_ENV_FILE="$VAULT_DIR/.env" \
  HONEYCOMB_DB_PATH="$DEV_DIR/data/honeycomb.dev.sqlite3" \
  WAHA_BASE_URL="http://127.0.0.1:3001" \
  WHATSAPP_BRIDGE_URL="http://127.0.0.1:3001" \
  "$DEV_PYTHON" -m uvicorn agents_swarm.server.app:app --host 127.0.0.1 --port 8091 --reload
) &

echo "🎨 [Dev Mode] Iniciando Frontend Dev em http://127.0.0.1:5174 (proxy -> :8091)..."
(
  cd "$DEV_DIR/frontend"
  VITE_PORT=5174 VITE_BACKEND_PORT=8091 "$NPM_BIN" run dev -- --host 127.0.0.1 --port 5174
) &

wait
