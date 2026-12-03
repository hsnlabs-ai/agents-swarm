#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"

if [[ "${1:-}" == "--dev" ]]; then
  exec "$ROOT_DIR/scripts/start_dev.sh"
fi

if [[ "${1:-}" == "--docker" ]]; then
  echo "🐳 Starting Agents Swarm via Docker Compose..."
  exec docker compose up --build
fi

OS_NAME="$(uname -s 2>/dev/null || echo "Unknown")"

if [[ "${1:-}" == "--install-macos-daemons" ]]; then
  if [[ "$OS_NAME" != "Darwin" ]]; then
    echo "❌ --install-macos-daemons is only supported on macOS." >&2
    exit 1
  fi
  echo "============================================================"
  echo "  Agents Swarm — 24/7 macOS Daemon Installer"
  echo "  1. WhatsApp Multi-Device Bridge (:3001) -> ~/.agents-swarm/whatsapp-sessions"
  echo "  2. FastAPI Swarm Orchestrator Stable (:8090) -> ~/.agents-swarm/data/honeycomb.sqlite3"
  echo "  3. React + Vite Workspace Stable (:5173)"
  echo "============================================================"

  "$ROOT_DIR/scripts/setup_mac_architecture.sh"
  echo ""
  "$ROOT_DIR/scripts/hive_ctl.sh" status
else
  echo "============================================================"
  echo "  Agents Swarm — Local Foreground Stack ($OS_NAME)"
  echo "============================================================"
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1 && [[ "${USE_DOCKER:-0}" == "1" ]]; then
    echo "🐳 Starting via Docker Compose..."
    exec docker compose up --build
  fi

  NODE_BIN="$(command -v node || true)"
  NPM_BIN="$(command -v npm || true)"
  PYTHON_BIN="$ROOT_DIR/.venv/bin/python"
  if [[ ! -x "$PYTHON_BIN" ]]; then
    PYTHON_BIN="$(command -v python3 || command -v python)"
  fi
  BIND_HOST="${HIVE_BIND_HOST:-127.0.0.1}"
  mkdir -p "$ROOT_DIR/data"

  cleanup() {
    echo ""
    echo "🛑 Stopping Agents Swarm services..."
    kill $(jobs -p) 2>/dev/null || true
  }
  trap cleanup EXIT INT TERM

  if [[ -n "$NODE_BIN" && -f "$ROOT_DIR/whatsapp_bridge/server.mjs" ]]; then
    echo "📱 Starting WhatsApp Multi-Device Bridge on :3001..."
    (cd "$ROOT_DIR/whatsapp_bridge" && WA_BRIDGE_PORT=3001 "$NODE_BIN" server.mjs) &
  fi

  echo "🐝 Starting FastAPI Swarm Orchestrator on http://${BIND_HOST}:8090..."
  (
    cd "$ROOT_DIR"
    PYTHONPATH="$ROOT_DIR" "$PYTHON_BIN" -m uvicorn agents_swarm.server.app:app --host "$BIND_HOST" --port 8090
  ) &

  if [[ -n "$NPM_BIN" && -d "$ROOT_DIR/frontend" ]]; then
    echo "🎨 Starting Frontend Workspace on http://${BIND_HOST}:5173..."
    (
      cd "$ROOT_DIR/frontend"
      VITE_PORT=5173 VITE_BACKEND_PORT=8090 "$NPM_BIN" run dev -- --host "$BIND_HOST" --port 5173
    ) &
  fi

  wait
fi
