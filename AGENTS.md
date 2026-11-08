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
4. **Promova automaticamente para a instância Stable (`:5173` / `:8090`) ou Playground (`:5174` / `:8091`)**:
   - Sempre execute `./scripts/promote.sh` após o commit (ou utilize `./scripts/auto_commit_release.sh`, que já executa o `promote.sh` automaticamente).
5. **Sincronização Obrigatória entre `main` (Alpha) e `playground`**:
   - A branch `playground` DEVE conter tudo o que está mais atualizado e estável na `main`, somado às funcionalidades exclusivas do Playground (Incubadora, Marketplace, Queen's Room, Inspector Lab, etc.).

---

## Padrões Arquiteturais de LangGraph (Regras Rígidas)

Toda implementação ou refatoração de agentes baseados em LangGraph (`StateGraph`) neste repositório DEVE seguir estas regras:

1. **Proibição de Roteamento Procedural Interno (`if/else` monolíticos):**
   - É terminantemente proibido esconder desvios de fluxo ou decisões arquiteturais dentro do corpo de nós executores.
   - Toda etapa com duas ou mais saídas lógicas (ex.: fluxo livre vs. trava de dados/menu vs. falha de autenticação) DEVE ser modelada como um nó roteador declarativo associado a `add_conditional_edges`.

2. **Nós Atômicos com Responsabilidade Única:**
   - Cada nó executa exatamente uma fase atômica do pipeline (recepção, classificação, destravamento pontual, aplicação de jitter ou persistência).
   - Geradores sintéticos de dados (CPF, CEP, voltagem) são ferramentas sob demanda; NUNCA devem ser pré-computados antes de o alvo externo exigir formalmente o dado.

3. **Short-Term Memory e Curto-Circuito Puro:**
   - Estados de nós operam com dicionários estritos (`TypedDict`), retornando apenas atualizações parciais.
   - Se uma verificação de idempotência for descartada, a aresta condicional desvia IMEDIATAMENTE para `__end__`, sem transitar pelos nós subsequentes.

4. **Sincronização Visual 1:1 Obrigatória:**
   - Todo blueprint, visualizador SVG ou componente do frontend (`ScoutLangGraphBlueprint.tsx`) deve espelhar com precisão matemática a compilação do `StateGraph` em Python, sem arestas fantasmas ou nós decorativos.

