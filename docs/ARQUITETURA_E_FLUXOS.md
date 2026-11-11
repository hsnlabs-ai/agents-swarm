# Arquitetura e fluxos do Agents Swarm

Referência da linha Alpha `2.15.2`, baseada na integração do `main` `471ce5a` (`2.15.1`). O Agents Swarm organiza sondagens de agentes conversacionais por **Garden**. Cada Garden associa um alvo a frentes de investigação, chamadas de **Flores** na interface. A **Queen** coordena missões e campanhas, as **Scouts** executam sondagens e o **Inspector** infere um grafo do alvo a partir dos turnos observados.

## 1. Topologia e fronteiras

```mermaid
flowchart LR
    operator["Operador local"]
    whatsapp["Alvo no WhatsApp"]
    model["Provedor de LLM"]

    subgraph stable["Stable macOS · LaunchAgents"]
        ui["React e Vite preview · :5173"]
        api["FastAPI · :8090"]
        queen["Queen"]
        scout["Scout · LangGraph"]
        inspector["Inspector"]
        transport["Transporte híbrido"]
        bridge["Bridge Baileys · :3001"]
        sim["Simulador local"]
    end

    subgraph vault["Cofre · ~/.agents-swarm"]
        config[".env"]
        db[("Honeycomb · SQLite WAL")]
        sessions[("Credenciais de sessões")]
    end

    subgraph dev["Desenvolvimento"]
        devui["Vite · :5174"]
        devapi["FastAPI · :8091"]
        devdb[("SQLite Dev")]
    end

    lf["Langfuse opcional · :3030"]
    operator --> ui
    ui <-->|"REST e WebSocket"| api
    api --> queen --> scout
    api -->|Manual| transport
    scout --> transport
    scout -->|"Gateway LLM"| model
    transport --> sim
    transport --> bridge <--> whatsapp
    bridge <--> sessions
    api --> inspector <--> db
    api <--> db
    scout --> db
    config --> api
    api -.->|Telemetria| lf
    scout -.->|Telemetria| lf
    devui <--> devapi <--> devdb
    devapi -.->|Bridge compartilhado| bridge
    config -.-> devapi
```

| Ambiente | Papel e estado |
| --- | --- |
| Stable macOS | O aplicativo Alpha abre a SPA em `:5173`. O Vite encaminha `/api`, `/ws/hive`, `/studio` e `/assets` ao FastAPI. Os LaunchAgents usam código em `~/Apps/agents-swarm-stable`. O banco, a configuração e as sessões ficam no cofre externo. |
| Dev | O launcher usa `:5174` e `:8091` com um banco próprio. Ele aponta para o bridge `:3001` e para o `.env` do cofre. Ensaios que exigem isolamento de envio precisam de configuração e bridge próprios ou transporte simulado. |
| Docker Compose principal | O FastAPI serve a SPA e a API em `:8090`, com bridge em `:3001` e volumes próprios. O build usa o lockfile do frontend e instala as dependências Python a partir de `uv.lock`. A imagem inclui o changelog usado pelo painel **What’s New**. |
| Studio e Langfuse | O Studio pode abrir o daemon local em `:2024` e usa transporte simulado. O Langfuse tem Compose separado, publica `:3030` e usa PostgreSQL para telemetria. |

A topologia do piloto é a Stable local. Na revisão de `2.12.0-alpha.3`, um container de `2.0.0-alpha.4` respondia em `:8090`. Essa observação registra o ambiente daquela revisão. [Proxy Vite](../frontend/vite.config.ts), [launcher Dev](../scripts/start_dev.sh), [Compose principal](../docker-compose.yml), [Dockerfile](../Dockerfile), [entrada do Studio](../agents_swarm/scouts/studio_entry.py), [Compose do Langfuse](../docker-compose.langfuse.yml).

## 2. Inicialização, configuração e pareamento

