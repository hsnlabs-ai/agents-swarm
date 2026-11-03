#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Unified Control CLI (`hive_ctl.sh`) for User & Hermes Agent
#
# Commands:
#   ./scripts/hive_ctl.sh status           - Full health & WhatsApp session report
#   ./scripts/hive_ctl.sh promote          - Test, backup & promote Dev -> Stable
#   ./scripts/hive_ctl.sh rollback         - Instant rollback Stable to previous build
#   ./scripts/hive_ctl.sh backup           - Immediate backup of SQLite + WA sessions
#   ./scripts/hive_ctl.sh restart-backend  - Restart Stable backend (:8090) only
#   ./scripts/hive_ctl.sh restart-bridge   - Restart WhatsApp bridge (:3001)
#   ./scripts/hive_ctl.sh panic            - Trigger emergency Hive Panic (stop external dispatch)
#   ./scripts/hive_ctl.sh logs [service]   - Tail logs (bridge | backend | frontend)
# ==============================================================================
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"

DEV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VAULT_DIR="$HOME/.agents-swarm"
STABLE_DIR="$HOME/Apps/agents-swarm-stable"
UID_NUM="$(id -u)"

DEV_PYTHON="$DEV_DIR/.venv/bin/python"
if [[ ! -x "$DEV_PYTHON" ]]; then
  DEV_PYTHON="$(command -v python3)"
fi

CMD="${1:-status}"

case "$CMD" in
  status)
    echo "=================================================================="
    echo "🐝 AGENTS SWARM — STATUS DO SISTEMA (24/7 STABLE + COFRE)"
    echo "=================================================================="
    BRIDGE_TMP="$(mktemp /tmp/hive_bridge_health.XXXXXX.json)"
    BACKEND_TMP="$(mktemp /tmp/hive_backend_status.XXXXXX.json)"
    trap 'rm -f "$BRIDGE_TMP" "$BACKEND_TMP"' EXIT

    if curl -fsS "http://127.0.0.1:3001/health" >"$BRIDGE_TMP" 2>/dev/null; then
      echo "🟢 WhatsApp Bridge (:3001) : ONLINE"
      "$DEV_PYTHON" - "$BRIDGE_TMP" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
print(f"   • Sessões salvas/ativas : {data.get('sessions_count', 0)} (Conectadas: {data.get('connected_count', 0)})")
for s in data.get("sessions", []):
    print(f"     - {s.get('scout_id')}: state={s.get('state')} | número={s.get('wa_number') or 'N/A'} | nome={s.get('push_name') or 'N/A'}")
PY
    else
      echo "🔴 WhatsApp Bridge (:3001) : OFFLINE"
    fi

    if curl -fsS "http://127.0.0.1:8090/api/onboarding/status" >"$BACKEND_TMP" 2>/dev/null; then
      echo "🟢 Backend Stable  (:8090) : ONLINE"
      "$DEV_PYTHON" - "$BACKEND_TMP" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
scouts = data.get("scouts", [])
print(f"   • Modo de Transporte    : {data.get('transport_mode')}")
print(f"   • Gemini Configurado    : {data.get('gemini_configured')} ({data.get('ai_provider')})")
print(f"   • Scouts na Colmeia     : {len(scouts)} (Prontos/Ativos: {data.get('standby_or_active_count', 0)} | WA Conectados: {data.get('connected_scouts_count', 0)})")
PY
    else
      echo "🔴 Backend Stable  (:8090) : OFFLINE"
    fi

    if curl -fsS "http://127.0.0.1:5173" >/dev/null 2>&1; then
      echo "🟢 Frontend Stable (:5173) : ONLINE (http://127.0.0.1:5173)"
    else
      echo "🔴 Frontend Stable (:5173) : OFFLINE"
    fi

    if curl -fsS "http://127.0.0.1:8091/api/onboarding/status" >/dev/null 2>&1; then
      echo "🧪 Ambiente Dev    (:8091) : RODANDO (UI em http://127.0.0.1:5174)"
    else
      echo "⚪ Ambiente Dev    (:8091) : PARADO (Inicie com ./scripts/start_dev.sh quando quiser testar)"
    fi

    echo "------------------------------------------------------------------"
    echo "📂 Cofre de Estado : $VAULT_DIR"
    echo "   • Sessões WA    : $(find "$VAULT_DIR/whatsapp-sessions" -maxdepth 2 -name "creds.json" 2>/dev/null | wc -l | tr -d ' ') sessão(ões) autenticada(s) em disco"
    echo "   • Último Backup : $(ls -1t "$VAULT_DIR/backups" 2>/dev/null | head -n 1 || echo 'Nenhum')"
    echo "=================================================================="
    ;;

  promote)
    "$DEV_DIR/scripts/promote.sh" "${2:-}"
    ;;

  rollback)
    "$DEV_DIR/scripts/rollback.sh"
    ;;

  backup)
    TS="$(date +%Y%m%d_%H%M%S)"
    BACKUP_PATH="$VAULT_DIR/backups/$TS"
    mkdir -p "$BACKUP_PATH"
    if [[ -f "$VAULT_DIR/data/honeycomb.sqlite3" ]]; then
      sqlite3 "$VAULT_DIR/data/honeycomb.sqlite3" ".backup '$BACKUP_PATH/honeycomb.sqlite3'"
    fi
    if [[ -d "$VAULT_DIR/whatsapp-sessions" ]]; then
      cp -R "$VAULT_DIR/whatsapp-sessions" "$BACKUP_PATH/whatsapp-sessions"
    fi
    echo "✅ Backup completo salvo em: $BACKUP_PATH"
    ;;

  restart-backend)
    launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.backend"
    echo "✅ Backend Stable (:8090) reiniciado (WhatsApp Bridge :3001 permaneceu intacto)."
    ;;

  restart-bridge)
    launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.bridge"
    echo "✅ WhatsApp Bridge (:3001) reiniciado com auto-restore das sessões do Cofre."
    ;;

  panic)
    curl -fsS -X POST "http://127.0.0.1:8090/api/queen/panic"
    echo ""
    echo "🚨 PANIC ACIONADO na instância Stable (:8090)!"
    ;;

  logs)
    SVC="${2:-backend}"
    tail -n 60 "$VAULT_DIR/logs/${SVC}.out.log" "$VAULT_DIR/logs/${SVC}.err.log" 2>/dev/null || true
    ;;

  install-app)
    "$DEV_DIR/scripts/install_mac_app.sh"
    ;;

  *)
    echo "Uso: $0 {status|promote|rollback|backup|restart-backend|restart-bridge|panic|logs [bridge|backend|frontend]|install-app}"
    exit 1
    ;;
esac
