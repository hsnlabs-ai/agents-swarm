# Arquitetura e fluxos do Agents Swarm

Referência para desenvolvimento e operação, baseada no código da versão `2.12.0-alpha.2` (`4df0f879`). O Agents Swarm conduz sondagens conversacionais, registra as interações por alvo e usa as respostas observadas para inferir capacidades, rotas e barreiras do agente investigado.

## 1. Arquitetura

```mermaid
flowchart LR
    operator["Operador no navegador ou app macOS"]
    target["Agente alvo no WhatsApp"]
    provider["Provedor de LLM"]

    subgraph stable["Stable macOS · LaunchAgents"]
        ui["React / Vite preview · :5173"]
        api["FastAPI / Uvicorn · :8090"]
        preflight["Preflight · Diagnostics"]
        queen["Queen · missões e campanhas"]
        scout["Scout Runtime · LangGraph"]
        inspector["Inspector · diagnóstico"]
        llm["Gateway LLM · API compatível com OpenAI"]
        transport["Transporte híbrido"]
        simulated["Simulador local"]
        bridge["Bridge Node.js / Baileys · :3001"]
    end

    subgraph vault["Cofre Stable · ~/.agents-swarm/"]
        settings[".env"]
        ledger[("Honeycomb · SQLite WAL")]
        sessions[("Sessões WhatsApp")]
    end

    subgraph dev["Desenvolvimento"]
        devui["Vite · :5174"]
        devapi["FastAPI com reload · :8091"]
        devdb[("SQLite Dev")]
    end

    subgraph telemetry["Compose de observabilidade"]
        langfuse["Langfuse · :3030"]
        traces[("PostgreSQL · traces")]
    end

    operator --> ui
    ui <-->|"REST, WebSocket e Studio"| api
    api --> preflight
    preflight --> ledger
    preflight --> bridge
    preflight -.->|"Verifica disponibilidade"| langfuse
    api --> queen --> scout
    api -->|"Sondagem manual"| transport
    scout --> transport
    queen --> llm
    scout --> llm --> provider
    api -.->|"Trace da sondagem manual"| langfuse
    scout -.->|"Trace do turno"| langfuse
    llm -.->|"Geração e tokens"| langfuse
    langfuse --> traces
    transport --> simulated
    transport -->|"API compatível com WAHA"| bridge
    bridge <--> target
    bridge <--> sessions
    settings --> api
    api <--> ledger
    scout --> ledger
    queen --> inspector
    api --> inspector <--> ledger
    devui <--> devapi <--> devdb
    devapi -.->|"Pode compartilhar o bridge Stable"| bridge
    settings -.->|"Configuração compartilhada por start_dev.sh"| devapi
```

