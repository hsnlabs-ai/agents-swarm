---
trigger: always_on
description: Automatiza o incremento de versão SemVer, atualização do CHANGELOG.md e commit no padrão Conventional Commits a cada alteração concluída pelo agente.
---

# Regra Sempre Ativa: SemVer e Commit Automático

O usuário não faz gerenciamento manual de versão nem precisa lembrar de prefixos de commit.

Ao concluir qualquer implementação ou alteração solicitada pelo usuário neste workspace:
1. Calcule e aplique automaticamente o incremento SemVer (`MAJOR.MINOR.PATCH`) executando `./scripts/sync_version.sh <nova_versao>` e registrando a mudança no topo de `CHANGELOG.md` (ou executando `./scripts/auto_commit_release.sh "<tipo>(<escopo>): <resumo>"`).
2. Realize o `git commit` automaticamente no formato *Conventional Commits* (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`) e atualize a tag `v<nova_versao>`.
3. Promova automaticamente a versão recém-comitada do ambiente Dev para a instância Stable (`~/Apps/agents-swarm-stable`, portas `:8090` e `:5173`) executando `./scripts/promote.sh` (já integrado ao `./scripts/auto_commit_release.sh`), garantindo que o aplicativo nativo macOS (`Agents Swarm Alpha.app`) reflita imediatamente as alterações.
4. Sincronize também a alteração com a branch `playground` (worktree em `~/Apps/agents-swarm-playground`, portas `:8091` e `:5174`, aplicativo `Agents Swarm Playground.app`), garantindo que a `playground` tenha sempre tudo o que está mais atualizado na `main` além das funcionalidades exclusivas do Playground.
