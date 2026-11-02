---
trigger: always_on
description: Automatiza o incremento de versão SemVer, atualização do CHANGELOG.md e commit no padrão Conventional Commits a cada alteração concluída pelo agente.
---

# Regra Sempre Ativa: SemVer e Commit Automático

O usuário não faz gerenciamento manual de versão nem precisa lembrar de prefixos de commit.

Ao concluir qualquer implementação ou alteração solicitada pelo usuário neste workspace:
1. Calcule e aplique automaticamente o incremento SemVer (`MAJOR.MINOR.PATCH`) executando `./scripts/sync_version.sh <nova_versao>` e registrando a mudança no topo de `CHANGELOG.md` (ou executando `./scripts/auto_commit_release.sh "<tipo>(<escopo>): <resumo>"`).
2. Realize o `git commit` automaticamente no formato *Conventional Commits* (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`) e atualize a tag `v<nova_versao>`.
