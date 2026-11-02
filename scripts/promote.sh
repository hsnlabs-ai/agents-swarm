#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Safe Promotion Pipeline (Dev -> Stable)
#
# 1. Runs pytest in Dev workspace (aborts if any test fails)
# 2. Creates atomic SQLite backup + WhatsApp session snapshot in ~/.agents-swarm/backups/
# 3. Saves current ~/Apps/agents-swarm-stable -> ~/Apps/agents-swarm-rollback
# 4. Syncs Dev code to ~/Apps/agents-swarm-stable and builds frontend/dist
# 5. Restarts ONLY Backend (:8090) and Frontend (:5173) — leaves WhatsApp Bridge (:3001)
#    connected unless --restart-bridge is passed or whatsapp_bridge/server.mjs changed!
# 6. Verifies health at http://127.0.0.1:8090/api/onboarding/status (auto-rollbacks on fail)
# ==============================================================================
set -euo pipefail

DEV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VAULT_DIR="$HOME/.agents-swarm"
STABLE_DIR="$HOME/Apps/agents-swarm-stable"
ROLLBACK_DIR="$HOME/Apps/agents-swarm-rollback"
PROGRESS_FILE="$VAULT_DIR/update_progress.json"
UID_NUM="$(id -u)"
RESTART_BRIDGE="${1:-}"

mkdir -p "$VAULT_DIR"

write_progress() {
  local state="$1"
  local pct="$2"
  local msg="$3"
  cat > "$PROGRESS_FILE" <<EOF
{"state":"$state","progress":$pct,"message":"$msg","updated_at":$(date +%s)}
EOF
}

write_progress "updating" 8 "Downloading the update. Agents Swarm restarts by itself, and you won't lose anything."
echo "🚀 [Promote] Iniciando promoção segura de Dev ($DEV_DIR) -> Stable ($STABLE_DIR)..."

# 1. Run test suite in Dev
write_progress "updating" 18 "Validando testes automatizados antes de atualizar..."
echo "🧪 [1/6] Executando suíte de testes (pytest)..."
if ! (cd "$DEV_DIR" && PYTHONPATH="$DEV_DIR" "$DEV_DIR/.venv/bin/python" -m pytest -q); then
  write_progress "error" 0 "Falha nos testes automatizados. A versão atual foi mantida intacta."
  echo "❌ [ABORTADO] Testes falharam no ambiente Dev! A instância Stable (:8090) não foi tocada."
  exit 1
fi

# 2. Snapshot Vault (SQLite + WhatsApp sessions)
write_progress "updating" 38 "Salvando backup do banco e sessões do WhatsApp..."
TS="$(date +%Y%m%d_%H%M%S)"
BACKUP_PATH="$VAULT_DIR/backups/$TS"
mkdir -p "$BACKUP_PATH"
echo "💾 [2/6] Criando snapshot do Cofre em $BACKUP_PATH..."
if [[ -f "$VAULT_DIR/data/honeycomb.sqlite3" ]]; then
  sqlite3 "$VAULT_DIR/data/honeycomb.sqlite3" ".backup '$BACKUP_PATH/honeycomb.sqlite3'"
fi
if [[ -d "$VAULT_DIR/whatsapp-sessions" ]]; then
  cp -R "$VAULT_DIR/whatsapp-sessions" "$BACKUP_PATH/whatsapp-sessions"
fi

if [[ -f "$DEV_DIR/.env" && -f "$VAULT_DIR/.env" ]]; then
  for env_key in SCOUT_WA_NUMBERS_JSON PERSONAL_PROTECTED_WA_SUFFIXES BYOC_ACCOUNT_HOLDER_NAME; do
    if grep -q "^${env_key}=" "$DEV_DIR/.env" && ! grep -q "^${env_key}=" "$VAULT_DIR/.env"; then
      grep "^${env_key}=" "$DEV_DIR/.env" | tail -n 1 >> "$VAULT_DIR/.env"
    fi
  done
fi

