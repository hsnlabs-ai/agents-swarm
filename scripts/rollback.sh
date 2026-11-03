#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Instant Rollback (Restores ~/Apps/agents-swarm-rollback -> Stable)
# ==============================================================================
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"

STABLE_DIR="$HOME/Apps/agents-swarm-stable"
ROLLBACK_DIR="$HOME/Apps/agents-swarm-rollback"
UID_NUM="$(id -u)"

if [[ ! -d "$ROLLBACK_DIR" ]]; then
  echo "❌ Diretório de rollback ($ROLLBACK_DIR) não encontrado."
  exit 1
fi

echo "⏪ [Rollback] Restaurando versão anterior de $ROLLBACK_DIR para $STABLE_DIR..."
rsync -a --delete \
  --exclude=".venv" \
  --exclude="01_Ideias_Internas_Hugo" \
  "$ROLLBACK_DIR/" "$STABLE_DIR/"

STABLE_PTH="$(find "$STABLE_DIR/.venv/lib" -name "_agents_swarm.pth" -o -name "agents_swarm.pth" 2>/dev/null | head -n 1 || true)"
if [[ -n "$STABLE_PTH" ]]; then
  echo "$STABLE_DIR" > "$STABLE_PTH"
fi

launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.backend"
launchctl kickstart -k "gui/$UID_NUM/ai.hsnlabs.agents-swarm.frontend"

echo "✅ [Rollback] Versão estável restaurada e serviços (:8090 / :5173) reiniciados!"
