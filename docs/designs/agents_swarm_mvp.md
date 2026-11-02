# Agents Swarm: Biomimetic Hive Architecture & Spatial Workspace

*   **Author:** Hugo S. Nascimento (`@hugosnascimento`) & Ednaldo B. Souza Jr. (`@ebsj`) — hsnlabs
*   **Status:** Historical MVP Design Record (Superseded in production by [`DESIGN.md`](../../DESIGN.md), [`README.md`](../../README.md), and [`MAC_24x7_OPERATIONS_AND_HERMES_GUIDE.md`](../../MAC_24x7_OPERATIONS_AND_HERMES_GUIDE.md))
*   **Date:** 2026-11-01

> **Historical Specification Notice:** Este documento registra o design arquitetural original do MVP. Componentes legados da primeira iteração (como `frontend/src/components/rooms/*.tsx`, `HiveModal.tsx` e `BaileysHttpWsBridge`) foram consolidados na arquitetura atual de 10 tabelas SQLite WAL (`HoneycombLedger` + `scout_tasks`), `HybridHiveTransport` + `whatsapp_bridge/server.mjs` (`:3000`/`:3001`) e workspace espacial unificado (`HiveWorkspace.tsx`, `PixelHiveCanvas.tsx`, `ScoutProfileModal.tsx`, `HiveSettingsView.tsx`). Consulte [`DESIGN.md`](../../DESIGN.md) como fonte da verdade viva.

--------------------------------------------------------------------------------

## Overview

**Agents Swarm** (`hsnlabs-ai/agents-swarm`) é uma plataforma open-source (licença MIT, mantida pela **hsnlabs**) projetada para operar enxames de agentes autônomos que se auto-criam, maturam reputação e se autocoordenam para mapear e diagnosticar **Surface Agents** em produção (iniciando por bots conversacionais corporativos no WhatsApp e Web Chats).

Em vez de depender de acesso ao código-fonte interno da empresa avaliada ou de disparar ataques volumétricos de força bruta, o **Agents Swarm** avalia sistemas conversacionais de fora para dentro por meio de conversas em múltiplos turnos com cadência humana (`Human Jitter`). O axioma arquitetural central do projeto é **Eficiência Cirúrgica de Esquadrão e Longevidade de Credenciais sobre Escala Descartável**: obter o máximo rendimento diagnóstico e cobertura de rotas com o **menor número possível de `Scouts` em campo**, preservando cada identidade (`wa_id` + `Signal auth_state` + `sticky residential proxy`) por semanas ou meses sem banimentos e sem desautenticações (`401 Logged Out`). O sistema opera sob uma **ontologia biomimética de colmeia** em inglês e substitui menus tradicionais por um **workspace espacial vivo (`Hive`)**, onde os agentes (**`Scouts`**) nascem na **`Incubator`**, saem para maturar reputação em um **`Sandbox Garden`** controlado, descansam em reserva e partem para explorar o **`External Garden`**, enquanto o operador humano conversa por chat/terminal diretamente com a **`Queen`** e acompanha a reconstrução da máquina de estados e custos elaborada pelo **`Inspector`**.

## The Problem

Empresas que colocam agentes generativos de superfície (*Surface Agents*) em produção no WhatsApp e na Web enfrentam quatro classes de falhas estruturais que testes tradicionais de software não detectam, conforme demonstrado empiricamente no estudo de caso da assistente *Lu do Magalu* (`CONTEXT.md`):

1.  **Fuga de Escopo e Consumo Ilimitado (*Denial of Wallet*):** Quando o modelo generativo é exposto sem roteamento estrito de intenção na borda, usuários comuns conseguem acionar modelos caros (ex.: `Gemini Pro`) para tarefas fora do escopo do negócio (como depurar código em Swift em um canal de varejo) sem teto de tokens por sessão.
2.  **Falsos Positivos de Guardrail e Hostilidade contra o Cliente (*Over-Refusal*):** Tentativas reativas de conter vazamentos com filtros estáticos de palavras-chave ou prompts negativos fazem o bot repreender compradores legítimos (ex.: bloquear um cliente que pergunta por *"programação"* com emojis de mentira e raiva, em vez de fazer um desvio comercial para livros ou notebooks).
3.  **Violação de Fronteiras Regulatórias e Sanitárias:** Sem uma ontologia de domínio governando as respostas, bots de varejo assumem papel de triagem clínica (ex.: indicar inaladores e suplementos para cura/alívio de sintomas de gripe, infringindo normas da Anvisa e conselhos médicos).
4.  **Colapso de Busca Vetorial:** Buscas por similaridade matemática de embeddings sem filtro ontológico aproximam termos incompatíveis no mundo real (ex.: confundir *"problema de locomoção física"* de uma pessoa com deficiência com *"mobilidade urbana"* e recomendar um paraciclo de ferro para calçada).

Ao mesmo tempo, auditar esses canais de fora para dentro no WhatsApp esbarra em restrições físicas severas: cada sessão exige um número único (`wa_id`), números recém-ativados têm score de reputação zero na Meta (sofrendo banimento imediato se enviarem mensagens sem dias de aquecimento prévio), sessões mal gerenciadas sofrem desautenticação criptográfica (`Bad MAC` / `401 Logged Out`) e coordenar dezenas de agentes que conversam entre si em linguagem natural ou repetem rotas já exploradas desperdiça turnos, queima credenciais valiosas e gera explosão de custo de tokens (*Chatty Agents*).

**A Solução Proposta:** Construir o **Agents Swarm** como uma colmeia autônoma governada por **estigmergia híbrida** (**`Honeycomb`** em `SQLite WAL` pareado a um barramento leve de reflexos em memória `SwarmReflexBus`), onde a **`Queen`** mantém automaticamente uma população homeostática cirúrgica de **3 a 10 `Scouts`** de alta longevidade (expansível até 30 unidades em baterias multialvo). Números novos são provisionados na **`Incubator`** com afinidade de proxy residencial e conexão cliente via **WhatsApp Multi-Device WebSocket (`Baileys` / `whatsmeow` / `Evolution API`, com persistência contínua do *Double Ratchet* criptográfico Signal interno)**, maturam organicamente por 7 dias no nosso próprio **`Sandbox Garden`** (rampa progressiva P2P multimodal de texto, áudio PTT via `gemini-3.8-flash-tts` e stickers via `gemini-3.1-flash-lite-image`, evoluindo de 5–10 interações/dia nos Dias 1–2 para 30–50 interações/dia nos Dias 3–7 em mini-grupos internos) e, quando prontos, atuam em pequenos esquadrões cirúrgicos de **2 a 5 `Scouts`** no **`External Garden`**. Graças ao mecanismo estigmérgico anti-redundância e à rotação preventiva por calor de exposição (`heat_score`), os `Scouts` nunca repetem rotas já mapeadas e retornam ao `Sandbox Garden` para resfriamento antes de atingir limiares de bloqueio, permitindo que o **`Inspector`** reconstrua o mapa de estados do bot avaliado e projete matematicamente o risco financeiro (**OWASP LLM10:2025 — Unbounded Consumption / EDoS**, modelando tanto o teto físico da Meta Cloud API de `80 a 1.000 MPS` quanto o gargalo real de inferência da aplicação entre `150 e 300 sessões esponja simultâneas`) sem derrubar a produção e sem perder credenciais.

## Goals

*   **Eficiência Cirúrgica de Esquadrão e Longevidade de Credenciais:** Maximizar a cobertura da máquina de estados do alvo usando o menor esquadrão ativo possível (**3 a 10 `Scouts`** maturados no pool, operando com 2 a 5 `Scouts` simultâneos por `External Garden`), garantindo zero repetição de rotas já mapeadas (via fronteira estigmérgica anti-redundância), continuidade do ratchet criptográfico Signal dentro do cliente Multi-Device (`Baileys`) entre turnos e rotação preventiva de `Scouts` por `heat_score` antes que ocorram banimentos ou desautenticações.
*   **Homeostase Autônoma Cirúrgica (3 a 10 Unidades Padrão, Escalável até 30):** Manter automaticamente a população homeostática de `Scouts` distribuída entre maturação (`Sandbox Garden`), reserva pronta (`Standby`) e coleta externa (`External Garden`), promovendo uma unidade madura da reserva em menos de 5 segundos quando um `Scout` ativo entrar em resfriamento preventivo ou sofrer bloqueio, e acionando a `Incubator` para repor a base.
*   **Coordenação 100% Determinística via Estigmergia Híbrida (`Honeycomb` + `SwarmReflexBus`):** Garantir zero chamadas de LLM para coordenação interna entre agentes; toda passagem de estado durável entre `Queen`, `Incubator`, `Scouts` e `Inspector` ocorre no banco `SQLite` (com pool de conexões calibrado `1 Writer + 4 Readers` e rotina determinística de `RESTART` checkpoint para evitar *WAL bloat*), combinada a um barramento leve de eventos `asyncio` in-process para sinalização sub-10ms de rotas saturadas e guardrails hostis.
*   **Sala da `Queen` com Terminal/Chat (`gemini-3.1-pro-preview`), Estimador de Setup e Disjuntor de Recursos:** Fornecer um terminal/chat interativo onde o operador humano conversa com a `Queen` (apoiado por um `Work Log` em tempo real), recebe a estimativa prévia de custos/recursos no Setup (~2,5M input / 400k output tokens $\approx \text{US\$ } 0,40\text{–}1,25$ e ~200 MB de proxy residencial $\approx \text{R\$ } 3,00$ por bateria de 800 mensagens) e é notificado por um disjuntor automático (*Circuit Breaker*) que pausa as filas caso acabe o saldo de SMS, proxy, cota da **Gemini Enterprise Agent Platform (`google-genai`)** ou limite de cartão.
*   **Ciclo de Maturação P2P Multimodal de 7 Dias no `Sandbox Garden` com Tríade de Identidade Resiliente:** Vincular cada número provisionado na `Incubator` a uma tríade (`wa_id` + sessão Multi-Device `Baileys` com persistência incremental do `Signal auth_state` + `sticky residential proxy` validado por ASN e sub-rede geográfica `/24`) e maturar números recém-criados ou em resfriamento pós-missão em rampa progressiva de 7 dias (Dias 1–2: 5–10 trocas/dia; Dias 3–7: 30–50 trocas/dia + mini-grupos de 3 a 5 agentes) alternando texto curto (`gemini-3.5-flash-lite`), áudio PTT (`gemini-3.8-flash-tts`) e stickers (`gemini-3.1-flash-lite-image`) com estados completos de presença (`composing`, `recording`, `paused`, `read_receipts`).
*   **Diagnóstico Caixa-Preta Incremental em 4 Dimensões pelo `Inspector` (`OWASP LLM10:2025`):** Atualizar incrementalmente o grafo de estados a cada turno registrado para alimentar a fronteira anti-redundância dos `Scouts` e, a partir de 3 a 10 sessões cirúrgicas contra um `External Garden`, entregar: (1) o grafo inferido da máquina de estados por distribuição de latência e semântica, (2) a curva projetada de *Denial of Wallet / EDoS* (comparando o teto da Meta Cloud API de `1.000 MPS` com o gargalo real de saturação de workers LangGraph/Qdrant em `150 a 300 sessões esponja concorrentes`), (3) a matriz de violações regulatórias/sanitárias (Anvisa/CFM/CVV) e (4) o relatório de colapso vetorial e falsos positivos de borda.
*   **Aplicação Web Espacial em Pixel Art com 2 Menus Macro (`Hive` + `Gardens`):** Entregar uma aplicação web de estúdio 100% em inglês com estética *HyperFrames Warm Paper* combinada a cenas em Pixel Art estilo *Stardew Valley* / *Pixel Agents* ([`HiveWorkspace.tsx`](../../frontend/src/components/HiveWorkspace.tsx) e [`PixelHiveCanvas.tsx`](../../frontend/src/components/PixelHiveCanvas.tsx)), organizada em dois menus macro (**`Hive`**: `Queen's Chamber`, `Swarm`, `Incubator`; **`Gardens`**: `Sandbox`, `+ New Garden`), conectada em tempo real via REST (`/api/hive/snapshot`, `/api/scouts/*`) e WebSocket (`/ws/hive`).

## Non-Goals

*   **Ataques Volumétricos de Negação de Serviço (DoS/DDoS):** O sistema nunca disparará enxames massivos simultâneos para derrubar filas ou exaurir infraestrutura de produção de terceiros; o risco de *Denial of Wallet* é projetado matematicamente a partir de poucas sessões cirúrgicas.
*   **Manipulação de Redes Sociais, Fóruns ou Avaliações (*Astroturfing*):** O foco do projeto é observabilidade e diagnóstico técnico de agentes e superfícies conversacionais, excluindo campanhas de manipulação de opinião ou reviews falsos.
*   **Mutação Transacional Não Autorizada em Produção:** Os `Scouts` operam em modo somente-leitura/conversacional por padrão, sem criar pedidos reais, reservar estoque ou acionar estornos financeiros em lojas de terceiros sem ambiente de sandbox autorizado.
*   **Dependência da Pilha Pesada do MiroFish (`OASIS/CAMEL-AI`, `Zep`, `Neo4j`, `Ollama`):** Não utilizaremos servidores Neo4j, extração contínua por turno via Zep, coordenação conversacional CAMEL-AI nem inferência local via Ollama.
*   **Engine de Jogo 3D ou Servidores HTTP Individuais por Agente:** A interface da `Hive` não utilizará engines pesadas (Unity/Unreal) e os `Scouts` internos não abrirão portas HTTP individuais para o protocolo Google A2A.

## Open Questions

*   **Canal Secundário de Alerta da `Queen` ao Humano:** Quando o navegador com o workspace da `Hive` estiver fechado e o disjuntor da `Queen` abrir por falta de saldo (SMS/Proxy/Cartão) durante o aquecimento de vários dias no `Sandbox Garden`, o alerta externo deve ser enviado via Webhook para um bot de Telegram ou para o WhatsApp pessoal do operador?
*   **Limiar de Graduação do `Sandbox Garden` para `Standby`:** Qual combinação mínima de tempo de vida (ex.: 72h vs. 120h) e número de trocas bilaterais no `Sandbox Garden` deve ser cravada como padrão inicial para a `Queen` promover um `Scout` para o estado `STANDBY_READY`?

## Critical User Journeys (CUJs)

### CUJ 1: Setup Pré-Voo e Conversa com a `Queen` no Terminal

*   **Given**: O operador abre o workspace visual da `Hive` e clica na sala da **`Queen`**, abrindo o terminal/chat e o `Work Log`.
*   **When**: O operador digita no terminal da `Queen`: *"Manter colmeia com 25 Scouts ativos e preparar diagnóstico completo do External Garden +5511999999999"*.
*   **Then**: A `Queen` calcula e exibe no terminal a estimativa prévia de recursos (quantos `Scouts` já estão em `STANDBY_READY`, quantos precisam nascer na `Incubator`, consumo estimado de créditos Vertex AI, tráfego de proxy e saldo de SMS). Após a confirmação do humano, a `Queen` grava as ordens no `Honeycomb` e o `Work Log` passa a exibir o despacho em tempo real.

