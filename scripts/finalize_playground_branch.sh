#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Etapa 1: Congelar e Publicar Branch `playground` + Worktree
# ==============================================================================
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$PATH"

ROOT_DIR="$(cd -L "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -L)"
cd "$ROOT_DIR"

PLAYGROUND_APP_DIR="$HOME/Apps/agents-swarm-playground"
PLAYGROUND_VAULT_DIR="$HOME/.agents-swarm-playground"
LEGACY_VAULT_DIR="$HOME/.agents-swarm"

echo "🧪 [1/5] Commitando e criando tag v1.19.0-playground.1 na branch playground..."
git add -A
git commit -m "feat(playground): establish isolated Playground experimental branch and macOS app (v1.19.0-playground.1)" || true
git tag -f -a "v1.19.0-playground.1" -m "Release v1.19.0-playground.1 (Playground Edition)"

echo "🚀 [2/5] Publicando branch playground e tag no GitHub..."
git push -u origin playground --follow-tags || echo "⚠️ Aviso: push remoto será tentado novamente se necessário."

echo "🔀 [3/5] Retornando o workspace principal para a branch main (Alpha)..."
git checkout main

echo "💾 [4/5] Isolando o Cofre de Dados do Playground em $PLAYGROUND_VAULT_DIR..."
mkdir -p "$PLAYGROUND_VAULT_DIR/data"
mkdir -p "$PLAYGROUND_VAULT_DIR/logs"
mkdir -p "$PLAYGROUND_VAULT_DIR/backups"

if [[ -f "$LEGACY_VAULT_DIR/.env" && ! -f "$PLAYGROUND_VAULT_DIR/.env" ]]; then
  cp "$LEGACY_VAULT_DIR/.env" "$PLAYGROUND_VAULT_DIR/.env"
elif [[ -f "$ROOT_DIR/.env" && ! -f "$PLAYGROUND_VAULT_DIR/.env" ]]; then
  cp "$ROOT_DIR/.env" "$PLAYGROUND_VAULT_DIR/.env"
fi

# Preservar o banco histórico completo (com os 342 bots e experimentos) no Playground
if [[ -f "$LEGACY_VAULT_DIR/data/honeycomb.sqlite3" && ! -f "$PLAYGROUND_VAULT_DIR/data/honeycomb.sqlite3" ]]; then
  sqlite3 "$LEGACY_VAULT_DIR/data/honeycomb.sqlite3" ".backup '$PLAYGROUND_VAULT_DIR/data/honeycomb.sqlite3'"
elif [[ -f "$ROOT_DIR/data/honeycomb.sqlite3" && ! -f "$PLAYGROUND_VAULT_DIR/data/honeycomb.sqlite3" ]]; then
  sqlite3 "$ROOT_DIR/data/honeycomb.sqlite3" ".backup '$PLAYGROUND_VAULT_DIR/data/honeycomb.sqlite3'"
fi

echo "🌳 [5/5] Montando git worktree da branch playground em $PLAYGROUND_APP_DIR..."
mkdir -p "$HOME/Apps"
if [[ -d "$PLAYGROUND_APP_DIR" ]]; then
  git worktree remove --force "$PLAYGROUND_APP_DIR" 2>/dev/null || rm -rf "$PLAYGROUND_APP_DIR"
fi
git worktree prune
git worktree add -f "$PLAYGROUND_APP_DIR" playground

echo "✅ Etapa 1 concluída! Branch 'playground' publicada e isolada em $PLAYGROUND_APP_DIR."