```mermaid
sequenceDiagram
    actor Op as Operador
    participant UI as Interface
    participant API as FastAPI
    participant DB as Honeycomb
    participant Bridge as Bridge Baileys
    participant WA as WhatsApp

    API->>DB: Inicializa o esquema e restaura configurações salvas
    opt Standalone detecta sinais de calibração legada
        API->>DB: Executa reset e recria o Garden base
    end
    API->>Bridge: Reconcilia o estado quando aplicável
    Bridge->>WA: Tenta restaurar as sessões salvas no boot
    UI->>API: Abre /ws/hive
    API-->>UI: SNAPSHOT_SYNC e eventos do ledger
    UI->>API: GET /api/v1/system/preflight
    API-->>UI: Resultado individual dos checks
    UI->>API: GET /api/v1/system/version
    API-->>UI: Versão em execução e estado de atualização
    opt Operador consulta Updates
        UI->>API: POST /api/v1/system/update/check
        API-->>UI: Estado da consulta
        Note over Op,UI: Com atualização disponível, a interface simula progresso e oferece Restart
        UI->>API: GET /api/v1/system/whats-new após recarregar
        API-->>UI: Notas da versão a partir do changelog
    end
    opt Pareamento de uma Scout pelo operador
        Op->>UI: Solicita conexão da Scout
        UI->>API: POST de conexão da Scout
        API->>Bridge: Resolve a sessão e inicia o pareamento
        Bridge-->>API: QR ou estado da sessão
        API-->>UI: QR da sessão a parear
        Op->>WA: Escaneia o QR em Linked Devices
        WA-->>Bridge: Confirma conexão e atualiza credenciais
        UI->>API: Consulta o estado da Scout
        API->>DB: Reconcilia Scout e sessão
    end
```

- **Configuração efetiva.** O backend carrega o ambiente do processo e o arquivo apontado por `HIVE_ENV_FILE`, cujo padrão é `.env`. Depois restaura campos de `hive_config.settings_json`, como provedor, modelo, bridge e destino. A reconciliação de uma sessão conectada também pode alterar o modo de transporte em memória. Conferir o estado efetivo é parte da verificação de cada ambiente. [Configuração](../agents_swarm/config.py), [inicialização e settings](../agents_swarm/server/app.py).
- **Estado no boot.** No servidor standalone, os critérios atuais de calibração incluem contagem acima de dez Scouts e marcas legadas em personas ou turnos. Ao acioná-los, o reset apaga tabelas de Gardens, missões, turnos e outros registros, antes de recriar o estado base. O procedimento precisa ser corrigido antes de carregar dados persistidos do piloto. [Inicialização](../agents_swarm/server/app.py), [reset do Honeycomb](../agents_swarm/honeycomb/ledger.py).
- **Diagnostics.** O painel consulta SQLite, presença de credenciais, Docker, Langfuse e bridge. `healthy` depende de erro crítico no banco. A sessão dedicada, a chamada ao provedor e a recepção de traces precisam de evidências próprias. Ações como iniciar o Langfuse usam uma rota administrativa separada. [Preflight](../agents_swarm/preflight.py), [onboarding](../SETUP_ONBOARDING_GUIDE.md).
- **Versão e novidades.** A consulta de atualização usa o estado local do Git ou o sinalizador no cofre, com opção de simulação. O botão **Restart** recarrega a página e abre **What’s New**. O backend lê o `CHANGELOG.md` na raiz da aplicação e usa notas padrão quando a leitura falha. O deploy segue a promoção descrita na seção 4. [Consulta e changelog](../agents_swarm/server/whats_new.py), [Updates](../frontend/src/components/SidebarUpdatesButton.tsx).

## 3. Sondagem e evidência persistida

```mermaid
sequenceDiagram
    actor Op as Operador
    participant API as FastAPI
    participant Run as Handler manual ou Scout
    participant T as Transporte
    participant DB as Honeycomb
    participant I as Inspector
    participant UI as Interface

    Op->>API: Solicita sondagem ou campanha
    alt Sondagem manual
        API->>Run: Resolve Garden, frente, Scout e tarefa
    else Campanha
        API->>Run: Queen cria missão e executa turno LangGraph
    end
    Run->>T: Tenta despachar a sondagem
    alt Caminho real
        T-->>Run: Resposta do chat ou marcador de espera
    else Caminho simulado
        T-->>Run: Resposta gerada localmente
    end
    Run->>DB: Persiste o turno e atualiza a evidência da frente
    Note over Run,DB: O turno pode guardar trace_id e trace_url
    Run->>I: Solicita diagnóstico a partir dos turnos
    I->>DB: Grava nós e arestas inferidos
    DB-->>API: Publica eventos e disponibiliza snapshot
    API-->>UI: Entrega eventos e consultas de estado
```