- **Interface e API.** A SPA usa as rotas `/gardens/{garden_id}` e `/settings/{aba}`. No macOS, o Vite serve o build e encaminha `/api`, `/ws/hive`, `/studio` e `/assets` ao FastAPI. O FastAPI também pode servir o build diretamente, com fallback da SPA para rotas de navegação e erro JSON para caminhos desconhecidos sob `/api` e `/ws`. [Rotas da interface](../frontend/src/utils/routing.ts), [proxy Vite](../frontend/vite.config.ts), [servidor FastAPI](../agents_swarm/server/app.py).
- **Estado.** O Honeycomb mantém Gardens, Scouts, missões, turnos, tarefas, chaves de idempotência, histórico e grafo inferido. O ledger usa WAL e serializa as escritas na aplicação. Na Stable, o banco fica em `~/.agents-swarm/data/honeycomb.sqlite3`. O cofre também guarda `.env`, sessões, logs e backups. O Dev tem banco próprio, mas `start_dev.sh` aponta para o `.env` do cofre e para o bridge `:3001`. Use configuração simulada ou um bridge separado quando precisar isolar os envios. [Esquema SQLite](../agents_swarm/honeycomb/schema.sql), [protocolo Honeycomb](honeycomb/SPECIFICATION.md), [launcher Dev](../scripts/start_dev.sh).
- **Integrações.** O gateway usa HTTP compatível com OpenAI para chamadas de modelo e admite configuração local ou fallback. O Inspector agrupa turnos por latência e evidência, estima dimensões diagnósticas e grava o grafo inferido do alvo. [Gateway](../agents_swarm/genai_client.py), [Inspector](../agents_swarm/inspector/analyzer.py).
- **Telemetria.** O Langfuse roda em um Compose independente, com PostgreSQL e porta `:3030` no host. Com a captura ativa, o Swarm tenta enviar traces de turnos e gerações sem bloquear a operação se a telemetria falhar. O Honeycomb guarda `trace_id` e `trace_url` no turno. A URL pode existir mesmo que a ingestão falhe ou esteja desabilitada. Os traces podem ser marcados como públicos e conter entradas e respostas. [Observabilidade](../agents_swarm/observability.py), [Compose do Langfuse](../docker-compose.langfuse.yml), [operação do Langfuse](MACOS_24x7_OPERATIONS_GUIDE.md#8-diagnostics-e-langfuse).
- **Studio e Docker.** O Studio pode iniciar um daemon LangGraph local em `:2024` e abrir a interface embutida em `/studio/thread`. Seu runtime usa transporte simulado. No Compose, o FastAPI serve a SPA e a API em `:8090`, o bridge roda em `:3001` e os dados e sessões usam volumes. O build do backend está pendente neste checkout porque o Dockerfile copia e instala pacotes de um diretório `packages/` ausente. [Entrada do Studio](../agents_swarm/scouts/studio_entry.py), [Compose](../docker-compose.yml), [Dockerfile](../Dockerfile).

## 2. Diagnostics, onboarding e sincronização

```mermaid
sequenceDiagram
    actor Op as Operador
    participant UI as Interface React
    participant API as FastAPI
    participant Bridge as Bridge Baileys
    participant WA as WhatsApp
    participant Vault as Sessões no cofre
    participant DB as Honeycomb

    opt Abertura do workspace ou do Diagnostics
        UI->>API: GET /api/v1/system/preflight
        API->>DB: Abre SQLite e executa SELECT 1
        API->>Bridge: Consulta /health
        Note over UI,API: Também verifica credenciais, Docker e Langfuse
        API-->>UI: Estado por dependência
    end
    opt Inicialização do bridge
        Bridge->>Vault: Procura sessões com creds.json
        Bridge->>WA: Tenta restabelecer sessões salvas
    end
    Op->>UI: Seleciona a Scout e solicita conexão
    UI->>API: POST de conexão da Scout
    API->>Bridge: Inicia ou consulta a sessão vinculada
    alt Sessão já conectada
        Bridge-->>API: WORKING
    else Sessão exige pareamento
        Bridge-->>API: SCAN_QR_CODE e QR
        API-->>UI: QR_READY e QR
        Op->>WA: Escaneia o QR com a conta da Scout
        WA-->>Bridge: Confirma a conexão
        Bridge->>Vault: Persiste as credenciais da sessão
        UI->>API: GET de status da Scout
        API->>Bridge: Consulta a sessão
        Bridge-->>API: WORKING
    end
    API->>DB: Atualiza o vínculo Scout e sessão
    API-->>UI: CONNECTED
    UI->>API: Abre /ws/hive
    API->>DB: Lê o snapshot
    API-->>UI: SNAPSHOT_SYNC e eventos do ledger
```

O menu **Diagnostics** exibe o resultado dos cinco checks. A interface também pode abrir o painel ao detectar um alerta na primeira consulta da sessão. O relatório considera crítico o erro do SQLite. Alertas de credenciais ou Langfuse e a ausência do bridge podem coexistir com `healthy: true`. As ações do painel para abrir o Docker ou subir o Langfuse são chamadas separadas. [Verificações de preflight](../agents_swarm/preflight.py), [painel Diagnostics](../frontend/src/components/PreflightCheckModal.tsx).

Os endpoints de conexão e consulta são `POST /api/onboarding/whatsapp/{scout_id}/connect` e `GET /api/onboarding/whatsapp/{scout_id}/status`. A UI pode abrir o WebSocket antes do pareamento. Ela também carrega `/api/hive/snapshot` e reconecta o WebSocket após uma queda. As rotas de status e snapshot podem reconciliar o estado local com as sessões do bridge. [Onboarding no FastAPI](../agents_swarm/server/app.py), [bridge e restauração](../whatsapp_bridge/server.mjs), [hook da interface](../frontend/src/hooks/useHiveSocket.ts).

## 3. Sondagem, evidência e diagnóstico

```mermaid
sequenceDiagram
    actor Op as Operador ou cliente da API
    participant API as FastAPI
    participant Queen as Queen
    participant Scout as Scout LangGraph
    participant T as Transporte híbrido
    participant LF as Langfuse
    participant DB as Honeycomb
    participant I as Inspector
    participant UI as Interface React

    alt Sondagem manual de uma frente
        Op->>API: POST stage-probe ou test-target
        API->>DB: Resolve Garden, Scout e tarefa
        API->>T: Envia a mensagem da sondagem
        T-->>API: Resposta real, timeout ou simulação
        opt Telemetria ativa
            API--)LF: Enfileira trace com estimativa de tokens
        end
        API->>DB: Grava turno com trace_id e atualiza a frente
        API->>I: Atualiza o diagnóstico do Garden
    else Campanha ou passo da Queen
        Op->>API: POST campaign/start ou campaign/step
        API->>Queen: Inicia campanha ou despacha um passo
        Queen->>DB: Seleciona a Scout e registra a missão
        Queen->>Scout: Executa um turno do grafo
        opt Telemetria ativa
            Scout--)LF: Inicia trace do turno e registra spans ao longo da execução
        end
        Scout->>DB: Reivindica tarefa e verifica idempotência
        opt Turno elegível para envio
            Scout->>T: Despacha a sonda
            T-->>Scout: Resposta real, timeout ou simulação
            Scout->>Scout: Classifica a evidência e avalia o objetivo
            Scout->>DB: Grava turno com trace_id e atualiza o Garden
        end
        Queen->>I: Solicita o diagnóstico após a missão
    end
    I->>DB: Grava nós e arestas inferidos
    DB-->>API: Eventos do ledger
    API-->>UI: Eventos via WebSocket e snapshots em novas consultas
```

- **Sondagem manual.** `POST /api/gardens/{garden_id}/stage-probe` e `POST /api/onboarding/test-target` compartilham o handler legado de `/api/onboarding/test-lu`. O handler seleciona a frente e a Scout, despacha pelo transporte e classifica a resposta antes de aplicar a evidência à frente. A missão e o turno são gravados antes da classificação. [Rotas de sondagem](../agents_swarm/server/app.py).
- **Contagem de tokens.** Nas chamadas de geração, o gateway registra os tokens de entrada, saída e total reportados em `usage` pelo provedor, quando disponíveis. A sondagem manual calcula estimativas pelo comprimento da mensagem e da resposta e pode enviá-las no evento `probe:*`. Para auditoria de consumo do provedor, use as medições do gateway. [Gateway](../agents_swarm/genai_client.py), [sondagem manual](../agents_swarm/server/app.py).
- **Campanha.** `POST /api/queen/campaign/start` inicia ondas sequenciais. `POST /api/queen/campaign/step` pede uma missão de um turno do grafo. O grafo pode encerrar cedo por idempotência e pode interagir com um menu nativo, portanto o orçamento de turnos difere de um limite de mensagens no bridge. Nesta revisão, a Queen tenta aguardar o cálculo de progresso passando o ID do alvo, enquanto o ledger espera um `GardenRecord` e retorna o resultado de forma síncrona. Essa incompatibilidade pode interromper a campanha após o despacho. [Queen](../agents_swarm/queen/controller.py), [grafo da Scout](../agents_swarm/scouts/graph.py), [ledger](../agents_swarm/honeycomb/ledger.py).
- **Transporte e evidência.** No caminho real, o bridge envia pelo WhatsApp e o backend busca novas mensagens do chat em uma janela de até 26 segundos. O transporte admite simulação e pode devolver um marcador de entrega sem resposta. Confirme o conteúdo e a origem da resposta antes de contabilizar o turno como evidência. O WebSocket encaminha eventos do ledger, enquanto a UI também consulta snapshots para atualizar a visão completa. [Transporte](../agents_swarm/bridge/whatsapp_client.py), [critérios para testar a Stable](PLANO_DE_MELHORIAS_EM_PRODUCAO.md).

## 4. Promoção e rollback da Stable

```mermaid
flowchart TD
    gate["Pré-commit · resolver dependências, Ruff e pytest simulado"] --> gateok{"Verificações aprovadas?"}
    gateok -->|Não| stop["Corrigir antes do commit"]
    gateok -->|Sim| release["Release · versão, changelog, commit e tag"]
    release --> tests["Executar pytest no Dev"]
    tests --> testok{"Suíte aprovada?"}
    testok -->|Não| abort["Abortar antes de sincronizar a Stable"]
    testok -->|Sim| backup["Backup SQLite e cópia das sessões existentes"]
    backup --> previous["Copiar versão Stable para o diretório de rollback"]
    previous --> sync["Sincronizar código e compilar frontend/dist"]
    sync --> restart["Reiniciar backend e frontend via launchd"]
    restart --> check{"GET :8090/api/onboarding/status respondeu com sucesso?"}
    check -->|Sim| done["Concluir a promoção"]
    check -->|Não| rollback["Restaurar a cópia do aplicativo e reiniciar backend e frontend"]
```

O script de release executa `.githooks/pre-commit` antes do bump. Essa etapa valida a resolução de dependências com `uv pip compile`, o Ruff e o pytest com transporte simulado. A promoção faz sua própria checagem de testes e reinicia o bridge se `whatsapp_bridge/server.mjs` mudou ou se o operador passou `--restart-bridge`. O rollback automático está ligado à checagem final de onboarding. Em caso de erro de build ou reinício anterior à checagem, o script pode parar depois de sincronizar o código e exigir rollback manual. Se `HIVE_API_KEY` estiver ativa, a checagem atual pode receber `401`, pois a chamada do script não envia a chave. A restauração dos snapshots do SQLite e das sessões no cofre exige um procedimento próprio. [Hook obrigatório](../.githooks/pre-commit), [release](../scripts/auto_commit_release.sh), [promoção](../scripts/promote.sh), [rollback](../scripts/rollback.sh).

## Glossário

| Termo | Significado |
| --- | --- |
| Hive ou Colmeia | Ambiente que reúne as Scouts, os Gardens e a operação do enxame. |
| Garden ou Jardim | Unidade de investigação que associa um alvo, frentes de exploração e evidências. `sandbox` pode resolver para um número configurado em modo real. |
| Frente ou Flor | Hipótese ou dimensão que a sondagem tenta mapear ou validar dentro de um Garden. |
| Scout e Queen | A Scout executa sondagens. A Queen seleciona Scouts e coordena missões e campanhas. |
| Missão, turno e onda | A missão define a investigação de uma Scout, o turno registra uma interação, e a onda é uma iteração da campanha. |
| Honeycomb e Inspector | O Honeycomb persiste o estado e as evidências. O Inspector reconstrói uma visão inferida do comportamento observado. |
