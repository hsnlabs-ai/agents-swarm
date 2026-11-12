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
6. **Portão Determinístico de Qualidade, Anti-Sabotagem e Supply-Chain (Inviolável)**:
   - O repositório utiliza `.githooks/pre-commit`, `scripts/check_quality_gate_integrity.py` e travas no `./scripts/auto_commit_release.sh`.
   - Você (Agente) está **PROIBIDO** de:
     - Apagar arquivos/funções de teste (`test_*`) ou criar testes vazios sem `assert`/`pytest.raises`.
     - Injetar supressões `# noqa`, `# ruff: noqa` ou `# type: ignore` sem código específico, ou enfraquecer `ignore = [...]` no `pyproject.toml`.
     - Editar `.github/workflows/*`, `.githooks/*` ou `scripts/check_quality_gate_integrity.py` sem autorização explícita do proprietário (`HIVE_ALLOW_GATE_EDIT=1`).
     - Adicionar novos pacotes em `pyproject.toml` ou `package.json` sem revisão humana contra supply-chain/slopsquatting (`HIVE_ALLOW_DEP_ADD=1`).
   - Antes de finalizar qualquer entrega, garanta que todas as 6 camadas estejam verdes:
     - `python3 scripts/check_quality_gate_integrity.py --staged`
     - `uv run ruff check agents_swarm tests scripts/check_quality_gate_integrity.py`
     - `uv run mypy agents_swarm --ignore-missing-imports`
     - `pip-audit` e `npm audit --audit-level=high` (frontend e whatsapp_bridge)
     - `AI_PROVIDER=local_simulation TRANSPORT_MODE=SIMULATED uv run pytest --cov=agents_swarm --cov-fail-under=60 -q`
   - NUNCA utilize `--no-verify` no Git para pular os hooks. Se o hook falhar, corrija a causa raiz no código.
