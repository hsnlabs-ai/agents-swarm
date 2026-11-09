# Guia de Operação 24/7 no macOS, Cofre de Estado & Automação via CLI

Este documento descreve a arquitetura de execução contínua (**Dual-Track Stable/Dev + Cofre Externo**) no macOS para garantir que:
1. **O login do WhatsApp (QR Code) e o banco SQLite nunca sejam perdidos** em atualizações de código, reinicializações ou quedas de processo.
2. **O sistema rode 24/7 em segundo plano** via daemons nativos do macOS (`launchd` + `caffeinate -di`), mesmo com a tampa fechada ou o IDE inativo.
3. **As modificações em desenvolvimento não derrubem a instância principal**, graças à separação física entre o código em desenvolvimento (`Dev`) e a versão validada (`Stable`).
4. **Agentes de operação remota ou automações CLI** consigam inspecionar, controlar, fazer backup e promover atualizações com segurança.

---

## 1. Arquitetura em 3 Camadas

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ 1. COFRE DE ESTADO (~/.agents-swarm/) — NUNCA TOCADO PELO GIT OU DEPLOY     │
│    • ~/.agents-swarm/.env                 (Chaves Gemini, Master Key, URLs)  │
│    • ~/.agents-swarm/whatsapp-sessions/   (Chaves Multi-Device / creds.json) │
│    • ~/.agents-swarm/data/honeycomb.sqlite3 (Banco SQLite WAL de Produção)   │
│    • ~/.agents-swarm/backups/<timestamp>/ (Snapshots antes de cada promote)  │
│    • ~/.agents-swarm/logs/                (Logs do Bridge, Backend, Frontend)│
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │
         ┌─────────────────────────────┴─────────────────────────────┐
         ▼                                                           ▼