- **Entradas.** A sondagem manual usa `POST /api/gardens/{garden_id}/stage-probe` ou os aliases de onboarding. A Queen usa `campaign/start` ou `campaign/step` e delega ao LangGraph. A seleção manual atual pode recorrer a outra Scout ou sessão e admitir fallback simulado. Em modo real, um alias como `sandbox` pode resolver para o número configurado. [Rotas](../agents_swarm/server/app.py), [Queen](../agents_swarm/queen/controller.py), [transporte](../agents_swarm/bridge/whatsapp_client.py).
- **Resposta.** O caminho real envia pelo bridge e procura respostas novas do chat, com janela nominal de 26 segundos. Marcadores de entrega ou espera podem chegar ao ledger sem resposta do alvo. O Inspector usa os turnos para inferir estados. A comprovação de entrega para o piloto exige correlação com o bridge e com a resposta do alvo controlado. [Transporte](../agents_swarm/bridge/whatsapp_client.py), [Inspector](../agents_swarm/inspector/analyzer.py).
- **Traces.** Quando ativa, a telemetria tenta enviar dados sem interromper o fluxo em caso de falha. O gateway registra tokens reportados pelo provedor quando disponíveis. A sondagem manual estima tokens pelo comprimento das mensagens. Um `trace_id` ou link persistido pode existir mesmo sem ingestão. O código marca traces como públicos e pode incluir prompts e respostas. [Gateway](../agents_swarm/genai_client.py), [telemetria](../agents_swarm/observability.py).
- **Acesso.** `HIVE_API_KEY` protege as rotas HTTP sob `/api/` quando configurada, com exceções para saúde e versão. O WebSocket atual aceita a conexão e envia o snapshot sem validar a chave ou a origem. O bridge aplica sua própria chave opcional após as rotas públicas de painel e saúde. A rota de saúde do bridge pode incluir números e QR de sessões. O plano trata a divergência da política de segurança e o acesso às ações administrativas como pré-requisitos do piloto. [FastAPI](../agents_swarm/server/app.py), [bridge](../whatsapp_bridge/server.mjs), [política de segurança](../SECURITY.md), [plano pré-produção](PLANO_DE_MELHORIAS_EM_PRODUCAO.md).

## 4. Promoção e recuperação atuais

```mermaid
flowchart TD
    gate["Release · dependências, Ruff e pytest"] --> release["Sincronizar versão, changelog, commit e tag"]
    release --> tests{"Pytest no Dev passou?"}
    tests -->|Não| stop["Abortar a promoção"]
    tests -->|Sim| backup["Salvar SQLite, sessões e cópia da versão anterior"]
    backup --> sync["Sincronizar arquivos na Stable"]
    sync --> build["Compilar frontend e reiniciar serviços"]
    build --> check{"Onboarding retorna sucesso HTTP?"}
    build -->|Falha antes da checagem| manual["Operador avalia rollback de código"]
    check -->|Sim| up["Promoção aceita pelo script"]
    check -->|Não| rollback["Restaurar código e reiniciar backend e frontend"]
    backup -.-> restore["Recuperação do cofre em procedimento separado"]
```

A promoção atual sincroniza os arquivos antes do build. Ela reinicia o bridge quando detecta alteração em `server.mjs` ou recebe `--restart-bridge`. O rollback automático é acionado pela falha na checagem final de onboarding, que pode retornar `401` com `HIVE_API_KEY` ativa. A cópia de rollback restaura os arquivos do aplicativo e reinicia backend e frontend. A recuperação do SQLite e das sessões exige um ensaio separado, pois o cofre fica fora da árvore de código. [Hook de release](../.githooks/pre-commit), [promoção](../scripts/promote.sh), [rollback](../scripts/rollback.sh), [guia macOS](MACOS_24x7_OPERATIONS_GUIDE.md).