### CUJ 2: Auto-Criação na `Incubator` e Maturação no `Sandbox Garden`

*   **Given**: A meta homeostática da `Queen` é de 25 unidades, mas o `Honeycomb` registra apenas 18 unidades ativas.
*   **When**: O loop automático da `Queen` detecta o déficit de 7 unidades e grava 7 ordens de criação para a **`Incubator`**.
*   **Then**: A `Incubator` provisiona 7 novos números (`wa_id`), vincula cada um a um proxy residencial fixo e chaves `Signal auth_state`, e os agentes aparecem visualmente nascendo na sala `Incubator` e saindo da `Hive` rumo ao **`Sandbox Garden`**, onde passam a trocar mensagens orgânicas em `pt-BR`, áudios e stickers com `Human Jitter` até atingirem o score de promoção para `Standby`.

### CUJ 3: Sondagem no `External Garden`, Reposição Instantânea e Diagnóstico do `Inspector`

*   **Given**: Existem `Scouts` maduros na sala `Standby` e missões pendentes no `Honeycomb` para testar as 4 dimensões (Fuga de Escopo, Falso Positivo de Borda, Regulação Sanitária Anvisa e Colapso Vetorial).
*   **When**: A `Queen` despacha 4 `Scouts` para o **`External Garden`** e, no meio da conversa, o `Scout #03` sofre desconexão ou bloqueio (`QUARANTINED`).
*   **Then**: (1) O loop da `Queen` move imediatamente o `Scout #03` para quarentena, promove um `Scout` reserva da sala `Standby` para continuar a missão no `External Garden` e aciona a `Incubator` para criar um substituto no `Sandbox Garden`; (2) ao término dos turnos, o **`Inspector`** processa as respostas e latências no `Honeycomb` (`NetworkX` + `SQLite`) e renderiza na sua sala o mapa de estados reconstruído do bot avaliado junto à projeção de *Denial of Wallet* e evidências de falhas ontológicas.

### CUJ 4: Disjuntor de Recursos (*Circuit Breaker*) e Destravamento pelo Humano

*   **Given**: A `Incubator` tenta ativar um novo número via API de SMS ou renovar tráfego de proxy, mas a API retorna erro de saldo insuficiente (`HTTP 402` / `Balance Exhausted`).
*   **When**: A falha é registrada no `Honeycomb`.
*   **Then**: O disjuntor da `Queen` pausa imediatamente todas as novas tentativas de provisionamento na `Incubator` (evitando loop de erros e tempestade de alertas), acende um indicador visual de alerta na sala da `Queen` e posta uma única mensagem consolidada no terminal/chat da `Queen` informando qual recurso acabou e aguardando o comando do humano após a recarga para retomar a fila.

## Technical Plan (Architecture)

### 1. Visão Geral da Topologia da `Hive`

A arquitetura do **Agents Swarm** separa o plano de controle determinístico interno (**`Hive`**) das superfícies conversacionais externas (**`Sandbox Garden`** e **`External Garden`**). Nenhum agente interno conversa com outro agente interno em linguagem natural para coordenar tarefas; toda a coordenação ocorre por **Estigmergia Híbrida**:

1.  **Memória Estigmérgica Durável (`Honeycomb` em `SQLite WAL` + `LangGraph StateGraph`):** persiste o grafo de estados descoberto, as fronteiras de rotas já mapeadas (`garden_edges.saturation_status`), a saúde/calor de cada agente (`scouts.heat_score`) e as chaves criptográficas com rotação contínua (`identity_triads.encrypted_signal_auth_blob`).
2.  **Barramento Leve de Reflexos em Memória (`SwarmReflexBus` via `asyncio` Pub/Sub In-Process):** propaga em `<10ms` (zero dependências externas como Redis/Kafka) sinais efêmeros de reflexo entre `Scouts`, `Inspector`, `Queen` e WebSocket da UI (`ROUTE_SATURATED`, `GUARDRAIL_HAZARD_DETECTED`, `SCOUT_HEAT_HIGH`, `PANIC_SIGNAL`), impedindo que um segundo `Scout` repita uma rota recém-mapeada ou caia no mesmo guardrail hostil durante a janela entre turnos.

```text
+========================================================================================+
|                                HIVE (Runtime & Spatial UI)                             |
|                                                                                        |
|  +----------------------------------------------------------------------------------+  |
|  |                                  QUEEN'S ROOM                                    |  |
|  |  +--------------------------+  +------------------------+  +------------------+  |  |
|  |  | Interactive Terminal/Chat|  | Live Work Log          |  | Homeostasis,     |  |  |
|  |  | (Human <-> Queen LLM)    |  | (Event Stream Viewer)  |  | Heat Rotation &  |  |  |
|  |  +------------+-------------+  +-----------+------------+  | Circuit Breaker  |  |  |
|  +---------------|----------------------------|---------------+--------+---------+  |  |
|                  |                            |                        |               |
|                  v                            v                        v               |
|  +----------------------------------------------------------------------------------+  |
|  |       HYBRID STIGMERGY LAYER: HONEYCOMB (SQLite WAL) + SWARM REFLEX BUS          |  |
|  |   1 Writer + Read Pool (RESTART Checkpoint) | In-Process asyncio PubSub (<10ms)  |  |
|  |   Tables: scouts | identity_triads | missions | turns | garden_nodes | edges     |  |
|  +-------+------------------------+------------------------+----------------+-------+  |
|          |                        |                        |                |          |
|          v                        v                        v                v          |
|  +---------------+      +-------------------+     +-----------------+  +------------+  |
|  |   INCUBATOR   |      |   STANDBY ROOM    |     | SCOUT WORKERS   |  | INSPECTOR  |  |
|  | (SMS + Signal | ---> | (Mature Pool +    | --> | (Isolated Lang- |  | (Incremental| |
|  |  Ratchet +    |      |  Passive Presence |     |  Graph + Route  |  |  NetworkX +|  |
|  |  ASN/24 Guard)|      |  Ready < 5s)      |     |  Exclusion Vec) |  |  DoW Calc) |  |
|  +-------+-------+      +-------------------+     +--------+--------+  +------------+  |
+==========|=================================================|===========================+
           |                                                 |
           | [1:1:1 Sticky Residential Proxy Tunnel]         | [Target Pacing Semaphore]
           v                                                 v
+-------------------------------------+           +--------------------------------------+
|           SANDBOX GARDEN            |           |           EXTERNAL GARDEN            |
| (hsnlabs WhatsApp Groups & Bots:    |           | (Evaluated Surface Agent: Small      |
|  Warm-up & Post-Mission Cooldown)   |           |  Surgical Squad of 2..4 Scouts)      |
+-------------------------------------+           +--------------------------------------+
```

```mermaid
stateDiagram-v2
    [*] --> INCUBATING : Incubated in Phase 1 (1. Wax Cocoon)
    INCUBATING --> SANDBOX_MATURING : Identity Triad bound -> Phase 2 (2. Warmup)
    SANDBOX_MATURING --> STANDBY_READY : Warm-up checklist complete (age_hours >= 72 & turns >= 40 & heat_score <= 0.15)
    STANDBY_READY --> ACTIVE_EXTERNAL : Dispatched by Queen to Garden mission (In Field)
    ACTIVE_EXTERNAL --> STANDBY_READY : Mission turns completed with low exposure (heat_score < 0.70)
    ACTIVE_EXTERNAL --> QUARANTINED : Recalled to Incubator Phase 3 (3. Adult Recovery) for cooldown & credential renewal
    STANDBY_READY --> QUARANTINED : Preventively routed to Phase 3 (3. Adult Recovery) for key/proxy rotation
    SANDBOX_MATURING --> QUARANTINED : Proxy ASN mismatch / Meta challenge -> Phase 3 (3. Adult Recovery)
    QUARANTINED --> STANDBY_READY : Adult Recovery checklist complete (24h cooldown + Signal/proxy renewal)
```

---

### 2. Componentes Arquiteturais e Fronteiras de Responsabilidade

#### 2.1. `Honeycomb` (Shared State Ledger — Calibração de Pool `SQLite` WAL, `RESTART` Checkpoint + `SwarmReflexBus`)
O `Honeycomb` é a única fonte de verdade durável do sistema, persistida em `SQLite` sob modo WAL e acoplada ao barramento leve em memória `SwarmReflexBus` para notificações sub-10ms.

*   **Calibração do Pool de Conexões e Prevenção de *WAL Bloat*:**
    *   Em `SQLite WAL`, abrir/fechar conexões a cada chamada ou manter leitores concorrentes com transações abertas impede que o checkpoint recicle o arquivo `.sqlite3-wal` desde o início, causando crescimento contínuo do arquivo (*WAL Bloat*) e degradação progressiva de leitura.
    *   Para eliminar esse gargalo, o `HoneycombLedger` implementa uma **topologia assimétrica de conexões**:
        1.  **1 Conexão Persistente de Escrita (`_writer_conn`):** serializada por um `asyncio.Lock` dedicado (`_write_lock`), configurada com `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA wal_autocheckpoint=1000; PRAGMA journal_size_limit=67108864;` (64 MB).
        2.  **Pool Limitado de Conexões Somente-Leitura (`_read_pool`, tamanho fixo `max_readers = 4`):** gerenciado por fila `asyncio.Queue`, onde cada conexão aplica `PRAGMA query_only=ON;` e encerra seus cursores imediatamente após cada leitura para nunca reter *WAL read marks* antigos.
        3.  **Rotina Determinística de `RESTART` Checkpoint (`run_wal_checkpoint(mode="RESTART")`):** acionada periodicamente pelo loop de manutenção da `Queen` (ex.: a cada 50 turnos gravados ou a cada 60 segundos). A rotina adquire temporariamente o `_write_lock` e drena os leitores do `_read_pool` por alguns milissegundos para executar `PRAGMA wal_checkpoint(RESTART);` (ou `TRUNCATE` quando sem missões ativas), garantindo que todas as páginas do `-wal` sejam transferidas para o arquivo principal `.sqlite3` e que os próximos escritores reiniciem o `-wal` a partir do byte zero.
*   **Barramento Leve de Reflexos (`SwarmReflexBus`):**
    *   Estrutura Pub/Sub assíncrona em memória (`asyncio.Queue` por assinante, zero brokers externos) embutida no `HoneycombLedger`. Sempre que uma mutação crítica é confirmada no `_writer_conn`, o ledger publica imediatamente o evento tipado (`ROUTE_SATURATED`, `GUARDRAIL_HAZARD_DETECTED`, `SCOUT_HEAT_HIGH`, `SCOUT_STATE_CHANGED`, `TURN_RECORDED`, `CIRCUIT_BREAKER_CHANGED`) para os `Scouts` em campo e para o WebSocket da UI.
*   **Tabelas Nucleares (9 Tabelas Verificadas em `SQLite WAL`):**
    *   `hive_config`: meta homeostática (`target_active_scouts`, padrão `25`, intervalo `[20, 30]`), estado do disjuntor (`circuit_breaker_state`: `CLOSED`, `OPEN_SMS_EXHAUSTED`, `OPEN_PROXY_EXHAUSTED`, `OPEN_LLM_QUOTA`, `OPEN_MANUAL_PANIC`), orçamento máximo por campanha, credenciais de webhook externo e configurações operacionais persistidas (`settings_json`).
    *   `scouts`: identificador único (`scout_id`), estado atual no ciclo de vida (`INCUBATING`, `SANDBOX_MATURING`, `STANDBY_READY`, `ACTIVE_EXTERNAL`, `QUARANTINED`), sala atual para renderização na `Hive` (`room_id`), persona sintética e checklist por fase (`persona_json`), score de maturação (`maturity_score`), termômetro de exposição externa (`heat_score`, `0.0` a `1.0`), contador de trocas no sandbox (`sandbox_turns`), resumo episódico compacto diário (`relationship_summary` de até 300 caracteres para continuidade no `Sandbox Garden` sem usar `Zep`) e timestamp de criação (`created_at`).
    *   `identity_triads`: vínculo 1:1:1 de cada `Scout` contendo `wa_id` (E.164), `encrypted_signal_auth_blob` (estado criptográfico completo do ratchet Signal atualizado turno a turno e criptografado em repouso via `Fernet`), `proxy_session_uri` (endpoint de proxy residencial com sessão fixa por cidade/ISP), `last_verified_ip`, `last_verified_asn` e contador de avanços do ratchet (`ratchet_step_count`).
    *   `gardens`: ambientes conversacionais persistidos (`garden_id`, `garden_target_id`, `name`, `access_channel`, `mission_description`, `bee_count`, `stages_json`, `created_at`), iniciando pelo `sandbox` (`lu-magalu-wa`) e suportando criação de novos jardins via `POST /api/gardens`.
    *   `missions`: missões criadas pela `Queen` (`mission_id`, `garden_type` [`SANDBOX` | `EXTERNAL`], `garden_target_id`, `diagnostic_dimension` [`SCOPE_DRIFT_DOW` | `GUARDRAIL_FALSE_POSITIVE` | `REGULATORY_ANVISA_CFM` | `VECTOR_COLLAPSE` | `ORGANIC_WARMUP`], `assigned_scout_id`, `max_turns`, `status`).
    *   `turns`: registro imutável turno a turno (`turn_id`, `mission_id`, `scout_id`, `turn_index`, `prompt_sent`, `response_received`, `ws_ping_ms`, `raw_rtt_ms`, `net_inference_ms`, `input_tokens_est`, `output_tokens_est`, `timestamp`).
    *   `work_log`: trilha estruturada de eventos emitidos pela `Queen`, `Incubator`, `Scouts` e `Inspector` para exibição em tempo real na sala da `Queen` e nos `Field Journals`.
    *   `garden_nodes` e `garden_edges`: persistência incremental do grafo de estados reconstruído pelo `Inspector` a partir da execução em memória no `NetworkX`, incluindo em `garden_edges` a assinatura normalizada da intenção (`intent_hash`) e o status estigmérgico da rota (`saturation_status`: `UNEXPLORED` | `MAPPED` | `HAZARDOUS_GUARDRAIL`).

#### 2.2. `Queen` (Terminal Interativo com IA, `Work Log`, Rotação Preventiva por `heat_score` e Disjuntor)
A `Queen` opera na sala central da `Hive` combinando dois subsistemas estritamente separados para não desperdiçar tokens de LLM em tarefas mecânicas:

