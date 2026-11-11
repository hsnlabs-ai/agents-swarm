# Operação da Stable no macOS

Este guia descreve os scripts e serviços da linha Alpha. A decisão de liberar o piloto segue o [plano pré-produção](PLANO_DE_MELHORIAS_EM_PRODUCAO.md).

## 1. Serviços e cofre

| Serviço | Porta | LaunchAgent |
| --- | --- | --- |
| Frontend Stable, Vite preview | `5173` | `ai.hsnlabs.agents-swarm.frontend` |
| Backend Stable, FastAPI | `8090` | `ai.hsnlabs.agents-swarm.backend` |
| Bridge Baileys | `3001`, com espelho em `3000` | `ai.hsnlabs.agents-swarm.bridge` |
| Frontend e backend Dev | `5174` e `8091` | Execução sob demanda por `start_dev.sh` |
| Langfuse opcional | `3030` | Compose independente |

Os serviços Stable usam código e build em `~/Apps/agents-swarm-stable`. O cofre `~/.agents-swarm/` guarda `.env`, `data/honeycomb.sqlite3`, `whatsapp-sessions/`, `logs/` e `backups/`. O Dev usa SQLite separado, mas o launcher aponta para o mesmo `.env` e bridge. Para ensaios de contenção, use dados e transporte isolados. [Instalador](../scripts/setup_mac_architecture.sh), [launcher Dev](../scripts/start_dev.sh), [arquitetura](ARQUITETURA_E_FLUXOS.md).

## 2. Instalação e sessões