# Check if whatsapp_bridge/server.mjs or install_mac_app.sh changed compared to Stable
BRIDGE_CHANGED=0
if [[ -f "$STABLE_DIR/whatsapp_bridge/server.mjs" ]]; then
  if ! cmp -s "$DEV_DIR/whatsapp_bridge/server.mjs" "$STABLE_DIR/whatsapp_bridge/server.mjs"; then
    BRIDGE_CHANGED=1
  fi
fi

MAC_APP_CHANGED=0
if [[ -f "$STABLE_DIR/scripts/install_mac_app.sh" ]]; then
  if ! cmp -s "$DEV_DIR/scripts/install_mac_app.sh" "$STABLE_DIR/scripts/install_mac_app.sh"; then
    MAC_APP_CHANGED=1
  fi
fi

# 3. Save Rollback copy
write_progress "updating" 52 "Preparando ponto de restauração..."
echo "🛡️  [3/6] Salvando cópia de rollback em $ROLLBACK_DIR..."
if [[ -d "$STABLE_DIR" ]]; then
  mkdir -p "$ROLLBACK_DIR"
  rsync -a --delete "$STABLE_DIR/" "$ROLLBACK_DIR/"
fi

# 4. Sync Dev -> Stable
write_progress "updating" 68 "Sincronizando arquivos da nova versão..."
echo "📦 [4/6] Sincronizando código validado para $STABLE_DIR..."
rsync -a --delete \
  --exclude=".git" \
  --exclude=".env" \
  --exclude="data/*.sqlite3*" \
  --exclude="data/baileys_sessions" \
  --exclude=".waha_sessions" \
  --exclude="logs" \
  --exclude="artifacts" \
  --exclude="reports" \
  --exclude="traces" \
  "$DEV_DIR/" "$STABLE_DIR/"

STABLE_PTH="$(find "$STABLE_DIR/.venv/lib" -name "_agents_swarm.pth" -o -name "agents_swarm.pth" 2>/dev/null | head -n 1 || true)"
if [[ -n "$STABLE_PTH" ]]; then
  echo "$STABLE_DIR" > "$STABLE_PTH"
fi

write_progress "updating" 82 "Compilando interface (vite build)..."
echo "🔨 [5/6] Compilando Frontend Stable (vite build)..."
(cd "$STABLE_DIR/frontend" && /usr/local/bin/npm run build --silent)

if [[ "$MAC_APP_CHANGED" -eq 1 && -d "/Applications/Agents Swarm.app" ]]; then
  echo "🍎 Atualizando binário do aplicativo nativo (/Applications/Agents Swarm.app)..."
  "$DEV_DIR/scripts/install_mac_app.sh" || true
fi

# 5. Restart Backend (:8090) and Frontend (:5173) — keep Bridge (:3001) untouched unless needed
write_progress "restarting" 94 "Reiniciando Agents Swarm (sem desconectar o WhatsApp)..."
if [[ "$BRIDGE_CHANGED" -eq 1 || "$RESTART_BRIDGE" == "--restart-bridge" ]]; then
  echo "ℹ️  whatsapp_bridge/server.mjs foi atualizado; reiniciando Bridge (:3001) com auto-restore de sessões..."
  launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.bridge"
  sleep 2
fi
echo "🔄 [6/6] Reiniciando Backend (:8090) e Frontend (:5173) sem derrubar o WhatsApp Bridge (:3001)..."
launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.backend"
launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.frontend"

# 6. Health check with automatic rollback on failure
HEALTHY=0
for _ in {1..25}; do
  if curl -fsS "http://127.0.0.1:8090/api/onboarding/status" >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 1
done

if [[ "$HEALTHY" -eq 1 ]]; then
  write_progress "done" 100 "Atualização concluída com sucesso!"
  echo "✅ [SUCESSO] Promoção concluída! Stable (:8090 / :5173) online e saudável."
else
  write_progress "error" 0 "Health check falhou; rollback automático aplicado."
  echo "⚠️  [ERRO] Health check falhou em :8090! Acionando Rollback automático..."
  "$DEV_DIR/scripts/rollback.sh"
  exit 1
fi
