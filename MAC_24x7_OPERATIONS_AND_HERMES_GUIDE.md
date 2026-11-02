# Guia de Operação 24/7 no macOS, Cofre de Estado & Integração Hermes Agent

Este documento descreve a arquitetura de execução contínua (**Opção A — Dual-Track Stable/Dev + Cofre Externo**) configurada neste Mac para garantir que:
1. **O login do WhatsApp (QR Code) e o banco SQLite nunca sejam perdidos** em atualizações de código, reinicializações ou quedas de processo.
2. **O sistema rode 24/7 em segundo plano** via daemons nativos do macOS (`launchd` + `caffeinate -di`), mesmo com a tampa fechada ou com o Antigravity IDE dormindo/fechado.
3. **As modificações feitas no Antigravity não derrubem a instância principal**, graças à separação física entre o código em desenvolvimento (`Dev`) e a versão validada (`Stable`).
4. **O Hermes Agent (via Telegram)** consiga inspecionar, controlar, fazer backup e promover atualizações remotamente quando você estiver fora de casa.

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
│ 2. INSTÂNCIA STABLE 24/7 (launchd)      │ │ 3. AMBIENTE DEV (Antigravity)    │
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
| **Backend Stable** | `:8090` | `ai.hsnlabs.agents-swarm.backend` | Orquestrador FastAPI da Colmeia (Queen, Scouts, Inspector) rodando **sem `--reload`** sobre `~/.agents-swarm/data/honeycomb.sqlite3`. |
| **Frontend Stable** | `:5173` | `ai.hsnlabs.agents-swarm.frontend` | Interface visual de produção servida a partir de `~/Apps/agents-swarm-stable/frontend/dist`. |
| **Backend Dev** | `:8091` | *(Sob demanda via `./scripts/start_dev.sh`)* | Servidor de testes para o Antigravity com `--reload` e banco isolado (`data/honeycomb.dev.sqlite3`). |
| **Frontend Dev** | `:5174` | *(Sob demanda via `./scripts/start_dev.sh`)* | Interface de testes apontando exclusivamente para `:8091`. |

---

## 2. Sessões do WhatsApp e Reconexão Automática

* **Onde fica salvo seu login**: Cada abelha autenticada gera uma subpasta em `~/.agents-swarm/whatsapp-sessions/<nome>/creds.json` (por exemplo, `~/.agents-swarm/whatsapp-sessions/maya/creds.json`).
* **Correspondência entre Scouts e Sessões**:
  * `Scout-001` ↔ sessão `maya`
  * `Scout-002` ↔ sessão `bia`
  * `Scout-003` ↔ sessão `luna`
  * `Scout-004` ↔ sessão `nina`
  * `Scout-005` ↔ sessão `flora`
* **Auto-Restore no Boot**: Toda vez que o serviço `ai.hsnlabs.agents-swarm.bridge` inicia (ou se o Mac reiniciar), a função `autoRestoreSavedSessions()` em [`whatsapp_bridge/server.mjs`](./whatsapp_bridge/server.mjs) varre `~/.agents-swarm/whatsapp-sessions/` e reconecta automaticamente todas as sessões que possuem `creds.json`, sem pedir QR Code novamente.
* **Painéis de Pareamento QR Code**:
  * Pelo Workspace Principal: http://127.0.0.1:5173 (botão **Setup & WhatsApp QR** ou clicando na abelha).
  * Pelo Painel Direto do Bridge: http://127.0.0.1:3001/qr (ou http://127.0.0.1:3000/qr).

---

## 3. Fluxo de Desenvolvimento Seguro (Como Atualizar sem Derrubar)

Quando você estiver editando código aqui no Antigravity (`~/GitHub/agents-swarm`):

1. **Enquanto você edita arquivos**: Nada acontece com a sua instância `:8090` / `:5173` nem com o seu WhatsApp `:3001`, pois eles rodam a partir de `~/Apps/agents-swarm-stable`.
2. **Para testar suas mudanças antes de publicar (Opcional)**:
   ```bash
   ./scripts/start_dev.sh
   ```
   Isso abre o ambiente de testes em http://127.0.0.1:5174 (com backend em `:8091` e banco de dados de rascunho).
3. **Para promover suas mudanças do Antigravity para a instância Stable 24/7**:
   ```bash
   ./scripts/hive_ctl.sh promote
   ```
   O script [`scripts/promote.sh`](./scripts/promote.sh) executa automaticamente:
   * **[Passo 1]** Roda a suíte `pytest` completa. Se qualquer teste falhar, aborta na hora sem tocar no Stable.
   * **[Passo 2]** Cria um backup atômico do SQLite (`honeycomb.sqlite3`) e das sessões do WhatsApp em `~/.agents-swarm/backups/<timestamp>/`.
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
| `./scripts/hive_ctl.sh panic` | Aciona `POST /api/hive/panic` em `:8090` para pausar imediatamente todos os disparos externos. |
| `./scripts/hive_ctl.sh logs bridge` | Exibe as últimas linhas de log do serviço escolhido (`bridge`, `backend` ou `frontend`). |
| `./scripts/hive_ctl.sh install-app` | Compila e instala o aplicativo nativo macOS (`/Applications/Agents Swarm.app` `v1.1.0`) com ícone na Dock. |

---

## 5. Integração com o Hermes Agent (Acesso Remoto pelo Telegram)

Como o seu **Hermes Agent** já roda no Mac e se comunica com você pelo Telegram, você pode adicionar a instrução abaixo às instruções/skills do Hermes Agent (ou simplesmente pedir no chat do Telegram):

### Bloco de Instrução Recomendado para o Hermes Agent

