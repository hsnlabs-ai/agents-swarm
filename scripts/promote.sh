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

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"
NODE_BIN="$(command -v node)"
NPM_BIN="$(command -v npm)"

DEV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VAULT_DIR="$HOME/.agents-swarm"
STABLE_DIR="$HOME/Apps/agents-swarm-stable"
ROLLBACK_DIR="$HOME/Apps/agents-swarm-rollback"
UID_NUM="$(id -u)"
RESTART_BRIDGE="${1:-}"

DEV_PYTHON="$DEV_DIR/.venv/bin/python"
if [[ ! -x "$DEV_PYTHON" && -x "$STABLE_DIR/.venv/bin/python" ]]; then
  DEV_PYTHON="$STABLE_DIR/.venv/bin/python"
elif [[ ! -x "$DEV_PYTHON" ]]; then
  DEV_PYTHON="$(command -v python3)"
fi

CURRENT_BRANCH="$(git -C "$DEV_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || echo 'main')"
if [[ "$DEV_DIR" == "$HOME/Apps/agents-swarm-playground" || "$CURRENT_BRANCH" == "playground" ]]; then
  echo "🚀 [Promote Playground] Validando e atualizando instância Playground ($DEV_DIR -> :8091 / :5174)..."
  if git -C "$DEV_DIR" rev-parse --verify main >/dev/null 2>&1; then
    UI_SYNC_DIFF="$(git -C "$DEV_DIR" diff --name-only main HEAD -- frontend/src/styles/hive.css frontend/src/components/FrameyCursor.tsx DESIGN.md 2>/dev/null || true)"
    if [[ -n "$UI_SYNC_DIFF" ]]; then
      echo "⚠️  [UI Sync Guard] Playground difere da base Paper Wireframe UI em main nos arquivos:"
      echo "$UI_SYNC_DIFF" | sed 's/^/   - /'
    else
      echo "✅ [UI Sync Guard] Paper Wireframe UI alinhado com a branch main."
    fi
  fi
  echo "🧪 [1/3] Executando suíte de testes (pytest)..."
  if ! (cd "$DEV_DIR" && PYTHONPATH="$DEV_DIR" "$DEV_PYTHON" -m pytest -q); then
    echo "❌ [ABORTADO] Testes falharam no Playground!"
    exit 1
  fi
  echo "🔨 [2/3] Compilando Frontend Playground (vite build)..."
  (cd "$DEV_DIR/frontend" && "$NPM_BIN" run build --silent)
  echo "🔄 [3/3] Reiniciando Backend Playground (:8091) e Frontend Playground (:5174)..."
  launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.playground.backend" || true
  launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.playground.frontend" || true
  for _ in {1..20}; do
    if curl -fsS "http://127.0.0.1:8091/api/onboarding/status" >/dev/null 2>&1; then
      echo "✅ [SUCESSO] Playground (:8091 / :5174) online e saudável!"
      exit 0
    fi
    sleep 1
  done
  echo "⚠️  [AVISO] Playground reiniciado (verifique :8091)."
  exit 0
fi

mkdir -p "$VAULT_DIR"

echo "🚀 [Promote] Iniciando promoção segura de Dev ($DEV_DIR) -> Stable ($STABLE_DIR)..."

# 1. Run test suite in Dev
echo "🧪 [1/6] Executando suíte de testes (pytest)..."
if ! (cd "$DEV_DIR" && PYTHONPATH="$DEV_DIR" "$DEV_PYTHON" -m pytest -q); then
  echo "❌ [ABORTADO] Testes falharam no ambiente Dev! A instância Stable (:8090) não foi tocada."
  exit 1
fi

# 2. Snapshot Vault (SQLite + WhatsApp sessions)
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

# 3. Pre-build Frontend in Dev BEFORE touching Stable (P0.1 atomic build gate)
echo "🔨 [3/6] Compilando e validando Frontend em Dev (vite build) antes de atualizar a Stable..."
if ! (cd "$DEV_DIR/frontend" && "$NPM_BIN" run build --silent); then
  echo "❌ [ABORTADO] Falha na compilação do Frontend em Dev! A árvore Stable ($STABLE_DIR) permaneceu intacta."
  exit 1
fi

# 4. Save Rollback copy
echo "🛡️  [4/6] Salvando cópia de rollback em $ROLLBACK_DIR..."
if [[ -d "$STABLE_DIR" ]]; then
  mkdir -p "$ROLLBACK_DIR"
  rsync -a --delete \
    --exclude=".venv" \
    --exclude="01_Ideias_Internas_Hugo" \
    "$STABLE_DIR/" "$ROLLBACK_DIR/"
fi

# 5. Sync Dev (including pre-built frontend/dist) -> Stable
echo "📦 [5/6] Sincronizando código e bundle compilado para $STABLE_DIR..."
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

STABLE_PTH="$(find "$STABLE_DIR/.venv/lib" -name "_agents_swarm.pth" -o -name "agents_swarm.pth" 2>/dev/null | head -n 1 || true)"
if [[ -n "$STABLE_PTH" ]]; then
  echo "$STABLE_DIR" > "$STABLE_PTH"
fi

if [[ "$MAC_APP_CHANGED" -eq 1 && ( -d "/Applications/Agents Swarm Alpha.app" || -d "/Applications/Agents Swarm Playground.app" || -d "/Applications/Agents Swarm.app" ) ]]; then
  echo "🍎 Atualizando binários dos aplicativos nativos (Agents Swarm Alpha.app & Agents Swarm Playground.app)..."
  "$DEV_DIR/scripts/install_mac_app.sh" both || true
fi

# 6. Restart Backend (:8090) and Frontend (:5173) — keep Bridge (:3001) untouched unless needed
if [[ "$BRIDGE_CHANGED" -eq 1 || "$RESTART_BRIDGE" == "--restart-bridge" ]]; then
  echo "ℹ️  whatsapp_bridge/server.mjs foi atualizado; reiniciando Bridge (:3001) com auto-restore de sessões..."
  launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.bridge"
  sleep 2
fi
echo "🔄 [6/6] Reiniciando Backend (:8090) e Frontend (:5173) sem derrubar o WhatsApp Bridge (:3001)..."
launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.backend"
launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.frontend"

# Health check with optional HIVE_API_KEY support and automatic rollback on failure (P0.1)
VAULT_API_KEY=""
if [[ -f "$VAULT_DIR/.env" ]]; then
  VAULT_API_KEY="$(grep -E '^HIVE_API_KEY=' "$VAULT_DIR/.env" | tail -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
fi

HEALTHY=0
for _ in {1..45}; do
  if curl -fsS "http://127.0.0.1:8090/api/hive/health" >/dev/null 2>&1; then
    if [[ -n "$VAULT_API_KEY" ]]; then
      if curl -fsS -H "X-Hive-API-Key: $VAULT_API_KEY" "http://127.0.0.1:8090/api/onboarding/status" >/dev/null 2>&1; then
        HEALTHY=1
        break
      fi
    elif curl -fsS "http://127.0.0.1:8090/api/onboarding/status" >/dev/null 2>&1; then
      HEALTHY=1
      break
    fi
  fi
  sleep 1
done

if [[ "$HEALTHY" -eq 1 ]]; then
  echo "✅ [SUCESSO] Promoção concluída! Stable (:8090 / :5173) online e saudável."
else
  echo "⚠️  [ERRO] Health check falhou em :8090! Acionando Rollback automático..."
  "$DEV_DIR/scripts/rollback.sh"
  exit 1
fi
