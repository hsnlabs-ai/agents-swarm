# Agents Swarm — Regras Automáticas do Projeto

## Versionamento SemVer e Commit Automático (Obrigatório)

O usuário **não** deve precisar lembrar de atualizar versões, escrever `CHANGELOG.md` ou formatar mensagens em *Conventional Commits* manualmente.

Sempre que você (Agente) concluir uma alteração de código, correção de bug ou nova funcionalidade neste repositório:

1. **Incremente a versão SemVer automaticamente** antes de finalizar a entrega:
   - Mudança incompatível (`BREAKING CHANGE` / `feat!:`) → aumenta **MAJOR** (`X+1.0.0`)
   - Nova funcionalidade (`feat:`) → aumenta **MINOR** (`X.Y+1.0`)
   - Correção de bug, ajuste de UI, refatoração ou documentação (`fix:`, `perf:`, `refactor:`, `docs:`, `chore:`) → aumenta **PATCH** (`X.Y.Z+1`)
2. **Sincronize todos os arquivos de versão e o Changelog**:
   - Execute `./scripts/sync_version.sh <NOVA_VERSAO>` (que atualiza `VERSION`, `pyproject.toml`, `agents_swarm/__init__.py`, `frontend/package.json` e `whatsapp_bridge/package.json`) e adicione a entrada correspondente no topo do `CHANGELOG.md`.
   - Ou utilize diretamente `./scripts/auto_commit_release.sh "<tipo>(<escopo>): <descrição>"` para realizar o bump de versão, atualizar o `CHANGELOG.md`, fazer o `git commit` e criar a tag `v<NOVA_VERSAO>` de uma só vez.
3. **Faça o commit automaticamente**:
   - Sempre faça o commit das alterações da tarefa junto com os arquivos de versão sincronizados usando mensagem no padrão *Conventional Commits* (`feat:`, `fix:`, `docs:`, etc.) e atualize a tag Git `v<NOVA_VERSAO>`.
4. **Promova automaticamente para a instância Stable (`:5173` / `:8090`)**:
   - Sempre execute `./scripts/promote.sh` após o commit (ou utilize `./scripts/auto_commit_release.sh`, que já executa o `promote.sh` automaticamente) para sincronizar `~/Apps/agents-swarm-stable`, recompilar o frontend de produção e reiniciar os serviços `:8090` e `:5173` usados pelo aplicativo macOS (`Agents Swarm Alpha.app`).
5. **Sincronização Obrigatória com a Branch `playground` (`~/Apps/agents-swarm-playground`, `:5174` / `:8091`)**:
   - A branch `main` (Alpha) contém apenas o núcleo estável enxuto.
   - A branch `playground` (worktree em `~/Apps/agents-swarm-playground`) DEVE conter **tudo o que está mais atualizado e estável na `main`**, somado às funcionalidades exclusivas do Playground (Incubadora, Marketplace, Queen's Room, Inspector Lab, etc.).
   - Sempre que uma funcionalidade ou correção for entregue na `main`, aplique/sincronize também na worktree `~/Apps/agents-swarm-playground` (branch `playground`), faça o commit SemVer (`-playground.N`), recompile o frontend e reinicie os serviços `:8091` e `:5174` (`Agents Swarm Playground.app`).
6. **Portão Determinístico de Qualidade e Paridade com CI (Inviolável)**:
   - O repositório utiliza o hook `.githooks/pre-commit` e travas no `./scripts/auto_commit_release.sh`.
   - Você (Agente) DEVE garantir que o linter e os testes estejam verdes antes de finalizar:
     - `uv run ruff check --fix agents_swarm tests` (para autofixar lint e ordenação de imports).
     - Se tocar no `pyproject.toml`, valide com `uv pip compile pyproject.toml --extra dev -o /tmp/check.txt` para comprovar que nenhuma dependência inexistente no PyPI foi adicionada.
     - `AI_PROVIDER=local_simulation TRANSPORT_MODE=SIMULATED uv run pytest -q` (garante testes offline verdes).
   - NUNCA utilize `--no-verify` no Git para pular os hooks. Se o hook falhar, corrija o erro antes de commitar.