```markdown
# Controle do Sistema Agents Swarm (Colmeia 24/7)
Diretório do repositório: `~/GitHub/agents-swarm`
Cofre de dados e sessões WhatsApp: `~/.agents-swarm`
Produção 24/7 (Stable): Backend em `http://127.0.0.1:8090`, Frontend em `http://127.0.0.1:5173`, WhatsApp Bridge em `http://127.0.0.1:3001`.

Sempre que o usuário pedir no Telegram informações ou ações sobre o Agents Swarm / Colmeia / WhatsApp das abelhas, utilize o CLI `~/GitHub/agents-swarm/scripts/hive_ctl.sh`:

1. Verificar saúde geral, sessões do WhatsApp conectadas e backups:
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh status`
2. Fazer backup imediato do banco e das sessões do WhatsApp:
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh backup`
3. Promover alterações do ambiente Dev para Produção (roda testes antes):
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh promote`
4. Reverter para a versão estável anterior (Rollback):
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh rollback`
5. Parada de emergência da Colmeia (Panic Stop):
   `~/GitHub/agents-swarm/scripts/hive_ctl.sh panic`
6. Enviar comando direto para a Rainha (Queen CLI via API):
   `curl -sS -X POST http://127.0.0.1:8090/api/hive/command -H "Content-Type: application/json" -d '{"command": "/status"}'`
```

---

## 6. Guardrails de Modelos (`-latest`) e Anti-Regressão

1. **Sempre `-latest` por Padrão (Sem Modelos `2.x` Fixos)**:
   * O `GenAIGateway.resolve_model()` (`agents_swarm/genai_client.py`) garante que `gemini-flash-latest`, `gemini-pro-latest` e `gemini-flash-lite-latest` sejam usados como aliases dinâmicos padrão (além do suporte nativo a `gemini-3.8-flash` e `gemini-3.1-pro-preview`).
   * Qualquer configuração antiga `gemini-2.5-*` ou `gemini-2.0-*` no `.env`, SQLite ou `localStorage` é promovida automaticamente para `gemini-flash-latest` / `gemini-pro-latest`.
2. **Prevenção de Conflitos de Porta**:
   * Nunca deixe instâncias órfãs do Vite (`:5174`) ou Uvicorn (`:8000`) abertas sem proxy. Utilize sempre `./scripts/promote.sh` para publicar no ambiente Stable (`:5173` / `:8090` / `:3000` & `:3001`).

---

## 7. Aplicativo Nativo macOS (`Agents Swarm.app` v1.1.0) & Update em 1 Clique

### 7.1. Aplicativo Nativo na Dock (`/Applications/Agents Swarm.app`)
Para instalar ou atualizar o aplicativo nativo do macOS com o ícone **Origami Bee** na barra de aplicativos (Dock):

```bash
./scripts/hive_ctl.sh install-app
```

* **Tecnologia Leve (~55 KB)**: O script [`scripts/install_mac_app.sh`](./scripts/install_mac_app.sh) compila localmente um binário Mach-O universal em Objective-C (`/usr/bin/clang -fobjc-arc -framework Cocoa -framework WebKit`) que carrega `http://127.0.0.1:5173` sem o peso de memória do Electron.
* **Ciclo de Vida de Janela Nativo (`v1.1.0`)**:
  * Clicar no botão vermelho **X** da janela oculta o app suavemente para a Dock (`windowShouldClose:` → `orderOut:`) com `setReleasedWhenClosed:NO`, sem destruir a sessão do `WKWebView`.
  * Clicar novamente no ícone da abelha na Dock (ou usar `⌘0` em `Janela -> Mostrar Janela Principal`) executa `restoreAndFocusWindow`, desminimizando (`deminiaturize:`), desocultando (`unhide:`) e trazendo a janela imediatamente para o foco principal.
  * Proteção de instância única (`LSMultipleInstancesProhibited` + `NSRunningApplication`): impede a abertura de processos duplicados ou janelas fantasmas.
* **Atalhos Rápidos na Barra Superior / Teclado**:
  * `⌘1` — **Colmeia 24/7 (`:5173`)**: Workspace principal de produção.
  * `⌘2` — **WhatsApp QR (`:3001/qr`)**: Painel direto da frota Multi-Device para leitura de QR Code.
  * `⌘3` — **Ambiente Dev (`:5174`)**: Ambiente de rascunho/testes.
  * `⌘R` — **Recarregar**: Atualiza a view atual.
  * `⌘G` — **Abrir no Chrome**: Abre a URL atual diretamente no Google Chrome.

### 7.2. Atualização In-App Estilo HyperFrames (Ao Lado de `Settings`)
No rodapé da barra lateral esquerda do Workspace (`HiveWorkspace.tsx`), ao lado do botão **Settings**:
* O frontend consulta `GET /api/system/update/status` a cada 25 segundos, comparando os arquivos entre o repositório `Dev` (`~/GitHub/agents-swarm`) e a instância `Stable` (`~/Apps/agents-swarm-stable`).
* Quando há mudanças prontas no `Dev`, o botão muda para **`Update (N)`** em destaque esmeralda.
* Ao clicar em **`Update`**, o sistema dispara `POST /api/system/update/apply` (que executa [`scripts/promote.sh`](./scripts/promote.sh) em background, incluindo atualização automática do `/Applications/Agents Swarm.app` se [`scripts/install_mac_app.sh`](./scripts/install_mac_app.sh) tiver mudado) e exibe o card flutuante estilo **HyperFrames** com anel de progresso circular (`0% -> 100%`) e recarregamento automático sem perder nenhuma sessão do WhatsApp ou estado do SQLite.