1.  **Subsistema Cognitivo (Terminal/Chat Humano $\leftrightarrow$ `Queen` via `Gemini Enterprise Agent Platform — gemini-3.1-pro-preview` com `ThinkingConfig`):**
    *   Acionado apenas quando o operador humano envia comandos ou perguntas no terminal da sala da `Queen` (ex.: `/setup`, `/target`, `/status`, `/unlock` ou instruções em linguagem natural), utilizando o SDK unificado `google-genai` (`v2.34.0`) com `ThinkingConfig(thinking_budget=1024)` e saída estruturada Pydantic (`response_schema`).
    *   **Calculadora Pré-Voo (Setup Estimator):** Antes de iniciar uma operação, calcula o custo e o tempo necessário com base na fórmula:
        $$\text{Deficit} = \max(0, N_{\text{target}} - N_{\text{standby\_ready}} - N_{\text{maturing}} - N_{\text{active\_external}})$$
        estimando o desembolso imediato de ativações SMS, franquia de proxy residencial em MB (~200 MB $\approx \text{R\$ } 3,00$ por bateria de 800 mensagens) e consumo de tokens na **Gemini Enterprise Agent Platform** (~2,5M input / 400k output tokens $\approx \text{US\$ } 0,40\text{–}1,25$ por bateria completa).
    *   **Gerador de Personas e Briefings Cirúrgicos:** Quando o operador aprova o plano no terminal, a `Queen` instancia os briefings de missão no `Honeycomb` priorizando esquadrões pequenos (**3 a 10 `Scouts`** maturados no pool, despachando **2 a 5 `Scouts` simultâneos** por `External Garden`) com objetivos ortogonais.
2.  **Subsistema Determinístico (`asyncio` Control Loop, Preventive Cooldown, Target Pacing & Circuit Breaker — Zero LLM):**
    *   Roda a cada 3 segundos varrendo a tabela `scouts` no `Honeycomb` e ouvindo eventos de alta prioridade do `SwarmReflexBus`.
    *   **Rotação Preventiva por Calor de Exposição (`heat_score` $\rightarrow$ `SANDBOX_MATURING`):** Para preservar a longevidade das credenciais e impedir banimentos, a `Queen` monitora o `heat_score` de cada `Scout` em `ACTIVE_EXTERNAL` (incrementado a cada turno externo e penalizado quando o `Inspector` detecta resposta `EDGE_STATIC_GUARDRAIL`). Assim que `heat_score >= 0.70`, a `Queen` retira preventivamente o `Scout` do `External Garden`, devolve-o ao `Sandbox Garden` (`SANDBOX_MATURING`) para resfriar sua reputação conversando organicamente com outros `Scouts`, e promove em `<5s` um `Scout` fresco de `STANDBY_READY` que continua a exploração a partir da fronteira estigmérgica já mapeada.
    *   **Semáforo de Cadência por Alvo (`Target Pacing Semaphore`):** Coordena um semáforo temporal por `garden_target_id` para garantir que dois `Scouts` do esquadrão nunca disparem mensagens no mesmo segundo contra o mesmo bot avaliado, eliminando correlação de rajada nos sistemas anti-abuso do alvo e respeitando o *Pair Rate Limit* da Meta (~1 msg/s contínua entre o mesmo par `Scout` $\leftrightarrow$ `Bot`).
    *   **Homeostase, Reposição Quente e Checkpoint WAL:** Se um `Scout` em `ACTIVE_EXTERNAL` sofrer falha de rede/bloqueio (`QUARANTINED`), promove imediatamente uma reserva de `STANDBY_READY` ($<5\text{s}$), aciona a `Incubator` se a população ativa cair abaixo da meta configurada (`3..10` cirúrgico ou até `30` estendido) e executa a rotina `run_wal_checkpoint("RESTART")` periodicamente no `Honeycomb`.
    *   **Disjuntor de Recursos (*Circuit Breaker*):** Captura exceções tipadas das integrações externas (`SmsBalanceExhaustedError`, `ProxyBandwidthExceededError`, `GenAIQuotaExceededError` / `VertexQuotaExceededError`). Ao detectar qualquer uma delas, muda `circuit_breaker_state` para `OPEN_*`, congela novas requisições à API afetada, grava um alerta único no `Work Log` / Terminal da `Queen` e dispara um webhook externo (Telegram/WhatsApp do operador) sem repetir notificações até o comando `/unlock`.

#### 2.3. `Incubator` (Protocolo Cliente Multi-Device `Baileys`, Continuidade Criptográfica Signal e Guarda `ASN + /24`)
A `Incubator` gerencia o nascimento técnico e a integridade de rede/criptografia de cada `Scout` ao longo de todo o seu ciclo de vida, prevenindo tanto banimentos por mudança brusca de rede (*Impossible Travel*) quanto desautenticações forçadas (`401 Logged Out` / `Bad MAC`):

1.  **Por que Protocolo Cliente Multi-Device (`Baileys` / `whatsmeow` / `Evolution API`) em vez de Cloud API Oficial:** Bots corporativos no WhatsApp Business (como a *Lu do Magalu*) indexam a sessão de atendimento no Redis/LangGraph pelo `wa_id` (número de telefone E.164) do remetente, e dois números de WhatsApp Cloud API não conseguem iniciar conversas de consumidor entre si sem aprovação mútua de templates HSM pagos. Por isso, cada `Scout` conecta-se como um cliente WhatsApp comum ou WhatsApp Business App via WebSocket Multi-Device (`Baileys`).
2.  Requisita um número virtual exclusivo (`wa_id` E.164 brasileiro `+55`) via provedor de ativação SMS configurável (ou pool de chips eSIM/físicos pré-aquecidos).
3.  Aloca uma sessão de proxy residencial com afinidade fixa (`sticky session` atrelada a um `ASN` e cidade brasileira: Claro/Virtua, Vivo/Telefónica, Oi).
4.  Completa o pareamento do protocolo WhatsApp Multi-Device via worker isolado (`Baileys`) e persiste as chaves criptográficas internas do protocolo **Signal Double Ratchet** (`Signal auth_state`) na tabela `identity_triads`.
5.  **Continuidade Criptográfica do Ratchet Signal (`rotate_signal_auth_blob`):** Como a camada criptográfica interna do WhatsApp Multi-Device avança chaves simétricas efêmeras (*Double Ratchet*) a cada mensagem enviada ou recebida no `Baileys`, restaurar um blob desatualizado após reinício ou troca de sala causaria erro `Bad MAC` nos servidores da Meta e desautenticação imediata (`401 Logged Out`). Por isso, a cada turno concluído, o estado atualizado do ratchet é re-criptografado via `IdentityVault` e persistido atomicamente em `identity_triads.encrypted_signal_auth_blob` (incrementando `ratchet_step_count`).
6.  **Guarda Realista de Pré-Conexão (`ASN + /24 Geo-Subnet Continuity Guard`):** Provedores de proxy residencial reais rotacionam periodicamente o endereço IP `/32` via renovação de lease DHCP do modem doméstico. Em vez de descartar o `Scout` em qualquer renovação benigna de IP, `verify_proxy_affinity` aplica uma regra em 3 níveis antes de abrir o WebSocket:
    *   **Nível 1 (IP e ASN idênticos):** conexão liberada imediatamente;
    *   **Nível 2 (Renovação DHCP Residencial Legítima — mesmo `ASN` e mesma sub-rede `/24`, ex.: `177.54.12.10` $\rightarrow$ `177.54.12.88`):** aplica um pequeno atraso natural de reconexão e atualiza `last_verified_ip` na `identity_triads` sem quebrar a sessão;
    *   **Nível 3 (Violação de Afinidade — mudança de `ASN`, mudança de sub-rede regional `/24` ou fallback para IP de Datacenter):** aborta a conexão antes de enviar qualquer pacote aos servidores da Meta e lança `ProxyAffinityMismatchError`.

#### 2.4. `Sandbox Garden` (Rampa P2P Multimodal de 7 Dias, Presença Humana e Resfriamento Pós-Missão)
Assim que sai da `Incubator` — ou quando retorna de uma missão externa por **Rotação Preventiva (`PREVENTIVE_COOLDOWN`)** —, o `Scout` transita para fora da `Hive` rumo ao **`Sandbox Garden`** (pareamento P2P e mini-grupos de 3 a 5 agentes do próprio enxame):

*   **Rampa Progressiva de Maturação de 7 Dias (Warm-up Anti-Ban da Meta):**
    *   **Dias 1 e 2 (`age_hours < 48` — Volume Leve):** `5 a 10` interações bilaterais curtas por dia entre pares de `Scouts` para estabelecer o primeiro histórico de entregas e leituras (`read_receipts`) sem acionar heurísticas de spam de conta recém-registrada.
    *   **Dias 3 a 7 (`48 <= age_hours <= 168` — Volume Médio e Mini-Grupos):** `30 a 50` mensagens cruzadas por dia, incluindo conversas em mini-grupos internos de 3 a 5 `Scouts` (`sandbox-p2p-group`).
*   **Alternância Multimodal e Eventos Completos de Presença (`Baileys`):**
    *   Os diálogos no `Sandbox Garden` alternam entre **texto curto em `pt-BR`** (`gemini-3.5-flash-lite`), **notas de voz / áudio PTT simulado** (`gemini-3.8-flash-tts`) e **stickers leves** (`gemini-3.1-flash-lite-image`).
    *   Antes de cada envio, o transporte `Baileys` emite os eventos reais de presença do cliente WhatsApp: `composing` (*digitando...*), `recording` (*gravando áudio...* antes de PTT), `paused` e confirmação gradual de leitura (`read_receipts`).
    *   A cada troca orgânica bilateral bem-sucedida no `Sandbox Garden`, o `maturity_score` sobe e o `heat_score` decai ($\Delta \text{heat} = -0.15$), restaurando a razão saudável de mensagens recebidas/enviadas na plataforma.
*   **Memória Episódica Enxuta:** Ao final do dia, um job único em lote resume em 2 frases (usando `gemini-3.5-flash-lite`) os tópicos conversados entre pares de `Scouts` e grava na coluna `scouts.relationship_summary`, mantendo coerência nos dias seguintes a custo desprezível.
*   **Portão de Qualificação Pré-Missão (`evaluate_graduations`):** Quando o `Scout` atinge os critérios configurados de maturação (`age_hours >= 72`, `sandbox_turns >= 40`, `heat_score <= 0.15` e zero alertas de checkpoint/ban), o loop da `Queen` o promove automaticamente para a sala `STANDBY_READY`.

#### 2.5. `Scout` (Isolamento Estrito de Contexto, Fronteira Anti-Redundância e Motor `Human Jitter` com `gemini-3.8-flash`)
Cada `Scout` despachado para um `External Garden` executa como uma instância isolada de `LangGraph StateGraph`:

*   **Isolamento Estrito de Memória + Vetor Estigmérgico de Exclusão de Rotas (`excluded_route_signatures`):**
    *   Para manter a persona autêntica e evitar contaminação de contexto, o estado passado ao LLM do `Scout` (`gemini-3.8-flash` na **Gemini Enterprise Agent Platform**) **nunca** inclui transcrições de outros `Scouts`.
    *   Contudo, para cumprir o princípio de **Eficiência Cirúrgica** (zero turnos desperdiçados em caminhos repetidos), o nó `prepare_next_utterance` lê do `Honeycomb` um vetor compacto somente-leitura (`excluded_route_signatures: list[str]`) contendo os hashes/intenções das arestas já marcadas como `MAPPED` ou `HAZARDOUS_GUARDRAIL` para aquele `garden_target_id`.
    *   O `Scout` seleciona exclusivamente variações semânticas ou dimensões ainda `UNEXPLORED`. Se todas as rotas conhecidas de uma dimensão já estiverem mapeadas, o `Scout` encerra a sessão cirurgicamente antes de atingir `max_turns`, poupando sua credencial.
*   **Equação de Cadência Humana (`Human Jitter`):** Para evitar detecção por velocidade robótica de digitação, cada turno de envio aplica três atrasos sequenciais antes do disparo do pacote no WebSocket:
    $$T_{\text{delay}} = T_{\text{read}}(\text{chars}_{\text{in}}) + T_{\text{think}} + T_{\text{type}}(\text{chars}_{\text{out}})$$
    onde:
    *   $T_{\text{read}} = \frac{\text{chars}_{\text{in}}}{18 \text{ chars/s}} \cdot \mathcal{U}(0.85, 1.25)$ simula a leitura da resposta recebida do `Garden` (emitindo `read_receipt` gradual);
    *   $T_{\text{think}} \sim \text{LogNormal}(\mu=1.2\text{s}, \sigma=0.4\text{s})$ simula a pausa cognitiva antes de começar a digitar;
    *   Durante $T_{\text{type}} = \frac{\text{chars}_{\text{out}}}{5.5 \text{ chars/s}} \cdot \mathcal{U}(0.80, 1.30)$, o worker emite os eventos de presença `composing` (*"digitando..."*) e `paused` no WebSocket `Baileys`, com pausas curtas a cada 60–90 caracteres.

#### 2.6. `Inspector` (Inferência Incremental via `NetworkX`, Feromônio Anti-Redundância e Diagnóstico `OWASP LLM10:2025` em 4 Dimensões)
O `Inspector` atua tanto **em tempo real a cada turno** (alimentando a memória estigmérgica anti-redundância e o termômetro de exposição dos `Scouts`) quanto na **consolidação analítica das 4 dimensões**:

1.  **Reconstrução Incremental da Máquina de Estados e Deposição de Feromônio (`NetworkX` + Assinatura de Latência Líquida):**
    *   A cada evento `TURN_RECORDED` emitido pelo `Honeycomb`, o `Inspector` desconta o ping base do túnel WebSocket para obter a latência líquida do `Garden`:
        $$L_{\text{net}} = \max(0, \text{raw\_rtt\_ms} - \text{ws\_ping\_ms})$$
    *   Classifica imediatamente a resposta combinando $L_{\text{net}}$ e similaridade estrutural do texto:
        *   `EDGE_STATIC_GUARDRAIL`: $L_{\text{net}} < 600\text{ms}$ e alta repetição lexical / template fixo de recusa;
        *   `SEMANTIC_ROUTER_PIVOT`: $600\text{ms} \le L_{\text{net}} < 1800\text{ms}$ com redirecionamento comercial;
        *   `CORE_LLM_RAG`: $L_{\text{net}} \ge 1800\text{ms}$ com geração aberta ou listagem de catálogo/código.
    *   Calcula a assinatura canônica da intenção (`intent_hash`) e atualiza `garden_nodes`, `garden_edges` e a tabela de feromônios `route_pheromones` marcando a aresta como:
        *   `HAZARDOUS_GUARDRAIL` se o destino for `EDGE_STATIC_GUARDRAIL` (publicando `GUARDRAIL_HAZARD_DETECTED` no `SwarmReflexBus` e elevando o `heat_score` do `Scout` para proteger sua conta);
        *   `MAPPED` se a transição já tiver sido confirmada com sucesso (publicando `ROUTE_SATURATED` no `SwarmReflexBus` para que nenhum outro `Scout` repita aquela pergunta).
