#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [[ "${1:-}" == "--dev" ]]; then
  exec "$ROOT_DIR/scripts/start_dev.sh"
fi

echo "============================================================"
echo "  Agents Swarm — Arquitetura Blindada 24/7 no macOS (Opção A)"
echo "  1. WhatsApp Multi-Device Bridge (:3001) -> ~/.agents-swarm/whatsapp-sessions"
echo "  2. FastAPI Swarm Orchestrator Stable (:8090) -> ~/.agents-swarm/data/honeycomb.sqlite3"
echo "  3. React + Vite Workspace Stable (:5173)"
echo "============================================================"

"$ROOT_DIR/scripts/setup_mac_architecture.sh"
echo ""
"$ROOT_DIR/scripts/hive_ctl.sh" status