┌─────────────────────────────────────────┐ ┌──────────────────────────────────┐
│ 2. INSTÂNCIA STABLE 24/7 (launchd)      │ │ 3. AMBIENTE DEV (Workspace)      │
│    Pasta: ~/Apps/agents-swarm-stable    │ │    Pasta: ~/GitHub/agents-swarm  │
│    • Bridge WA : :3001 (e espelho :3000)│ │    • Backend Dev : :8091 (reload)│
│    • Backend   : :8090 (SEM --reload)   │ │    • Frontend Dev: :5174         │
│    • Frontend  : :5173 (Build estático) │ │    • Banco Dev   : data/*.dev.db │
└─────────────────────────────────────────┘ └──────────────────────────────────┘
```

### Mapeamento de Portas e Daemons (`~/Library/LaunchAgents/`)

| Serviço | Porta | LaunchAgent (`launchd`) | Função |
| :--- | :--- | :--- | :--- |
| **WhatsApp Bridge** | `:3001` (e `:3000`) | `ai.hsnlabs.agents-swarm.bridge` | Mantém o socket Multi-Device (Baileys) conectado ao WhatsApp e auto-restaura sessões salvas em `~/.agents-swarm/whatsapp-sessions/` no boot. |
| **Backend Stable** | `:8090` | `ai.hsnlabs.agents-swarm.backend` | Orquestrador FastAPI da Colmeia (Queen, Scouts, Inspector) rodando **sem `--reload`** sobre `~/.agents-swarm/data/honeycomb.sqlite3` (bind padrão em `127.0.0.1`, configurável via `HIVE_BIND_HOST`). |
| **Frontend Stable** | `:5173` | `ai.hsnlabs.agents-swarm.frontend` | Interface visual de produção servida a partir de `~/Apps/agents-swarm-stable/frontend/dist`. |
| **Backend Dev** | `:8091` | *(Sob demanda via `./scripts/start_dev.sh`)* | Servidor de desenvolvimento com `--reload` e banco isolado (`data/honeycomb.dev.sqlite3`). |
| **Frontend Dev** | `:5174` | *(Sob demanda via `./scripts/start_dev.sh`)* | Interface de desenvolvimento apontando exclusivamente para `:8091`. |
| **Langfuse** | `:3030` | Docker Compose independente | Recebe traces do backend e usa PostgreSQL para persistência. |

---

## 2. Sessões do WhatsApp e Reconexão Automática

* **Onde fica salvo o login**: Cada abelha autenticada gera uma subpasta em `~/.agents-swarm/whatsapp-sessions/<nome>/creds.json` (por exemplo, `~/.agents-swarm/whatsapp-sessions/maya/creds.json`).
* **Correspondência entre Scouts e Sessões**:
  * `Scout-001` ↔ sessão `maya`
  * `Scout-002` ↔ sessão `bia`
  * `Scout-003` ↔ sessão `luna`
  * `Scout-004` ↔ sessão `nina`
  * `Scout-005` ↔ sessão `flora`
* **Auto-Restore no Boot**: Toda vez que o serviço `ai.hsnlabs.agents-swarm.bridge` inicia (ou se o Mac reiniciar), a função `autoRestoreSavedSessions()` em [`whatsapp_bridge/server.mjs`](../whatsapp_bridge/server.mjs) varre `~/.agents-swarm/whatsapp-sessions/` e reconecta automaticamente todas as sessões que possuem `creds.json`, sem pedir QR Code novamente.
* **Painéis de Pareamento QR Code**:
  * Pelo Workspace Principal: http://127.0.0.1:5173 (botão **Setup & WhatsApp QR** ou clicando na abelha).
  * Pelo Painel Direto do Bridge: http://127.0.0.1:3001/qr (ou http://127.0.0.1:3000/qr).

---

## 3. Fluxo de Desenvolvimento Seguro (Como Atualizar sem Derrubar)

Quando você estiver editando código no repositório (`~/GitHub/agents-swarm`):

1. **Enquanto você edita arquivos**: Nada acontece com a instância `:8090` / `:5173` nem com o WhatsApp `:3001`, pois eles rodam a partir de `~/Apps/agents-swarm-stable`.
2. **Para testar suas mudanças antes de publicar (Opcional)**:
   ```bash
   ./scripts/start_dev.sh
   ```
   Isso abre o ambiente de testes em http://127.0.0.1:5174 (com backend em `:8091` e banco de dados de rascunho).
3. **Para promover suas mudanças do ambiente Dev para a instância Stable 24/7**:
   ```bash
   ./scripts/hive_ctl.sh promote
   ```
   O script [`scripts/promote.sh`](../scripts/promote.sh) executa automaticamente:
   * **[Passo 1]** Roda a suíte `pytest` completa. Se qualquer teste falhar, aborta na hora sem tocar no Stable.
   * **[Passo 2]** Cria um backup atômico do SQLite (`honeycomb.sqlite3`) e copia as sessões do WhatsApp para `~/.agents-swarm/backups/<timestamp>/`.
   * **[Passo 3]** Salva a versão atual de `~/Apps/agents-swarm-stable` em `~/Apps/agents-swarm-rollback`.
   * **[Passo 4]** Sincroniza o código novo e compila o frontend (`vite build`).
   * **[Passo 5]** Reinicia **apenas** o Backend (`:8090`) e o Frontend (`:5173`), **sem reiniciar o WhatsApp Bridge (`:3001`)** (a menos que `whatsapp_bridge/server.mjs` tenha sido alterado).
   * **[Passo 6]** Testa `http://127.0.0.1:8090/api/onboarding/status`. Se não responder com sucesso, executa rollback automático!
4. **Se quiser voltar para a versão anterior a qualquer momento**:
   ```bash
   ./scripts/hive_ctl.sh rollback
   ```

---

## 4. Comandos do CLI Unificado (`scripts/hive_ctl.sh`)

| Comando | O que faz |
| :--- | :--- |
| `./scripts/hive_ctl.sh status` | Exibe o status do WhatsApp Bridge (`:3001`), Backend Stable (`:8090`), Frontend Stable (`:5173`), número do WhatsApp conectado, quantidade de Scouts prontos e último backup no Cofre. |
| `./scripts/hive_ctl.sh promote` | Executa `pytest`, faz backup do Cofre, atualiza a versão Stable e valida o health check. |
| `./scripts/hive_ctl.sh rollback` | Restaura imediatamente `~/Apps/agents-swarm-rollback` para `~/Apps/agents-swarm-stable` e reinicia `:8090` / `:5173`. |
| `./scripts/hive_ctl.sh backup` | Cria imediatamente um snapshot de `honeycomb.sqlite3` + `whatsapp-sessions/` em `~/.agents-swarm/backups/`. |
| `./scripts/hive_ctl.sh restart-backend` | Reinicia apenas o Backend Stable (`:8090`), mantendo o WhatsApp Bridge (`:3001`) intocado. |
| `./scripts/hive_ctl.sh restart-bridge` | Reinicia o WhatsApp Bridge (`:3001`) e reconecta automaticamente as sessões salvas no Cofre. |
| `./scripts/hive_ctl.sh panic` | Chama `POST /api/queen/panic`, rota ausente no backend Alpha atual. A contenção de sondagens reais ainda depende dos controles definidos no plano de testes. |
| `./scripts/hive_ctl.sh logs bridge` | Exibe as últimas linhas de log do serviço escolhido (`bridge`, `backend` ou `frontend`). |
| `./scripts/hive_ctl.sh install-app` | Compila e instala os aplicativos Alpha e Playground no macOS. |

---

## 5. Integração com Agentes de Operação Remota (Runbook Headless)

Operadores que utilizam assistentes de infraestrutura locais ou bots de ChatOps (por exemplo, agentes via Telegram/Slack/CLI) podem delegar a administração da colmeia através do script [`scripts/hive_ctl.sh`](../scripts/hive_ctl.sh):

```markdown
# Runbook Operacional — Agents Swarm (Colmeia 24/7)
Diretório do repositório: `~/GitHub/agents-swarm`
Cofre de dados e sessões WhatsApp: `~/.agents-swarm`
Produção 24/7 (Stable): Backend em `http://127.0.0.1:8090`, Frontend em `http://127.0.0.1:5173`, WhatsApp Bridge em `http://127.0.0.1:3001`.

Comandos de operação:
1. Verificar saúde geral, sessões do WhatsApp conectadas e backups:
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh status`
2. Fazer backup imediato do banco e das sessões do WhatsApp:
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh backup`
3. Promover alterações do ambiente Dev para Produção (roda testes antes):
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh promote`
4. Reverter para a versão estável anterior (Rollback):
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh rollback`
5. Consultar o Diagnostics do backend:
   `curl -fsS http://127.0.0.1:8090/api/v1/system/preflight`
```

---

## 6. Guardrails de Modelos (`-latest`) e Anti-Regressão

1. **Sempre `-latest` por Padrão (Sem Modelos `2.x` Fixos)**:
   * O `GenAIGateway.resolve_model()` (`agents_swarm/genai_client.py`) garante que `gemini-flash-latest`, `gemini-pro-latest` e `gemini-flash-lite-latest` sejam usados como aliases dinâmicos padrão (além do suporte nativo a `gemini-3.8-flash` e `gemini-3.1-pro-preview`).
   * Qualquer configuração antiga `gemini-2.5-*` ou `gemini-2.0-*` no `.env`, SQLite ou `localStorage` é promovida automaticamente para `gemini-flash-latest` / `gemini-pro-latest`.
2. **Prevenção de Conflitos de Porta**:
   * Nunca deixe instâncias órfãs do Vite (`:5174`) ou Uvicorn (`:8000`) abertas sem proxy. Utilize sempre `./scripts/promote.sh` para publicar no ambiente Stable (`:5173` / `:8090` / `:3000` & `:3001`).

---

## 7. Aplicativos nativos e promoção via CLI

### 7.1. Aplicativos na Dock

Para instalar ou atualizar o `Agents Swarm Alpha.app` (`:5173`) e o `Agents Swarm Playground.app` (`:5174`), use o comando abaixo.

```bash
./scripts/hive_ctl.sh install-app
```

* **Tecnologia Leve (~55 KB)**: O script [`scripts/install_mac_app.sh`](../scripts/install_mac_app.sh) compila localmente um binário Mach-O universal em Objective-C (`/usr/bin/clang -fobjc-arc -framework Cocoa -framework WebKit`) que carrega `http://127.0.0.1:5173` sem o peso de memória do Electron.
* **Ciclo de Vida de Janela Nativo**:
  * Clicar no botão vermelho **X** da janela oculta o app suavemente para a Dock (`windowShouldClose:` → `orderOut:`) com `setReleasedWhenClosed:NO`, sem destruir a sessão do `WKWebView`.
  * Clicar novamente no ícone da abelha na Dock (ou usar `⌘0` em `Janela -> Mostrar Janela Principal`) executa `restoreAndFocusWindow`, desminimizando (`deminiaturize:`), desocultando (`unhide:`) e trazendo a janela imediatamente para o foco principal.
  * Proteção de instância única (`LSMultipleInstancesProhibited` + `NSRunningApplication`): impede a abertura de processos duplicados ou janelas fantasmas.
* **Atalhos e Menu Superior**:
  * `⌘R` — **Recarregar**: Atualiza a página atual (`Visualizar -> Recarregar Página`).
  * `⌘G` — **Abrir no Chrome**: Abre a URL atual diretamente no Google Chrome (`Visualizar -> Abrir no Google Chrome`).
  * `⌘0` — **Mostrar Janela Principal**: Traz o aplicativo de volta ao foco a partir da Dock.

### 7.2. Promoção Automática para o Stable (`promote.sh` + `auto_commit_release.sh`)

O release automático executa o hook de pré-commit, que verifica a resolução das dependências, o Ruff e o pytest em modo simulado. A promoção para a Stable exige a instalação em `~/Apps/agents-swarm-stable` e os LaunchAgents registrados. Ela roda os testes do Dev, salva o backup do cofre e a cópia de rollback, compila o frontend e reinicia o backend e o frontend. O bridge é reiniciado se o arquivo `whatsapp_bridge/server.mjs` mudou ou se a promoção recebeu `--restart-bridge`. O script verifica `/api/onboarding/status` após o reinício. Execute também o smoke da Stable antes de aprovar o deploy. [Release automático](../scripts/auto_commit_release.sh), [promoção](../scripts/promote.sh), [plano de testes em produção](PLANO_DE_MELHORIAS_EM_PRODUCAO.md).

## 8. Diagnostics e Langfuse

Abra **Diagnostics** no workspace ou consulte `GET /api/v1/system/preflight`. Quando `HIVE_API_KEY` estiver configurada, envie a chave no cabeçalho `X-Hive-API-Key` nas consultas diretas. O relatório reúne SQLite, credenciais de IA, Docker, Langfuse e bridge. `healthy: true` indica ausência de erro crítico no check do banco. Confira os estados de cada dependência e a sessão dedicada separadamente. O `start_dev.sh` também imprime um relatório antes de subir os serviços e segue com a inicialização mesmo se a checagem sinalizar falha. [Preflight](../agents_swarm/preflight.py), [launcher Dev](../scripts/start_dev.sh).

O Compose do Langfuse é independente do Compose principal. Com o Docker ativo, use a ação **Start Langfuse (Docker)** do painel ou execute na raiz do repositório:

```bash
docker compose -f docker-compose.langfuse.yml up -d
```

O Langfuse usa PostgreSQL e publica a porta `3030` no host. Configure `LANGFUSE_HOST` como endereço acessível pelo backend e `LANGFUSE_PUBLIC_URL` como endereço acessível pelo navegador que abrirá os links. Confira também `LANGFUSE_PROJECT_ID` e as chaves do projeto. O endpoint `/api/public/health` confirma a disponibilidade HTTP do serviço. A ingestão pode ser confirmada com um turno sintético e a conferência de seu `trace_id`. [Compose do Langfuse](../docker-compose.langfuse.yml), [configuração de exemplo](../.env.example).

O Compose inclui credenciais de bootstrap para uso local. Restrinja o acesso ao serviço e troque essas credenciais antes de usá-lo em um ambiente compartilhado. Os traces são marcados como públicos e podem conter prompts e respostas. Use apenas conteúdo sintético para validar a integração e mantenha `LANGFUSE_ENABLED=false` em operações com dados reais até verificar os controles de acesso e mascaramento. [Implementação da telemetria](../agents_swarm/observability.py).