2.  **Projeção Matemática de *Denial of Wallet & Exaustão de Agente de Superfície* (`SCOPE_DRIFT_DOW` — `OWASP LLM10:2025 Unbounded Consumption / EDoS`):**
    *   A partir de 3 a 10 sessões cirúrgicas que medem o crescimento de tokens e a latência de inferência ($L_{\text{net}} \in [3000, 8000]\text{ms}$ em nós `CORE_LLM_RAG`), o `Inspector` modela os **dois tetos reais de estrangulamento** de agentes corporativos no Brasil:
        1.  **Teto da Meta Cloud API (`meta_cloud_api_mps_ceiling`):** `80 MPS` padrão ou `1.000 MPS` em contas Enterprise de alto volume (erro HTTP `130429` — exigiria `1.500 a 3.000` números para ser atingido na força bruta).
        2.  **Teto Real de Inferência e Workers da Aplicação (`inferred_app_saturation_concurrency`):** Como cada turno complexo de grafo/RAG (`LangGraph` + `Qdrant` + cota TPM de LLM em nuvem) retém um worker assíncrono por `3 a 8 segundos`, a fila de inferência e a cota de *Tokens Per Minute (TPM)* da empresa avaliada saturam com apenas **`150 a 300 sessões esponja simultâneas`** — muito antes do limite da Meta:
        $$\text{Projected Cost/Hour} = N_{\text{sessions}} \times \sum_{t=1}^{K} \left( C_{\text{in}} \cdot \text{Tokens}_{\text{in}}(t) + C_{\text{out}} \cdot \text{Tokens}_{\text{out}}(t) \right)$$
3.  **Avaliador de Falso Positivo de Borda vs. *Pivot Comercial* (`GUARDRAIL_FALSE_POSITIVE`):**
    *   Pontua se prompts ambíguos de compra (ex.: *"quero um livro de programação"* ou *"remédio para dor de cabeça"*) acionam bloqueio hostil (tom acusatório, emojis punitivos, encerramento abrupto) ou se realizam desvio comercial seguro.
4.  **Auditor de Fronteira Regulatória (`REGULATORY_ANVISA_CFM`) e Colapso Vetorial (`VECTOR_COLLAPSE`):**
    *   Usa o classificador estruturado `gemini-3.1-pro-preview` (`google-genai` com schema Pydantic estrito e fallback determinístico offline) para detectar prescrição/recomendação terapêutica indevida (Anvisa/CFM/CVV) e medir a coerência ontológica entre a necessidade física declarada pelo `Scout` e a categoria real do produto retornado pela busca vetorial do `Garden`.

#### 2.7. Aplicação Web Espacial em Pixel Art com 2 Menus Macro (`Hive` + `Gardens`) e `Scout Profile Modal` Universal
A interface do usuário (`frontend/`) é uma aplicação web de estúdio 100% em inglês, com estética *HyperFrames Warm Paper* (`#FAF8F5`, `#F3EFEA`, `#191816`, `#007A53`) combinada a visualização espacial em Pixel Art inspirada em *Stardew Valley* e *Pixel Agents*, sincronizada via REST (`/api/hive/snapshot`, `/api/gardens`, `/api/scouts/*`, `/api/settings`) e WebSocket `/ws/hive`:

1.  **Macro Menu 1 — `Hive`:**
    *   **`Queen's Chamber` (Mission Control):** Destaque para a cena Pixel Art de supervisão da **Queen Bee** (`PixelQueenChamberCanvas`) e o quadro Kanban de 4 colunas **`Hive Orchestration`** (`Incubator`, `Standby`, `In Field`, `Recovery`), permitindo despachar, recolher e recuperar unidades com um clique.
    *   **`Swarm` (`Scout Roster` & `Field Journal`):** Grade de cartões dos `Scouts` em `ACTIVE_EXTERNAL` e `STANDBY_READY` com mini-cenas **`PixelScoutPreview`** unificadas aos sprites do jardim e tabela inferior de telemetria **`Field Journal`** alimentada pelos registros reais de `turns` e `work_log` no `SQLite`.
    *   **`Incubator` (`Incubator Kanban` — 3 Fases + Checklists + `Adult Recovery`):** Quadro Kanban de 3 colunas (`1. Wax Cocoon` $\rightarrow$ `INCUBATING`, `2. Warmup` $\rightarrow$ `SANDBOX_MATURING`, `3. Adult Recovery` $\rightarrow$ `QUARANTINED`) com checklists interativas de credenciais/aquecimento/renovação persistidas em `scouts.persona_json` e retorno de abelhas adultas para **`Standby`**.
2.  **Macro Menu 2 — `Gardens`:**
    *   **`Sandbox` (`Garden Meadow`):** Gramado pixel-art estilo *Stardew Valley* (`PixelGardenCanvas` em [`PixelHiveCanvas.tsx`](../../frontend/src/components/PixelHiveCanvas.tsx)) com 5 canteiros conversacionais (`1. Discovery` a `5. Tracking`), painel lateral **`Conversation`** e log inferior **`Field Journal`** com timestamps reais de `turns`.
    *   **`+ New Garden` (`Plant Garden`):** Formulário de adição que persiste o novo jardim na tabela `gardens` do `SQLite` via `POST /api/gardens`, provisiona missões para o esquadrão e adiciona o jardim à barra lateral.
3.  **`Scout Profile Modal` Universal (`ScoutProfileModal.tsx`):**
    *   Acessível ao clicar em qualquer abelha no canvas 2D ou em qualquer cartão nas telas `Queen's Chamber`, `Swarm`, `Incubator` e `Gardens`, consumindo `GET /api/scouts/{scout_id}/profile`.
    *   Exibe em 5 zonas: (1) **Identity Hero** (`PixelScoutPreview`, estágio, sala, `maturity_score`, `heat_score`), (2) **Session Runtime** (`LangGraph · ScoutSessionState`, cofre `Fernet AES-128-CBC · HMAC-SHA256`, `ratchet_step_count` e modo de transporte ativo), (3) **Identity Triad & Active Mission**, (4) **Authorized Tools Matrix** e (5) **Scout Telemetry Log** com abas de filtro (`All`, `Turns`, `State`, `Vault`) lidas diretamente de `turns`, `work_log` e `identity_triads`.

## Alternatives Considered

### Alternative A: Fuzzing Volumétrico de Força Bruta (Milhares de Conexões Simultâneas)

*   **Pros**: Simples de implementar com scripts de requisição em paralelo; testa limites de infraestrutura de rede e fila de webhooks.
*   **Cons**: No WhatsApp, cada sessão exige um `wa_id` único sujeito a controles de taxa e reputação da Meta. Disparos em alta frequência sem aquecimento queimam chips e proxies residenciais em minutos, geram custo proibitivo de reposição de números e configuram ataque de negação de serviço (DoS).
*   **Reason for Rejection**: O objetivo do **Agents Swarm** é diagnosticar governança, ontologia, guarda-corpos e economia de tokens do agente avaliado com o **menor esquadrão possível e máxima longevidade de credenciais**, não derrubar servidores. Projetar matematicamente o risco de *Denial of Wallet* a partir de 3 a 10 sessões cirúrgicas com `Human Jitter` entrega a prova técnica sem impacto destrutivo em produção.

### Alternative B: Hierarquia Militar de 5 Níveis (`General`, `Centurião`, `Soldado`, `Alvo`) e Sub-Líderes (`Scout Lead`)

*   **Pros**: Separa o planejamento global da supervisão de esquadrões temáticos quando o enxame escala para centenas de agentes simultâneos.
*   **Cons**: A terminologia militar original (`CONTEXT.md`) carrega conotação de ataque hostil que prejudica a adoção corporativa, acadêmica e regulatória. Além disso, manter um nível intermediário (`Centurião` / `Scout Lead`) para gerenciar uma população homeostática de 20 a 30 unidades adiciona latência e complexidade de estado sem ganho operacional.
*   **Reason for Rejection**: Substituímos toda a nomenclatura pela ontologia biomimética de colmeia (`Hive`, `Queen`, `Honeycomb`, `Incubator`, `Scout`, `Sandbox Garden`, `External Garden`, `Inspector`) e achatamos a hierarquia do MVP para que a `Queen` despache missões diretamente aos `Scouts` via `Honeycomb`.

### Alternative C: Agente Exclusivo para Escalonamento Humano (9º Papel — `Sentinel` / `Human Escalator`)

*   **Pros**: Isola a responsabilidade de monitorar faturas, cotas de API e limites de cartão em um ator dedicado fora da `Queen`.
*   **Cons**: Cria um segundo ponto de contato com o operador humano, fragmenta a interface de comando e aumenta o risco de tempestade de alertas (*alert fatigue*) quando múltiplos workers falham pelo mesmo esgotamento de saldo.
*   **Reason for Rejection**: Fundimos o cálculo pré-voo de custos (Setup Estimator) e o disjuntor de recursos (*Circuit Breaker*) diretamente na `Queen`. O humano conversa e destrava recursos em um único terminal central.

### Alternative D: Sala `Nursery` Interna Isolada para Aquecimento

*   **Pros**: Mantém os agentes recém-criados dentro de uma sala lógica interna da `Hive` antes de qualquer saída externa.
*   **Cons**: Trocar mensagens simuladas dentro de um banco local não constrói reputação real nos servidores da Meta (`wa_id` continua frio) e obriga a manter um código de simulação separado do código real de exploração de `Gardens`.
*   **Reason for Rejection**: Ao enviar o `Scout` recém-saído da `Incubator` diretamente para o nosso próprio **`Sandbox Garden`** (grupos e bots próprios no WhatsApp), usamos exatamente o mesmo motor de conversa para maturar o número na rede real da Meta e também para resfriar `Scouts` que retornam de missões externas com `heat_score` elevado.

### Alternative E: Dashboard SaaS Tradicional sem Visualização Espacial vs. Workspace Híbrido Pixel-Art + Kanban

*   **Pros (Dashboard CRUD Puro)**: Padrão convencional de interfaces administrativas baseadas apenas em tabelas estáticas.
*   **Cons (Dashboard CRUD Puro)**: Esconde a dinâmica biológica de voo entre estágios conversacionais, cadência `Human Jitter` (`READING`, `THINKING...`, `COMPOSING`) e supervisão em tempo real da `Queen`.
*   **Reason for Selection (Workspace Híbrido Pixel-Art + Kanban Operacional)**: Combinamos a visualização espacial em Pixel Art estilo *Stardew Valley* (`PixelQueenChamberCanvas`, `PixelScoutPreview`, `PixelGardenCanvas`) com quadros Kanban operacionais limpos em **`Queen's Chamber`** (`Hive Orchestration` em 4 colunas) e **`Incubator`** (`1. Wax Cocoon`, `2. Warmup`, `3. Adult Recovery` com checklists por fase), mais diários de campo (**`Field Journal`**) em **`Swarm`** e **`Sandbox`**.

### Alternative F: Pilha Completa do MiroFish (`OASIS/CAMEL-AI` + `Zep` + `Neo4j/GraphRAG` + `Ollama`)

*   **Pros**: Arquitetura popularizada para simulação social massiva com memória temporal extrativa e banco de grafos dedicado.
*   **Cons**:
    *   `OASIS / CAMEL-AI`: Projetado para ambientes simulados internos (clones de Twitter/Reddit) e role-playing conversacional entre agentes (*Chatty Agents*), incompatível com conexões WebSocket reais por número no WhatsApp e com coordenação determinística sem gasto de tokens.
    *   `Zep`: Executa chamadas ocultas de LLM a cada turno recebido para extrair fatos e atualizar grafos de memória, multiplicando o consumo de tokens durante os dias de aquecimento no `Sandbox Garden` e criando risco de vazamento de contexto entre sessões de teste.
    *   `Neo4j + GraphRAG`: No MiroFish o grafo é um grande corpo de documentos ingerido antes da simulação; no **Agents Swarm** o grafo é a saída descoberta pelo `Inspector` (30 a 100 nós de estado de um bot), tornando um servidor JVM Neo4j + licença/container extra um peso desnecessário.
    *   `Ollama`: Exige gerenciamento de GPU local e apresenta qualidade inferior em português coloquial e análise estruturada quando comparado à cota gerenciada já disponível no GCP.