Prepare Python 3.11, `uv`, Node.js 22 e as dependências indicadas no [README](../README.md#quickstart-and-verification). Antes de instalar, confira quem ocupa as portas e confirme que o host pode receber os LaunchAgents.

```bash
for port in 3000 3001 5173 8090; do
  lsof -nP -iTCP:"$port" -sTCP:LISTEN
done
```

Em um host destinado ao ensaio e com as portas livres, `./start_all.sh` chama o instalador macOS. O instalador pode forçar o encerramento de processos encontrados nas portas `3001`, `5173` e `8090`. Se houver uma instância Docker ou outro serviço nessas portas, resolva a ocupação antes de executar o instalador. Configure o bind local e o cofre de ensaio. Para parear uma conta de teste, use o fluxo de QR do [onboarding](../SETUP_ONBOARDING_GUIDE.md).

O bridge tenta reconectar sessões salvas que tenham `creds.json` no boot. Confirme o estado da sessão dedicada após iniciar ou reiniciar o bridge. A presença dos arquivos permite tentar a reconexão, e o estado conectado é confirmado no bridge e no onboarding.

## 3. Verificações operacionais

| Sinal | O que verificar |
| --- | --- |
| Backend em execução | `GET /api/hive/health` em `:8090` retorna `ok: true`. Compare a versão por `GET /api/version` na API direta e pelo proxy da UI. |
| Interface pronta | Abra `http://127.0.0.1:5173/gardens/sandbox`. Confira carregamento dos assets, recarga da rota e `SNAPSHOT_SYNC` em `/ws/hive`. |
| Notas da versão | Consulte `GET /api/v1/system/whats-new` e compare a versão e os itens retornados com o `CHANGELOG.md` da candidata. |
| Dependências | Confira o painel **Diagnostics** ou consulte `GET /api/v1/system/preflight`. Verifique os estados individuais, principalmente o SQLite. |
| Canal pronto para o piloto | O bridge responde em `:3001/health` e a Scout dedicada tem a sessão esperada conectada. A autorização, o limite e a contenção seguem os P0 do plano. |

Com `HIVE_API_KEY` configurada, inclua `X-Hive-API-Key` nas consultas diretas protegidas. Saúde e versão são exceções no middleware atual. O CLI `status`, a checagem de onboarding da promoção e as chamadas atuais do Diagnostics na UI não enviam essa chave. Um `401` deve ser distinguido de indisponibilidade do serviço. O WebSocket atual não aplica esse middleware. [FastAPI](../agents_swarm/server/app.py), [CLI](../scripts/hive_ctl.sh), [Diagnostics na UI](../frontend/src/components/PreflightCheckModal.tsx).

## 4. Promoção e rollback do aplicativo

O script de release usa o hook de resolução de dependências, Ruff e pytest simulado. A promoção manual por `./scripts/hive_ctl.sh promote` roda pytest, cria os backups disponíveis e salva a versão Stable anterior. Depois sincroniza arquivos, compila o frontend e reinicia os LaunchAgents. O bridge reinicia se `server.mjs` mudou ou com `--restart-bridge`. A checagem automática final consulta somente `/api/onboarding/status`. [Hook](../.githooks/pre-commit), [promoção](../scripts/promote.sh).

O painel **Updates** consulta o estado de atualização e simula o progresso. O botão **Restart** recarrega a página e abre **What’s New**. Para trocar a versão instalada na Stable, use o procedimento de promoção e confirme a versão e as notas na API após o reinício dos serviços. [Updates](../frontend/src/components/SidebarUpdatesButton.tsx), [notas da release](../agents_swarm/server/whats_new.py).

Antes de promover, confirme que existe uma versão recuperável e que o backup pode ser restaurado. Erros anteriores à checagem final podem exigir `./scripts/hive_ctl.sh rollback` manual. Esse comando repõe os arquivos da versão anterior e reinicia backend e frontend. Repita o smoke da versão restaurada, incluindo UI e WebSocket. [Rollback](../scripts/rollback.sh).

## 5. Backup e recuperação do cofre

`./scripts/hive_ctl.sh backup` usa o backup do SQLite e copia o diretório de sessões quando presentes para `~/.agents-swarm/backups/<timestamp>/`. A cópia de sessões tem comportamento distinto do backup atômico do SQLite. O comando não inclui o `.env`, então a operação precisa ter uma cópia protegida da configuração para recuperar o ambiente completo. Banco, chaves e sessões são dados sensíveis. [CLI de backup](../scripts/hive_ctl.sh).

Para ensaiar recuperação, trabalhe em outro diretório, com transporte simulado e sessões reais fora do alcance do ensaio. Verifique a integridade SQLite e a presença dos Gardens, missões e turnos esperados. Registre o ponto restaurado, a versão compatível e o tempo de recuperação. A inicialização atual pode disparar o reset de calibração ao encontrar critérios legados. O plano exige corrigir esse comportamento antes do uso de um cofre com histórico. [Plano de preservação](PLANO_DE_MELHORIAS_EM_PRODUCAO.md#p02--preservar-e-recuperar-o-cofre).

## 6. Comandos de operação

| Comando | Uso |
| --- | --- |
| `./scripts/hive_ctl.sh status` | Diagnóstico local de processos, onboarding e sessões. A saída pode mostrar números e nomes. |
| `./scripts/hive_ctl.sh logs backend` | Examinar logs no cofre. Também aceita `bridge` e `frontend`. |
| `./scripts/hive_ctl.sh restart-backend` | Reiniciar o backend Stable e repetir as verificações. |
| `./scripts/hive_ctl.sh restart-bridge` | Reiniciar o bridge e verificar a recuperação da sessão. |
| `./scripts/hive_ctl.sh panic` | Chama uma rota ausente no backend Alpha desta revisão. A contenção do piloto é um P0. |

## 7. Aplicativos nativos

`./scripts/hive_ctl.sh install-app` executa o instalador do aplicativo. O **Agents Swarm Alpha.app** abre `:5173` e o **Agents Swarm Playground.app** abre `:5174`. O aplicativo nativo usa a instância correspondente para carregar a interface. A presença do ícone na Dock só confirma a instalação do aplicativo. [Instalador de aplicativos](../scripts/install_mac_app.sh).

## 8. Diagnostics e Langfuse

O **Diagnostics** verifica SQLite, credenciais de IA, Docker, Langfuse e bridge. A falha crítica do SQLite afeta `healthy`. Os demais estados ajudam a isolar problemas. O launcher Dev imprime o preflight e continua a inicialização mesmo se ele apontar falha. Ações como **Open Docker Desktop** e **Start Langfuse (Docker)** mudam o host e pertencem a um procedimento administrativo separado do smoke. [Preflight](../agents_swarm/preflight.py), [launcher Dev](../scripts/start_dev.sh).

Para um ensaio isolado e com dados sintéticos, o Compose do Langfuse pode ser iniciado a partir da raiz do repositório:

```bash
docker compose -f docker-compose.langfuse.yml up -d
```

`LANGFUSE_HOST` deve ser acessível pelo backend. `LANGFUSE_PUBLIC_URL` define a base dos links abertos no navegador. Configure o projeto e as chaves correspondentes. A porta `:3030` publicada pelo Compose e as credenciais de bootstrap exigem isolamento. O código marca traces como públicos e pode enviar prompts e respostas. Mantenha a captura desabilitada para conversas reais enquanto o controle de acesso e mascaramento estiverem pendentes. Valide a ingestão em separado com um turno sintético e seu `trace_id`. [Compose](../docker-compose.langfuse.yml), [configuração de exemplo](../.env.example), [telemetria](../agents_swarm/observability.py).