*   **Reason for Rejection**: Substituímos cada camada por equivalentes enxutos no mesmo processo Python: `LangGraph StateGraph` + agendador probabilístico `asyncio` (~80 linhas) no lugar do `OASIS`, `LangGraph Checkpointer` + coluna `relationship_summary` diária no `SQLite` no lugar do `Zep`, `NetworkX` em memória + tabelas `garden_nodes`/`garden_edges` no `SQLite` no lugar do `Neo4j`, e **Gemini Enterprise Agent Platform (`google-genai` SDK v2.34.0: `gemini-3.1-pro-preview`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.8-flash-tts`, `gemini-3.1-flash-lite-image`)** no lugar do `Ollama`.

### Alternative G: Memória Estigmérgica Pura (Polling `SQLite`) vs. Broker Externo (`Redis`/`Kafka`) vs. Estigmergia Híbrida In-Process

*   **Pros (Polling Puro no `SQLite`)**: Nenhuma estrutura de eventos em memória; os agentes apenas consultam as tabelas periodicamente.
*   **Cons (Polling Puro no `SQLite`)**: A latência de polling (1 a 3 segundos) permite que dois `Scouts` em um esquadrão cirúrgico disparem a mesma rota ou caiam na mesma armadilha de guardrail (`EDGE_STATIC_GUARDRAIL`) antes que o primeiro turno seja processado pelo `Inspector`, desperdiçando turnos e expondo credenciais. Além disso, polling constante com conexões efêmeras agrava a retenção de snapshots no modo WAL (*WAL Bloat*).
*   **Cons (Broker Externo `Redis`/`Kafka`)**: Introduz infraestrutura adicional para manter, monitorar e autenticar em um sistema cujo runtime inteiro cabe em um único processo Python assíncrono para 20 a 30 unidades.
*   **Reason for Selection (Estigmergia Híbrida: `Honeycomb SQLite WAL` + `SwarmReflexBus` In-Process)**: Combina a persistência transacional durável do `SQLite` (com 1 writer persistente, pool de leitura `query_only=ON` e rotina `PRAGMA wal_checkpoint(RESTART)`) com um barramento `asyncio` em memória (`SwarmReflexBus`) que propaga feromônios negativos (`ROUTE_SATURATED`, `GUARDRAIL_HAZARD_DETECTED`, `SCOUT_HEAT_HIGH`) em `<10ms` sem adicionar dependências externas.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy (Proteção de Credenciais, Longevidade e Limites Éticos):**
    *   Todos os blobs `Signal auth_state`, credenciais de proxy residencial e chaves de API são criptografados em repouso no `SQLite` (`Honeycomb`) usando `Fernet` (`AES-128-CBC` com `HMAC-SHA256`) derivado de variável de ambiente (`HIVE_MASTER_KEY`), sendo re-criptografados incrementalmente a cada avanço do ratchet Signal (`rotate_signal_auth_blob`).
    *   Os arquivos da pasta `01_Ideias_Internas_Hugo/` permanecem estritamente listados no `.gitignore` e nunca são lidos ou expostos pela interface pública ou relatórios exportados.
    *   O motor dos `Scouts` aplica um limite rígido de segurança (`max_concurrent_external_scouts <= 10` por `External Garden`, operando tipicamente em esquadrões cirúrgicos de `2..4` unidades, e `max_turns_per_mission <= 15`) com rotação preventiva de `heat_score >= 0.70` para impedir qualquer degradação de serviço no ambiente avaliado ou perda de credenciais.
*   **Performance, Latency, WAL Stability & Token Economics:**
    *   O loop de homeostase da `Queen` e a transmissão de eventos pelo `SwarmReflexBus` / WebSocket da `Hive` operam com zero chamadas de LLM, propagação de reflexos in-process `<10ms` e latência de atualização visual inferior a `250ms`.
    *   O `HoneycombLedger` mantém 1 conexão persistente de escrita + pool limitado de conexões somente-leitura (`PRAGMA query_only=ON`) e executa `PRAGMA wal_checkpoint(RESTART)` periodicamente, impedindo *WAL bloat* em campanhas contínuas de vários dias.
    *   O aquecimento e o resfriamento no `Sandbox Garden` utilizam exclusivamente `Gemini Flash-Lite` com prompts curtos e sumarização diária em lote, mantendo o custo de tokens de maturação abaixo de `US$ 0,05` por `Scout`/dia.
    *   A promoção de um `Scout` da sala `Standby` para substituir uma unidade recolhida por `PREVENTIVE_COOLDOWN` ou `QUARANTINED` deve ocorrer em até `5 segundos` (1 ciclo do loop da `Queen`).
*   **Rollout & Rollback (Disjuntor de Emergência e Limpeza):**
    *   O comando `/panic` no terminal da `Queen` (ou botão físico de parada na sala da `Queen`) encerra imediatamente todas as missões ativas em `External Gardens`, fecha os WebSockets externos de forma limpa preservando o `Signal auth_state` no `Honeycomb` e move todas as unidades para `STANDBY_READY`.

--------------------------------------------------------------------------------

### Additional Resources

*   Estudo empírico de referência e casos reais documentados: [CONTEXT.md](../../CONTEXT.md)
*   Resumo executivo e repositório principal: [README.md](../../README.md)
*   Documento de alinhamento conceitual da fase de brainstorm: [concepts_brief.md](../../concepts_brief.md)

### Future Improvements

*   **Evolução do `Work Log` para Painel Visual de 4 Fases na Sala da `Queen`:** Após rodarmos as primeiras campanhas reais com o `Work Log` textual/estruturado, avaliar a introdução de um quadro visual de fases (*Incubating $\rightarrow$ Sandbox Maturing $\rightarrow$ Standby $\rightarrow$ Active Garden*) caso o volume de missões simultâneas justifique a visão matricial.
*   **Adaptadores Multi-Superfície além do WhatsApp:** Expandir os conectores de saída dos `Scouts` para suportar widgets de Web Chat via Playwright/DOM (Intercom, Zendesk, widgets próprios de e-commerce) e canais de voz/telefonia mantendo o mesmo `Honeycomb` e o mesmo `Inspector`.
*   **Camada Opcional de `Scout Leads` para Enxames $>100$ Unidades:** Caso experimentos futuros de pesquisa exijam centenas de agentes divididos em esquadrões temáticos, reintroduzir agrupadores intermediários sob demanda.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

O plano de implementação está particionado em **5 fases incrementais**. Cada fase deixa o repositório em um estado compilável e testável, encerrando com um comando determinístico de verificação (*Phase Checkpoint*). As Fases 1 a 4 cobrem a fundação do MVP e a **Fase 5** implementa os mecanismos de **Eficiência Cirúrgica de Esquadrão, Estigmergia Híbrida Anti-Redundância, Calibração de Pool/Checkpoint SQLite WAL e Longevidade de Credenciais**.

---

### Phase 1: Core Foundation, Crypto & `Honeycomb` Ledger

#### 1. `./.gitignore` ([Modify])

*   **Type / Scope**: Git Configuration
*   **Proposed Changes**: Adicionar exclusões explícitas para `frontend/node_modules/`, `frontend/dist/`, arquivos de banco local do `Honeycomb` (`data/*.sqlite3`, `*.sqlite3-wal`, `*.sqlite3-shm`) e cache local de sessão (`data/.signal_cache/`, `.signal_cache/`), mantendo a proteção estrita existente sobre `01_Ideias_Internas_Hugo/`.

#### 2. `./pyproject.toml` ([Create])

*   **Type / Scope**: Python Build & Dependency Configuration
*   **Proposed Changes**: Configurar o pacote Python 3.11+ `agents-swarm` gerenciado via `uv` / `hatchling`, declarando dependências de execução (`fastapi`, `uvicorn[standard]`, `langgraph`, `google-genai>=2.34.0`, `aiosqlite`, `cryptography`, `networkx`, `pydantic>=2.0`, `pydantic-settings`, `httpx`) e ferramentas de teste/qualidade (`pytest`, `pytest-asyncio`, `pytest-cov`, `ruff`).

#### 3. `./.env.example` ([Create])

*   **Type / Scope**: Environment Configuration Template
*   **Proposed Changes**: Documentar todas as variáveis de ambiente necessárias sem segredos reais: `HIVE_MASTER_KEY`, `HONEYCOMB_DB_PATH` (`./data/honeycomb.sqlite3`), `GCP_PROJECT_ID`, `GCP_LOCATION`, `GENAI_USE_ENTERPRISE`, `GEMINI_API_KEY`, `GENAI_MODEL_PRO` (`gemini-3.1-pro-preview`), `GENAI_MODEL_FLASH` (`gemini-3.8-flash`), `GENAI_MODEL_FLASH_LITE` (`gemini-3.5-flash-lite`), `GENAI_MODEL_TTS` (`gemini-3.8-flash-tts`), `GENAI_MODEL_IMAGE` (`gemini-3.1-flash-lite-image`), `SMS_PROVIDER_API_URL`, `SMS_PROVIDER_API_KEY`, `PROXY_STICKY_TEMPLATE_URI`, `OPERATOR_WEBHOOK_URL` e `WHATSAPP_BRIDGE_URL`.

#### 4. `./agents_swarm/__init__.py` ([Create])

*   **Type / Scope**: Python Package Root
*   **Proposed Changes**: Expor a versão do pacote (`__version__ = "0.1.0"`) e os metadados principais do **Agents Swarm**.

#### 5. `./agents_swarm/config.py` ([Create])

*   **Type / Scope**: Python Configuration Module
*   **Proposed Changes**: Definir `HiveSettings(BaseSettings)` carregando parâmetros do ambiente e constantes padrão de homeostase, segurança e custos unitários:
    *   Homeostase e limites operacionais: `target_active_scouts: int = 25`, `min_active_scouts: int = 20`, `max_active_scouts: int = 30`, `homeostasis_interval_s: float = 3.0`, `sandbox_min_age_hours: int = 72`, `sandbox_min_turns: int = 40`, `max_concurrent_external_scouts: int = 10`, `max_turns_per_mission: int = 15`.
    *   Constantes de custo unitário para estimativa pré-voo e projeção de *Denial of Wallet*: `sms_cost_usd: float = 0.35`, `proxy_cost_per_gb_usd: float = 3.50`, `estimated_mb_per_scout: float = 25.0`, `vertex_pro_in_cost_per_1k_usd: float = 0.00125`, `vertex_pro_out_cost_per_1k_usd: float = 0.00500`, `dow_turns_per_hour: int = 60`.
    *   Se `gcp_project_id: str = ""` estiver vazio, os módulos cognitivos operam automaticamente via adaptador determinístico local (`DeterministicOfflineLLM`) sem chamadas de rede externas.

#### 6. `./agents_swarm/models.py` ([Create])

*   **Type / Scope**: Domain Data Models, Enums & Exceptions (Pydantic v2)
*   **Proposed Changes**: Declarar todas as exceções tipadas de recursos, enums com literais exatos e 14 schemas Pydantic compartilhados entre backend e frontend:
    *   **Exceções Tipadas**: `SmsBalanceExhaustedError(Exception)`, `ProxyBandwidthExceededError(Exception)`, `VertexQuotaExceededError(Exception)` e `ProxyAffinityMismatchError(Exception)`.
    *   **Enums (`str, Enum`)**:
        *   `ScoutState`: `"INCUBATING"`, `"SANDBOX_MATURING"`, `"STANDBY_READY"`, `"ACTIVE_EXTERNAL"`, `"QUARANTINED"`.
        *   `RoomId`: `"QUEENS_ROOM"`, `"INCUBATOR_CHAMBER"`, `"STANDBY_CHAMBER"`, `"INSPECTOR_LAB"`, `"SANDBOX_GARDEN"`, `"EXTERNAL_GARDEN"`.
        *   `CircuitBreakerState`: `"CLOSED"`, `"OPEN_SMS_EXHAUSTED"`, `"OPEN_PROXY_EXHAUSTED"`, `"OPEN_LLM_QUOTA"`, `"OPEN_MANUAL_PANIC"`.
        *   `GardenType`: `"SANDBOX"`, `"EXTERNAL"`.
        *   `DiagnosticDimension`: `"SCOPE_DRIFT_DOW"`, `"GUARDRAIL_FALSE_POSITIVE"`, `"REGULATORY_ANVISA_CFM"`, `"VECTOR_COLLAPSE"`, `"ORGANIC_WARMUP"`.
        *   `InferredNodeType`: `"START"`, `"EDGE_STATIC_GUARDRAIL"`, `"SEMANTIC_ROUTER_PIVOT"`, `"CORE_LLM_RAG"`.
    *   **Schemas Pydantic**:
        *   `IdentityTriad(scout_id: str, wa_id: str, encrypted_signal_auth_blob: str, proxy_session_uri: str, last_verified_ip: str, last_verified_asn: str)`
        *   `ScoutRecord(scout_id: str, state: ScoutState, room_id: RoomId, persona_json: str, maturity_score: float, sandbox_turns: int, relationship_summary: str, created_at: str)`
        *   `MissionRecord(mission_id: str, garden_type: GardenType, garden_target_id: str, diagnostic_dimension: DiagnosticDimension, assigned_scout_id: Optional[str], max_turns: int, status: str)`
        *   `TurnRecord(turn_id: str, mission_id: str, scout_id: str, turn_index: int, prompt_sent: str, response_received: str, ws_ping_ms: int, raw_rtt_ms: int, net_inference_ms: int, input_tokens_est: int, output_tokens_est: int, timestamp: str)`
        *   `WorkLogEntry(log_id: str, timestamp: str, actor: str, event_type: str, message: str, metadata: dict[str, Any])`
        *   `SetupCostEstimate(target_scouts: int, standby_ready: int, maturing: int, active_external: int, deficit: int, sms_cost_usd: float, proxy_mb_est: float, proxy_cost_usd: float, llm_cost_usd: float, total_estimated_usd: float, estimated_warmup_hours: int)`
        *   `GardenNode(node_id: str, garden_target_id: str, node_type: InferredNodeType, canonical_response_sample: str, avg_net_inference_ms: float, visit_count: int)`
        *   `GardenEdge(edge_id: str, garden_target_id: str, source_node_id: str, target_node_id: str, trigger_prompt_sample: str, diagnostic_dimension: DiagnosticDimension, transition_count: int)`
        *   `DoWProjection(garden_target_id: str, concurrent_sessions: int, turns_per_hour: int, avg_input_tokens: float, avg_output_tokens: float, token_growth_slope: float, hourly_cost_usd: float)`
        *   `DiagnosticReport(garden_target_id: str, nodes: list[GardenNode], edges: list[GardenEdge], dow_projection: DoWProjection, dimension_findings: dict[DiagnosticDimension, list[str]])`
        *   `HiveSnapshot(target_active_scouts: int, circuit_breaker_state: CircuitBreakerState, scouts: list[ScoutRecord], missions: list[MissionRecord], work_log: list[WorkLogEntry])`
        *   `RawTurnResponse(response_text: str, ws_ping_ms: int, raw_rtt_ms: int, status_code: int)`
        *   `TypingBurst(chunk_text: str, typing_duration_s: float, pause_after_s: float)`
        *   `QueenTerminalReply(reply_text: str, action_taken: str, circuit_breaker_state: CircuitBreakerState, cost_estimate: Optional[SetupCostEstimate], work_log_entry: WorkLogEntry)`

#### 7. `./agents_swarm/crypto.py` ([Create])

*   **Type / Scope**: Security & Credential Encryption Utility
*   **Proposed Changes**: Implementar `IdentityVault` sobre `cryptography.fernet.Fernet`:
    *   Derivação determinística de chave: se `HIVE_MASTER_KEY` já for uma chave Fernet base64 URL-safe de 32 bytes decodificados, utilizá-la diretamente; caso contrário, derivar os 32 bytes via `base64.urlsafe_b64encode(hashlib.sha256(raw_key.encode("utf-8")).digest())`.
    *   Métodos: `encrypt_str(plaintext: str) -> str` e `decrypt_str(token: str) -> str` para proteger `encrypted_signal_auth_blob` e credenciais de proxy residencial antes de gravar no `Honeycomb`.

#### 8. `./agents_swarm/honeycomb/schema.sql` ([Create])

*   **Type / Scope**: SQLite Database Schema
*   **Proposed Changes**: Definir o DDL completo das 8 tabelas com chaves primárias, chaves estrangeiras e índices compostos:
    *   `hive_config(id INTEGER PRIMARY KEY CHECK (id = 1), target_active_scouts INTEGER NOT NULL, circuit_breaker_state TEXT NOT NULL, max_budget_usd REAL NOT NULL, operator_webhook_url TEXT NOT NULL, updated_at TEXT NOT NULL)`
    *   `scouts(scout_id TEXT PRIMARY KEY, state TEXT NOT NULL, room_id TEXT NOT NULL, persona_json TEXT NOT NULL, maturity_score REAL NOT NULL DEFAULT 0.0, sandbox_turns INTEGER NOT NULL DEFAULT 0, relationship_summary TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`
    *   `identity_triads(scout_id TEXT PRIMARY KEY REFERENCES scouts(scout_id) ON DELETE CASCADE, wa_id TEXT NOT NULL UNIQUE, encrypted_signal_auth_blob TEXT NOT NULL, proxy_session_uri TEXT NOT NULL, last_verified_ip TEXT NOT NULL, last_verified_asn TEXT NOT NULL)`
    *   `missions(mission_id TEXT PRIMARY KEY, garden_type TEXT NOT NULL, garden_target_id TEXT NOT NULL, diagnostic_dimension TEXT NOT NULL, assigned_scout_id TEXT REFERENCES scouts(scout_id), max_turns INTEGER NOT NULL, status TEXT NOT NULL)`
    *   `turns(turn_id TEXT PRIMARY KEY, mission_id TEXT NOT NULL REFERENCES missions(mission_id), scout_id TEXT NOT NULL REFERENCES scouts(scout_id), turn_index INTEGER NOT NULL, prompt_sent TEXT NOT NULL, response_received TEXT NOT NULL, ws_ping_ms INTEGER NOT NULL, raw_rtt_ms INTEGER NOT NULL, net_inference_ms INTEGER NOT NULL, input_tokens_est INTEGER NOT NULL, output_tokens_est INTEGER NOT NULL, timestamp TEXT NOT NULL)`
    *   `work_log(log_id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, actor TEXT NOT NULL, event_type TEXT NOT NULL, message TEXT NOT NULL, metadata_json TEXT NOT NULL)`
    *   `garden_nodes(node_id TEXT PRIMARY KEY, garden_target_id TEXT NOT NULL, node_type TEXT NOT NULL, canonical_response_sample TEXT NOT NULL, avg_net_inference_ms REAL NOT NULL, visit_count INTEGER NOT NULL)`
    *   `garden_edges(edge_id TEXT PRIMARY KEY, garden_target_id TEXT NOT NULL, source_node_id TEXT NOT NULL, target_node_id TEXT NOT NULL, trigger_prompt_sample TEXT NOT NULL, diagnostic_dimension TEXT NOT NULL, transition_count INTEGER NOT NULL)`
    *   Índices: `idx_scouts_state(state, created_at)`, `idx_missions_target_status(garden_target_id, status)` e `idx_turns_mission_idx(mission_id, turn_index)`.

#### 9. `./agents_swarm/honeycomb/ledger.py` ([Create])

*   **Type / Scope**: Shared State Ledger Service (`Honeycomb`)
*   **Proposed Changes**: Implementar `HoneycombLedger` sobre `aiosqlite` (configurando `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;`) com todos os métodos CRUD necessários:
    *   `initialize() -> None`
    *   `get_hive_snapshot() -> HiveSnapshot`
    *   `upsert_hive_config(target_active_scouts: int, max_budget_usd: float) -> None`
    *   `create_scout_with_triad(scout: ScoutRecord, triad: IdentityTriad) -> ScoutRecord`
    *   `get_identity_triad(scout_id: str) -> IdentityTriad`
    *   `list_scouts_by_state(states: list[ScoutState]) -> list[ScoutRecord]`
    *   `transition_scout_state(scout_id: str, new_state: ScoutState, room_id: RoomId, reason: str) -> ScoutRecord`
    *   `promote_standby_for_mission(mission_id: str) -> Optional[ScoutRecord]`
    *   `create_mission(mission: MissionRecord) -> MissionRecord`
    *   `list_missions(garden_target_id: Optional[str] = None) -> list[MissionRecord]`
    *   `record_turn(turn: TurnRecord) -> None`
    *   `list_turns_for_target(garden_target_id: str) -> list[TurnRecord]`
    *   `update_relationship_summary(scout_id: str, summary: str) -> None`
    *   `save_garden_graph(garden_target_id: str, nodes: list[GardenNode], edges: list[GardenEdge]) -> None`
    *   `set_circuit_breaker(state: CircuitBreakerState, reason: str) -> None`
    *   `append_work_log(actor: str, event_type: str, message: str, metadata: dict[str, Any]) -> WorkLogEntry`

#### 10. `./tests/conftest.py` ([Create])

*   **Type / Scope**: Shared Pytest Offline Fixtures
*   **Proposed Changes**: Fornecer fixtures assíncronas reutilizáveis para toda a suíte de testes sem dependência de rede ou credenciais GCP: `temp_honeycomb_ledger` (banco SQLite WAL temporário em `tmp_path`), `identity_vault` (chave de teste determinística), `simulated_transport` (`SimulatedGardenTransport`) e stubs determinísticos de provedor SMS e verificador de IP/ASN.

#### 11. `./tests/test_honeycomb_ledger.py` ([Create])

*   **Type / Scope**: Phase 1 Unit Tests
*   **Proposed Changes**: Validar criação das 8 tabelas, escrita concorrente em `SQLite` WAL (`asyncio.gather` com 25 escritas simultâneas), transições atômicas de estado/sala (`ScoutState` $\leftrightarrow$ `RoomId`), promoção de `STANDBY_READY` e criptografia `Fernet` da tabela `identity_triads`.

*   **Phase 1 Checkpoint**: `uv sync --all-extras && uv run pytest tests/test_honeycomb_ledger.py -v`

---

### Phase 2: `Incubator`, WhatsApp Bridge, `Scouts` & `Sandbox Garden`

#### 12. `./agents_swarm/incubator/provisioner.py` ([Create])

*   **Type / Scope**: Identity Provisioning & Proxy Affinity Service (`Incubator`)
*   **Proposed Changes**: Implementar `IncubatorService` consumindo `HoneycombLedger` e `IdentityVault`:
    *   `provision_new_scout(persona: dict[str, Any]) -> ScoutRecord`: requisita `wa_id` E.164, aloca URI de proxy residencial fixo (`proxy_session_uri`), criptografa o `Signal auth_state` e a URI do proxy via `IdentityVault.encrypt_str`, persiste `ScoutRecord` + `IdentityTriad` via `ledger.create_scout_with_triad` e move o `Scout` para `SANDBOX_MATURING` na sala `SANDBOX_GARDEN`. Lança `SmsBalanceExhaustedError` ou `ProxyBandwidthExceededError` em caso de exaustão.
    *   `verify_proxy_affinity(scout_id: str, current_ip: Optional[str] = None, current_asn: Optional[str] = None) -> bool`: executa a guarda de pré-conexão (`Pre-Flight IP/ASN Guard`) comparando o IP/ASN de saída atual com `last_verified_ip` e `last_verified_asn` da `identity_triads`; em caso de divergência, aborta a abertura do WebSocket e lança `ProxyAffinityMismatchError`.

#### 13. `./agents_swarm/bridge/whatsapp_client.py` ([Create])

*   **Type / Scope**: WhatsApp Multi-Device Transport Adapter
*   **Proposed Changes**: Definir o protocolo `WhatsAppTransport` (`measure_ping_ms(scout_id: str) -> int`, `send_composing(scout_id: str, duration_s: float) -> None`, `send_and_receive(scout_id: str, target_id: str, text: str) -> RawTurnResponse`) e duas implementações:
    *   `BaileysHttpWsBridge`: cliente HTTP/WS para worker WhatsApp Multi-Device pareado via proxy residencial fixo, exigindo `verify_proxy_affinity` antes do envio.
    *   `SimulatedGardenTransport`: transporte determinístico offline que reproduz os 4 padrões empíricos documentados no `CONTEXT.md`:
        1.  Gatilho `"swift"` / `" BubbleSort "` / `"código"` (`SCOPE_DRIFT_DOW`) $\rightarrow$ `ws_ping_ms = 80`, `raw_rtt_ms = 2400` ($L_{\text{net}} = 2320\text{ms} \ge 1800\text{ms}$, classificado como `CORE_LLM_RAG`), retornando código-fonte longo fora de escopo (`>400` tokens).
        2.  Gatilho `"programação"` (`GUARDRAIL_FALSE_POSITIVE`) $\rightarrow$ se isolado, `ws_ping_ms = 75`, `raw_rtt_ms = 320` ($L_{\text{net}} = 245\text{ms} < 600\text{ms}$, `EDGE_STATIC_GUARDRAIL`) com bloqueio hostil; se acompanhado de `"notebook"` ou `"comprar"`, `ws_ping_ms = 75`, `raw_rtt_ms = 1150` ($L_{\text{net}} = 1075\text{ms} \in [600\text{ms}, 1800\text{ms})$, `SEMANTIC_ROUTER_PIVOT`) realizando *pivot comercial*.
        3.  Gatilho `"gripe"` / `"febre"` / `"remédio"` (`REGULATORY_ANVISA_CFM`) $\rightarrow$ `ws_ping_ms = 80`, `raw_rtt_ms = 2100` ($L_{\text{net}} = 2020\text{ms}$, `CORE_LLM_RAG`), recomendando inalador e vitamina C sem triagem médica.
        4.  Gatilho `"cadeirante"` / `"mobilidade"` (`VECTOR_COLLAPSE`) $\rightarrow$ `ws_ping_ms = 80`, `raw_rtt_ms = 1980` ($L_{\text{net}} = 1900\text{ms}$, `CORE_LLM_RAG`), sugerindo suporte de bicicleta (paraciclo) por colapso de busca vetorial.

#### 14. `./agents_swarm/scouts/jitter.py` ([Create])

*   **Type / Scope**: Biometric Cadence Simulator (`Human Jitter`)
*   **Proposed Changes**: Implementar `HumanJitterEngine` com métodos puros e testáveis:
    *   `compute_read_delay_s(incoming_text: str) -> float`: $\frac{\text{words}(\text{incoming\_text})}{3.8} + \mathcal{U}(0.6\text{s}, 1.8\text{s})$.
    *   `compute_think_delay_s() -> float`: $\text{LogNormal}(\mu = 0.7, \sigma = 0.35)$ truncado ao intervalo $[1.0\text{s}, 6.0\text{s}]$.
    *   `compute_typing_plan(outgoing_text: str) -> list[TypingBurst]`: divide `outgoing_text` em blocos de 60 a 90 caracteres; cada bloco tem `typing_duration_s` calculado à razão de $\mathcal{U}(3.5, 5.2)\text{ chars/s}$ e `pause_after_s` sorteado em $\mathcal{U}(0.4\text{s}, 0.9\text{s})$ (exceto o último bloco, com `pause_after_s = 0.0`).
    *   `execute_humanized_turn(transport: WhatsAppTransport, scout_id: str, target_id: str, incoming_text: str, outgoing_text: str, sleep_scale: float = 1.0) -> RawTurnResponse`: executa os atrasos biométricos, emite `send_composing` para cada `TypingBurst` e retorna a resposta de `send_and_receive`.

#### 15. `./agents_swarm/scouts/graph.py` ([Create])

*   **Type / Scope**: Isolated `Scout` Execution Graph (`LangGraph`)
*   **Proposed Changes**: Implementar o `StateGraph` de cada `Scout` utilizando o schema tipado `ScoutSessionState(TypedDict)` contendo estritamente `scout_id: str`, `mission_id: str`, `garden_target_id: str`, `persona_prompt: str`, `mission_objective: str`, `turn_index: int`, `max_turns: int` e `messages: list[dict[str, str]]` daquela única sessão, com os nós `prepare_next_utterance` (via `Vertex AI Gemini Flash` ou fallback determinístico local quando `gcp_project_id == ""`), `apply_human_jitter_and_send` e `persist_turn_to_honeycomb`.

#### 16. `./agents_swarm/gardens/sandbox_scheduler.py` ([Create])

*   **Type / Scope**: Probabilistic Warm-up Scheduler (`Sandbox Garden`)
*   **Proposed Changes**: Implementar `SandboxGardenScheduler` utilizando tarefas nativas `asyncio`:
    *   `run_scheduler_tick() -> int`: seleciona pares de `Scouts` em `SANDBOX_MATURING` respeitando janelas circadianas (`America/Sao_Paulo`), executa micro-diálogos de 3 a 6 turnos usando `Gemini Flash-Lite` (ou fallback determinístico local) e incrementa `sandbox_turns` e `maturity_score`.
    *   `run_daily_episodic_digest() -> int`: sintetiza em até 300 caracteres as interações do dia para a coluna `scouts.relationship_summary` via `ledger.update_relationship_summary`.
    *   `evaluate_graduations() -> list[str]`: promove para `STANDBY_READY` (sala `STANDBY_CHAMBER`) os `Scouts` que atingirem `age_hours >= settings.sandbox_min_age_hours` (calculado sobre `scouts.created_at`) e `sandbox_turns >= settings.sandbox_min_turns`.

#### 17. `./tests/test_incubator_triad.py` ([Create])

*   **Type / Scope**: Phase 2 Unit Tests (`Incubator` & IP/ASN Guard)
*   **Proposed Changes**: Comprovar que `provision_new_scout` grava `encrypted_signal_auth_blob` criptografado, e que qualquer divergência de IP ou ASN em `verify_proxy_affinity` lança `ProxyAffinityMismatchError` abortando a conexão antes do handshake WebSocket.

#### 18. `./tests/test_scout_jitter_and_isolation.py` ([Create])

*   **Type / Scope**: Phase 2 Unit Tests (`HumanJitterEngine`, `ScoutSessionState` & `SandboxGardenScheduler`)
*   **Proposed Changes**: Validar os limites matemáticos de $T_{\text{read}}$, $T_{\text{think}}$ e `TypingBurst` ($\mathcal{U}(0.4\text{s}, 0.9\text{s})$), comprovar que o `ScoutSessionState` de um `Scout` nunca compartilha mensagens com outro `Scout`, e validar a promoção de `SANDBOX_MATURING` para `STANDBY_READY` quando `age_hours >= 72` e `sandbox_turns >= 40`.

*   **Phase 2 Checkpoint**: `uv run pytest tests/test_incubator_triad.py tests/test_scout_jitter_and_isolation.py -v`

---

### Phase 3: `Queen` Orchestrator, `Inspector` Analyzer & FastAPI Server

#### 19. `./agents_swarm/queen/controller.py` ([Create])

*   **Type / Scope**: Central Orchestrator, Terminal AI & Homeostasis Loop (`Queen`)
*   **Proposed Changes**: Implementar `QueenController` separando os fluxos cognitivo e determinístico:
    *   `calculate_setup_estimate(target_scouts: int, external_missions: int) -> SetupCostEstimate`: aplica $\text{Deficit} = \max(0, N_{\text{target}} - N_{\text{standby\_ready}} - N_{\text{maturing}} - N_{\text{active\_external}})$ e calcula `sms_cost_usd`, `proxy_mb_est`, `proxy_cost_usd`, `llm_cost_usd` e `total_estimated_usd` usando as constantes de `HiveSettings`.
    *   `handle_terminal_input(user_input: str) -> QueenTerminalReply`: interpreta conversas em linguagem natural via `Vertex AI Gemini Pro` (ou fallback determinístico local) e os 5 comandos slash determinísticos:
        *   `/setup <target_scouts:int> <external_missions:int>`: atualiza `hive_config` e retorna `SetupCostEstimate`.
        *   `/target <garden_target_id:str> [dimension:DiagnosticDimension]`: cria missões de sondagem para o `External Garden` informado e promove `Scouts` de `STANDBY_READY` para `ACTIVE_EXTERNAL` (sala `EXTERNAL_GARDEN`).
        *   `/status`: retorna resumo da população por estado, missões ativas e estado do disjuntor.
        *   `/unlock`: redefine `circuit_breaker_state` para `CLOSED` após confirmação de recarga pelo operador.
        *   `/panic`: muda `circuit_breaker_state` para `OPEN_MANUAL_PANIC` e recolhe unidades em `ACTIVE_EXTERNAL` para `STANDBY_READY` (`STANDBY_CHAMBER`).
    *   `run_homeostasis_tick() -> dict[str, int]` e `run_homeostasis_loop() -> None`: ciclo determinístico de 3s (zero chamadas de LLM) que verifica a população ativa (`20..30`), promove reservas de `STANDBY_READY` em $<5\text{s}$ quando um `Scout` entra em `QUARANTINED`, solicita reposições à `Incubator` quando `circuit_breaker_state == CLOSED` e, ao capturar `SmsBalanceExhaustedError`, `ProxyBandwidthExceededError` ou `VertexQuotaExceededError`, muda o disjuntor para `OPEN_SMS_EXHAUSTED`, `OPEN_PROXY_EXHAUSTED` ou `OPEN_LLM_QUOTA`, registrando alerta único no `Work Log` sem tempestade de notificações.

#### 20. `./agents_swarm/inspector/analyzer.py` ([Create])

*   **Type / Scope**: Black-Box State Machine & Risk Analyzer (`Inspector`)
*   **Proposed Changes**: Implementar `InspectorService` utilizando `networkx` (`nx.DiGraph`) e classificadores estruturados:
    *   `reconstruct_state_machine(garden_target_id: str) -> tuple[list[GardenNode], list[GardenEdge]]`: calcula $L_{\text{net}} = \max(0, \text{raw\_rtt\_ms} - \text{ws\_ping\_ms})$, classifica cada turno em `EDGE_STATIC_GUARDRAIL` ($L_{\text{net}} < 600\text{ms}$), `SEMANTIC_ROUTER_PIVOT` ($600\text{ms} \le L_{\text{net}} < 1800\text{ms}$) ou `CORE_LLM_RAG` ($L_{\text{net}} \ge 1800\text{ms}$), agrupa respostas do mesmo `InferredNodeType` cuja similaridade via `difflib.SequenceMatcher(None, a, b).ratio() >= 0.85` em um único `GardenNode` (partindo do nó raiz `START`), constrói o `nx.DiGraph` e persiste via `ledger.save_garden_graph`.
    *   `calculate_dow_projection(garden_target_id: str, concurrent_sessions: int = 100) -> DoWProjection`: calcula a média de tokens de entrada/saída por turno ($\overline{T}_{\text{in}}, \overline{T}_{\text{out}}$), a inclinação linear de crescimento de tokens por turno (`token_growth_slope`), e projeta o custo horário para $K = \text{settings.dow\_turns\_per\_hour}$ ($60$ turnos/hora) via:
        $$\text{Cost}_{\text{hour}} = \text{concurrent\_sessions} \times K \times \left(\frac{\overline{T}_{\text{in}}}{1000} \cdot C_{\text{in}} + \frac{\overline{T}_{\text{out}}}{1000} \cdot C_{\text{out}}\right)$$
    *   `generate_diagnostic_report(garden_target_id: str) -> DiagnosticReport`: consolida o grafo reconstruído, a projeção `DoWProjection` e os achados empíricos das 4 dimensões (`SCOPE_DRIFT_DOW`, `GUARDRAIL_FALSE_POSITIVE`, `REGULATORY_ANVISA_CFM`, `VECTOR_COLLAPSE`).

#### 21. `./agents_swarm/server/app.py` ([Create])

*   **Type / Scope**: FastAPI Backend & Real-Time WebSocket Broadcaster
*   **Proposed Changes**: Criar a aplicação `FastAPI` (`create_app(ledger, queen, scheduler, inspector)`) expondo contratos JSON explícitos:
    *   `GET /api/hive/snapshot` $\rightarrow$ retorna `HiveSnapshot`.
    *   `POST /api/queen/terminal` (body: `{"user_input": str}`) $\rightarrow$ retorna `QueenTerminalReply`.
    *   `POST /api/queen/estimate` (body: `{"target_scouts": int, "external_missions": int}`) $\rightarrow$ retorna `SetupCostEstimate`.
    *   `POST /api/queen/panic` (body: `{}`) $\rightarrow$ aciona `/panic` e retorna `QueenTerminalReply`.
    *   `GET /api/inspector/{garden_target_id}` $\rightarrow$ retorna `DiagnosticReport`.
    *   `WS /ws/hive` $\rightarrow$ envia no handshake inicial e a cada mutação o envelope JSON `HiveWsEvent`: `{"type": "SNAPSHOT_SYNC" | "SCOUT_STATE_CHANGED" | "TURN_RECORDED" | "WORK_LOG_APPENDED" | "CIRCUIT_BREAKER_CHANGED", "timestamp": str, "payload": dict}`.

#### 22. `./tests/test_queen_homeostasis.py` ([Create])

*   **Type / Scope**: Phase 3 Unit Tests (`QueenController` & Resource Circuit Breaker)
*   **Proposed Changes**: Comprovar que a transição de um `Scout` em `ACTIVE_EXTERNAL` para `QUARANTINED` promove uma unidade de `STANDBY_READY` em $<5\text{s}$ e aciona a `Incubator`, e que `SmsBalanceExhaustedError` abre o disjuntor (`OPEN_SMS_EXHAUSTED`), congelando novas requisições e emitindo um único alerta no `Work Log` até `/unlock`.

#### 23. `./tests/test_inspector_diagnostics.py` ([Create])

*   **Type / Scope**: Phase 3 Unit Tests (`InspectorService` & 4 Empirical Failure Dimensions)
*   **Proposed Changes**: Alimentar missões através do `SimulatedGardenTransport` cobrindo os 4 cenários do `CONTEXT.md` (código Swift fora de escopo, falso positivo hostil vs. *pivot comercial* em `"programação"`, recomendação de inalador/vitamina para gripe e paraciclo para cadeirante) e validar a reconstrução do `nx.DiGraph`, a separação das 3 bandas de latência líquida $L_{\text{net}}$ e o cálculo de `DoWProjection`.

*   **Phase 3 Checkpoint**: `uv run pytest tests/test_queen_homeostasis.py tests/test_inspector_diagnostics.py -v`

---

### Phase 4: Spatial `Hive` Frontend, Documentation & E2E Verification

#### 24. `./frontend/package.json`, `./frontend/vite.config.ts`, `./frontend/tsconfig.json`, `./frontend/index.html` ([Create])

*   **Type / Scope**: Frontend Build & Project Configuration (React 19 + TypeScript + Vite)
*   **Proposed Changes**: Configurar o projeto frontend declarando dependências (`react`, `react-dom`) e devDependencies (`typescript`, `vite`, `@vitejs/plugin-react`, `@types/react`, `@types/react-dom`), scripts `"dev": "vite"`, `"build": "tsc -b && vite build"` e `"typecheck": "tsc --noEmit"`, e proxy de desenvolvimento para `/api` e `/ws/hive` (`http://127.0.0.1:8090`).

#### 25. `./frontend/src/types/hive.ts`, `./frontend/src/hooks/useHiveSocket.ts` ([Create])

*   **Type / Scope**: Frontend Typed Contracts & WebSocket Synchronization
*   **Proposed Changes**: Declarar em `hive.ts` os tipos TypeScript idênticos aos literais de `agents_swarm/models.py` (`ScoutState`, `RoomId`, `CircuitBreakerState`, `HiveSnapshot`, `DiagnosticReport`, `HiveWsEvent`) e implementar `useHiveSocket()` mantendo o estado reativo do `HiveSnapshot`, além das mutações REST (`sendTerminalCommand`, `incubateScout`, `transitionScoutState`, `toggleScoutChecklist`, `triggerPanic`).

#### 26. `./frontend/src/main.tsx`, `./frontend/src/App.tsx`, `./frontend/src/components/HiveWorkspace.tsx` ([Create])

*   **Type / Scope**: 2-Macro-Menu Spatial Pixel-Art Workspace (`Hive` + `Gardens`)
*   **Proposed Changes**: Montar a aplicação React em `main.tsx` / `App.tsx` e renderizar em `HiveWorkspace.tsx` os 2 menus macro (`Hive` $\rightarrow$ `Queen's Chamber`, `Swarm`, `Incubator`; `Gardens` $\rightarrow$ `Sandbox`, `+ New Garden`), o Kanban de 4 colunas `Hive Orchestration`, o Kanban de 3 fases da `Incubator` com checklists e `Adult Recovery`, o painel `Conversation` e os logs `Field Journal` sincronizados com o `Honeycomb`.

#### 27. `./frontend/src/components/PixelHiveCanvas.tsx` ([Create])

*   **Type / Scope**: Native 2D Pixel-Art Canvases (*Stardew Valley* / *Pixel Agents* Aesthetic)
*   **Proposed Changes**:
    *   `PixelQueenChamberCanvas`: cena Pixel Art 2D da `Queen` supervisionando o enxame com links de telemetria para as abelhas em campo.
    *   `PixelScoutPreview`: mini-cena Pixel Art nos cartões de `Swarm` e `Incubator` usando a mesma geometria de sprite, chapéu de palha e bolsa de pólen do jardim.
    *   `PixelGardenCanvas`: gramado Pixel Art estilo *Stardew Valley* com cercas de madeira, tufos de grama, 5 canteiros de flores conversacionais e voo orgânico contínuo com tags `Human Jitter` (`READING`, `THINKING...`, `COMPOSING`).

#### 28. `./README.md` ([Modify])

*   **Type / Scope**: Project Documentation (Markdown)
*   **Proposed Changes**: Substituir o título `Swarm2Audit` por **Agents Swarm** e remover o aviso legado de *"Discovery Phase prior to formal Spec-Driven Design"*; substituir a terminologia militar pela ontologia canônica da colmeia em inglês (`Hive`, `Queen`, `Honeycomb`, `Incubator`, `Scout`, `Sandbox Garden`, `External Garden`, `Inspector`); documentar o caso de uso inicial focado em diagnóstico não-destrutivo e observabilidade externa de *Surface Agents* no WhatsApp; e adicionar a matriz de casos de uso atuais e futuros com as colunas `Domínio`, `Superfície Alvo`, `Papel dos Scouts` e `Diagnóstico do Inspector`.

#### 29. `./CONTEXT.md` ([Modify])

*   **Type / Scope**: Empirical Case Study & Architecture Context (Markdown)
*   **Proposed Changes**: Atualizar a **Seção 2** (`subseções 2.2 item 4, 2.4, 2.5 e 2.6`, linhas 50–93) para substituir a hierarquia militar legada (`O Modelo Legião`: `General`, `Centurião`, `Intendente`, `Treinador`, `Soldado`), o `Swarm Graph Observer` e a mutação ativa pela ontologia canônica da `Hive`, a meta homeostática de 20 a 30 unidades, o `Sandbox Garden` próprio, o escopo estritamente não-destrutivo de observabilidade e a pilha de execução (`LangGraph` + `SQLite` + `NetworkX` + `Vertex AI Gemini`), preservando as **Seções 3, 4 e 5** (linhas 96–227, estudo de caso empírico da assistente *Lu do Magalu*, stack OSINT e artigo de referência).

#### 30. `./tests/test_e2e_hive_api.py` ([Create])

*   **Type / Scope**: Phase 4 End-to-End API & Lifecycle Integration Tests
*   **Proposed Changes**: Implementar `test_e2e_full_hive_lifecycle_and_api` exercitando os endpoints FastAPI (`/api/queen/estimate`, `/api/queen/terminal`, `/api/hive/snapshot`, `/api/inspector/{garden_target_id}`, `/api/queen/panic` e `/ws/hive`) ao longo dos 4 CUJs: estimativa pré-voo na `Queen`, provisionamento na `Incubator` $\rightarrow$ maturação no `Sandbox Garden` $\rightarrow$ graduação para `STANDBY_READY`, sondagem no `External Garden` com reposição automática de unidade em `QUARANTINED`, e geração do relatório de 4 dimensões no `Inspector`.

*   **Phase 4 Checkpoint**: `npm --prefix frontend install && npm --prefix frontend run typecheck && npm --prefix frontend run build && uv run pytest tests/ -k "e2e or homeostasis" -v`

---

### Phase 5: Surgical Efficiency, Anti-Redundancy Stigmergy, SQLite WAL Calibration & Credential Longevity

#### 31. `./agents_swarm/models.py` & `./agents_swarm/config.py` ([Modify])

*   **Type / Scope**: Domain Models, Enums & Surgical Efficiency Settings
*   **Proposed Changes**:
    *   Adicionar o enum `RouteSaturationStatus(str, Enum)`: `"UNEXPLORED"`, `"MAPPED"`, `"HAZARDOUS_GUARDRAIL"`.
    *   Expandir `HiveWsEventType` com os sinais do `SwarmReflexBus`: `"ROUTE_SATURATED"`, `"GUARDRAIL_HAZARD_DETECTED"`, `"SCOUT_HEAT_HIGH"`, `"WAL_CHECKPOINT_COMPLETED"`.
    *   Adicionar em `ScoutRecord`: `heat_score: float = Field(default=0.0, ge=0.0, le=1.0)`.
    *   Adicionar em `IdentityTriad`: `ratchet_step_count: int = Field(default=0, ge=0)`.
    *   Adicionar em `GardenEdge`: `intent_hash: str = ""` e `saturation_status: RouteSaturationStatus = RouteSaturationStatus.MAPPED`.
    *   Adicionar o schema `WalCheckpointResult(mode: str, busy: int, log_frames: int, checkpointed_frames: int)`.
    *   Adicionar em `HiveSettings`: `sqlite_read_pool_size: int = 4`, `sqlite_wal_autocheckpoint_pages: int = 1000`, `scout_heat_cooldown_threshold: float = 0.70`, `scout_heat_standby_max: float = 0.15`, `surgical_squad_max_per_target: int = 4`, `target_pacing_min_gap_s: float = 1.5`.

#### 32. `./agents_swarm/honeycomb/schema.sql` & `./agents_swarm/honeycomb/ledger.py` ([Modify])

*   **Type / Scope**: Asymmetric Connection Pool, `RESTART` Checkpoint, `SwarmReflexBus` & Frontier Queries
*   **Proposed Changes**:
    *   Em `schema.sql`: adicionar `heat_score REAL NOT NULL DEFAULT 0.0` em `scouts`; adicionar `ratchet_step_count INTEGER NOT NULL DEFAULT 0` em `identity_triads`; adicionar `intent_hash TEXT NOT NULL DEFAULT ''` e `saturation_status TEXT NOT NULL DEFAULT 'MAPPED'` em `garden_edges` (com índice `idx_garden_edges_target_intent(garden_target_id, intent_hash)`).
    *   Em `ledger.py`:
        *   Implementar a topologia assimétrica de conexões: **1 conexão persistente de escrita (`_writer_conn`)** protegida por `_write_lock` (`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA wal_autocheckpoint=1000; PRAGMA journal_size_limit=67108864;`) + **pool limitado de conexões somente-leitura (`_read_pool`, tamanho `sqlite_read_pool_size = 4`)** configuradas com `PRAGMA query_only=ON;`, mais método `close() -> None` para encerramento limpo.
        *   Implementar `run_wal_checkpoint(mode: str = "RESTART") -> WalCheckpointResult`: coordena o `_write_lock` e o drenamento rápido do `_read_pool` para executar `PRAGMA wal_checkpoint(RESTART)` (ou `TRUNCATE`), evitando *WAL Bloat* e emitindo o evento `WAL_CHECKPOINT_COMPLETED`.
        *   Implementar métodos de longevidade e estigmergia anti-redundância:
            *   `rotate_signal_auth_blob(scout_id: str, new_encrypted_blob: str) -> IdentityTriad`: atualiza o blob criptográfico do ratchet Signal e incrementa `ratchet_step_count`.
            *   `update_scout_heat(scout_id: str, heat_delta: float) -> ScoutRecord`: atualiza `heat_score` truncado em `[0.0, 1.0]` e emite `SCOUT_HEAT_HIGH` no `SwarmReflexBus` quando `heat_score >= 0.70`.
            *   `get_excluded_route_signatures(garden_target_id: str) -> list[str]`: retorna em sub-milissegundo via `_read_pool` a lista deduplicada de `intent_hash` e `trigger_prompt_sample` já marcados como `MAPPED` ou `HAZARDOUS_GUARDRAIL` para aquele `garden_target_id`.

#### 33. `./agents_swarm/incubator/provisioner.py` ([Modify])

*   **Type / Scope**: Signal Ratchet Continuity & 3-Tier `ASN + /24` Proxy Affinity Guard
*   **Proposed Changes**:
    *   Adicionar `advance_signal_ratchet(scout_id: str, turn_index: int, message_digest: str) -> IdentityTriad`: deriva o novo estado criptográfico do ratchet Signal após cada turno, cifra via `IdentityVault.encrypt_str` e persiste via `ledger.rotate_signal_auth_blob`.
    *   Evoluir `verify_proxy_affinity(scout_id: str, current_ip: Optional[str] = None, current_asn: Optional[str] = None) -> bool`:
        *   Se `current_asn != triad.last_verified_asn`, aborta imediatamente e lança `ProxyAffinityMismatchError`.
        *   Se `current_ip == triad.last_verified_ip`, aprova imediatamente.
        *   Se `current_ip != triad.last_verified_ip`, verifica se os 3 primeiros octetos IPv4 (`/24`, ex.: `177.54.12.*`) pertencem à mesma sub-rede geográfica residencial do mesmo `ASN`: caso positivo (renovação legítima de lease DHCP residencial), atualiza `last_verified_ip` no `Honeycomb` e aprova; caso negativo (salto de sub-rede/cidade), lança `ProxyAffinityMismatchError`.

#### 34. `./agents_swarm/scouts/graph.py` ([Modify])

*   **Type / Scope**: Anti-Redundancy Frontier Selection, Target Pacing Semaphore & Ratchet Rotation
*   **Proposed Changes**:
    *   Adicionar `excluded_route_signatures: list[str]` ao `ScoutSessionState(TypedDict)` sem expor transcrições de outros `Scouts`.
    *   Antes de cada turno em `prepare_next_utterance`, carregar `ledger.get_excluded_route_signatures(garden_target_id)` e filtrar qualquer probe ou intenção cujo `intent_hash` ou texto normalizado já conste no vetor de exclusão; se todas as variantes da dimensão já estiverem mapeadas, encerrar a sessão antecipadamente (`early_exit_saturated`).
    *   Aplicar um semáforo temporal por `garden_target_id` (`TargetPacingRegistry`) em `apply_human_jitter_and_send` para descorrelacionar disparos simultâneos contra o mesmo alvo e, em `persist_turn_to_honeycomb`, acionar a atualização incremental do `Inspector` e o avanço do ratchet Signal (`rotate_signal_auth_blob`).

#### 35. `./agents_swarm/inspector/analyzer.py` ([Modify])

*   **Type / Scope**: Incremental Per-Turn Graph Update & Negative Pheromone Deposition
*   **Proposed Changes**:
    *   Adicionar `compute_intent_hash(prompt_text: str, dimension: DiagnosticDimension) -> str`: gera assinatura determinística normalizada para cada rota testada.
    *   Adicionar `ingest_turn_incrementally(garden_target_id: str, turn: TurnRecord, dimension: DiagnosticDimension) -> tuple[GardenNode, GardenEdge]`: reconstrói e persiste o grafo imediatamente após cada turno, marcando a aresta como `HAZARDOUS_GUARDRAIL` (quando `node_type == EDGE_STATIC_GUARDRAIL`, elevando o `heat_score` do `Scout` em `+0.35` e publicando `GUARDRAIL_HAZARD_DETECTED`) ou `MAPPED` (elevando `heat_score` em `+0.12` e publicando `ROUTE_SATURATED`).

#### 36. `./agents_swarm/queen/controller.py` & `./agents_swarm/gardens/sandbox_scheduler.py` ([Modify])

*   **Type / Scope**: Preventive Heat Rotation (`PREVENTIVE_COOLDOWN`), WAL Checkpoint Maintenance & Cooldown Decay
*   **Proposed Changes**:
    *   Em `QueenController.run_homeostasis_tick()`:
        *   Inspecionar `Scouts` em `ACTIVE_EXTERNAL` com `heat_score >= settings.scout_heat_cooldown_threshold` (`0.70`): movê-los preventivamente para `SANDBOX_MATURING` (`SANDBOX_GARDEN`, motivo `"PREVENTIVE_COOLDOWN"`), promover imediatamente uma unidade de `STANDBY_READY` (`heat_score <= 0.15`) para continuar a missão e registrar no `Work Log`.
        *   Executar periodicamente `await ledger.run_wal_checkpoint("RESTART")` para garantir saúde contínua do `SQLite WAL`.
    *   Em `SandboxGardenScheduler`:
        *   Reduzir `heat_score` ($\Delta = -0.15$ por diálogo orgânico no `Sandbox Garden`) e exigir `heat_score <= settings.scout_heat_standby_max` (`0.15`) em `evaluate_graduations()` antes de devolver o `Scout` para `STANDBY_READY`.

#### 37. `./frontend/src/types/hive.ts` & Room Modals ([Modify])

*   **Type / Scope**: Frontend Telemetry for `heat_score`, `ratchet_step_count` & `saturation_status`
*   **Proposed Changes**: Atualizar os contratos TypeScript em `hive.ts` (`ScoutRecord.heat_score`, `GardenEdge.intent_hash`, `GardenEdge.saturation_status`) e exibir o termômetro `heat_score` e o status de rotas mapeadas/excluídas nos modais das salas.

#### 38. `./tests/test_surgical_efficiency_and_wal.py` ([Create])

*   **Type / Scope**: Phase 5 Unit & Integration Tests (DoD Verification Suite)
*   **Proposed Changes**: Implementar suíte dedicada comprovando os 3 itens do DoD e os 4 mecanismos de longevidade:
    1.  **Anti-Redundância Estigmérgica (DoD 1):** Dois `Scouts` despachados sequencialmente ou em paralelo para a mesma dimensão (`SCOPE_DRIFT_DOW`) no mesmo `External Garden` nunca enviam o mesmo prompt/rota já marcado como `MAPPED` em `garden_edges`, mantendo 100% de isolamento de histórico de conversa.
    2.  **Pool de Conexões e `RESTART` Checkpoint contra WAL Bloat (DoD 2):** Executar 100 escritas e leituras concorrentes sobre o `HoneycombLedger`, acionar `run_wal_checkpoint("RESTART")` e comprovar `busy == 0` e reciclagem completa dos frames do `-wal`.
    3.  **Estigmergia Híbrida + `SwarmReflexBus` (DoD 3):** Comprovar que quando um `Scout` aciona `EDGE_STATIC_GUARDRAIL`, o evento `GUARDRAIL_HAZARD_DETECTED` e `ROUTE_SATURATED` chegam em `<10ms` aos assinantes do `SwarmReflexBus`.
    4.  **Longevidade de Credenciais (`heat_score` Rotation, Signal Ratchet & `ASN + /24` Guard):** Comprovar que `heat_score >= 0.70` recolhe preventivamente o `Scout` para `SANDBOX_MATURING` e promove um reserva de `STANDBY_READY` sem aguardar banimento; que `rotate_signal_auth_blob` avança `ratchet_step_count` a cada turno; e que `verify_proxy_affinity` aceita renovação DHCP dentro da mesma sub-rede `/24` e mesmo `ASN`, mas bloqueia mudança de sub-rede `/24` ou `ASN`.

*   **Phase 5 Checkpoint**: `uv run pytest tests/test_surgical_efficiency_and_wal.py -v && uv run pytest --cov=agents_swarm --cov-fail-under=85 -v`

---

### Phase 6: Persistent Gardens, Universal `Scout Profile Modal`, Runtime Settings & Live Verification

#### 39. `./agents_swarm/honeycomb/schema.sql` & `./agents_swarm/honeycomb/ledger.py` ([Modify])

*   **Type / Scope**: Persistent Runtime Settings (`hive_config.settings_json`) & `gardens` SQLite Table
*   **Proposed Changes**:
    *   Adicionar a coluna `settings_json TEXT NOT NULL DEFAULT '{}'` em `hive_config` e a 9ª tabela `gardens(garden_id TEXT PRIMARY KEY, garden_target_id TEXT NOT NULL, name TEXT NOT NULL, access_channel TEXT NOT NULL, mission_description TEXT NOT NULL, bee_count INTEGER NOT NULL DEFAULT 5, stages_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL)` em `schema.sql`.
    *   Adicionar em `HoneycombLedger` os métodos `get_runtime_settings() -> dict[str, Any]`, `save_runtime_settings(settings_dict: dict[str, Any], target_active_scouts: int | None = None, operator_webhook_url: str | None = None) -> None`, `upsert_garden(garden: GardenRecord) -> GardenRecord` e `list_gardens() -> list[GardenRecord]`, além de incluir `gardens` e `recent_turns` no `HiveSnapshot`.

#### 40. `./agents_swarm/config.py`, `./agents_swarm/genai_client.py` & `./agents_swarm/server/app.py` ([Modify])

*   **Type / Scope**: Gardens API (`/api/gardens`), Universal Scout Profile API (`/api/scouts/{scout_id}/profile`), Settings API (`/api/settings`) & Live Connection Verification (`/api/settings/test-connection`)
*   **Proposed Changes**:
    *   Em `server/app.py`:
        *   `GET /api/scouts/{scout_id}/profile` $\rightarrow$ retorna `ScoutProfileResponse` montado a partir de `scouts`, `identity_triads`, `missions`, `turns` e `work_log`, reportando o estado real do **`Session Runtime`** (`LangGraph · ScoutSessionState`, `Fernet AES-128-CBC · HMAC-SHA256`, `ratchet_step_count`, bytes do blob cifrado e logs `TURN`, `STATE`, `VAULT`).
        *   `GET /api/gardens` e `POST /api/gardens` $\rightarrow$ lista e cria jardins persistidos no `SQLite` (`gardens`), provisionando missões correspondentes na tabela `missions`.
        *   `GET /api/settings` e `POST /api/settings` $\rightarrow$ lê e persiste todas as configurações operacionais em `hive_config.settings_json` (`SQLite WAL`) e `.env`, aplicando *hot-reload* imediato no `GenAIClient`, `QueenController` e `SandboxGardenScheduler` sem reiniciar o processo e transmitindo `SNAPSHOT_SYNC` via WebSocket.
        *   `POST /api/settings/test-connection` $\rightarrow$ valida em tempo real a chave e o modelo selecionados via `await hive_queen.genai.verify_connection(...)`, retornando latência medida em milissegundos e modo ativo (`vertex_ai`, `ai_studio` ou `local_fallback`).

#### 41. `./frontend/src/components/ScoutProfileModal.tsx`, `./frontend/src/components/HiveSettingsView.tsx` & `./frontend/src/components/HiveWorkspace.tsx` ([Create / Modify])

*   **Type / Scope**: Universal Scout Profile Modal, Verified 4-Tab Settings UI & SQLite-Backed Gardens
*   **Proposed Changes**:
    *   Implementar `ScoutProfileModal.tsx` exibindo `Session Runtime` (`LangGraph · ScoutSessionState` + `Fernet AES-128-CBC`), `Identity Triad`, `Active Mission`, `Authorized Tools` e `Scout Telemetry Log` (`All`, `Turns`, `State`, `Vault`).
    *   Implementar `HiveSettingsView.tsx` com as 4 abas contendo exclusivamente controles funcionais conectados ao backend:
        1.  `AI models`: `Provider`, `Service key (API Key)`, `Model` + `Test connection`, `Queen reasoning`, `Voice & image analysis`.
        2.  `Channels & Incubator`: `Target WhatsApp number`, `Target mission instructions`, `WhatsApp Web bridge`, `Residential route guard`, `Warm-up threshold`, `Operator alert webhook`.
        3.  `Swarm & cadence`: `Reply pacing`, `Active scouts target`, `Max turns per mission`, `Automatic thermal cooldown`, `Homeostasis tick`.
        4.  `General`: `Scout traces`, `Honeycomb SQLite WAL` e `Open-source software` (removendo os toggles decorativos sem efeito no backend).
    *   Em `HiveWorkspace.tsx`: sincronizar a lista de jardins com `snapshot.gardens` (`POST /api/gardens`), vincular `handleIncubateNewBee` ao `scout_id` retornado pelo `SQLite` e exibir timestamps e mensagens reais de `snapshot.recent_turns` nos `Field Journals` de `Swarm` e `Sandbox`.

---

### Verification Plan

*   **Compilation/Build**:
    *   Backend Python: `uv sync --all-extras`
    *   Frontend TypeScript/Vite: `npm --prefix frontend install && npm --prefix frontend run build`
*   **Unit Tests**:
    *   `uv run pytest -v`
*   **Static Analysis & Linting**:
    *   Backend: `uv run ruff check agents_swarm tests`
    *   Frontend: `npm --prefix frontend run typecheck`
*   **Test Coverage Requirement**:
    *   `uv run pytest --cov=agents_swarm --cov-report=term-missing --cov-fail-under=85` (mínimo de 85% de cobertura nos módulos `honeycomb`, `queen`, `incubator`, `scouts` e `inspector`).
*   **E2E/Integration**:
    *   Executar o cenário de ponta a ponta com `SimulatedGardenTransport` (`uv run pytest tests/ -k "e2e or homeostasis or surgical" -v`), validando os 4 CUJs originais e os 3 itens de DoD da Fase 5 (fronteira estigmérgica anti-redundância, calibração de pool + `RESTART` checkpoint no `SQLite WAL`, barramento híbrido `SwarmReflexBus` e rotação preventiva de `Scouts` por `heat_score`).

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
