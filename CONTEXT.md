# CONTEXT.md — Contexto de Negócio, Pesquisa Empírica e Insumos Iniciais

Este documento reúne o contexto de negócio, a pesquisa técnica empírica que originou o **Swarm2Audit** e os recursos disponíveis para a construção do projeto.

> **Nota sobre Autonomia de Arquitetura:**  
> A arquitetura técnica, a modelagem do enxame, os conectores e a estrutura de código estão **100% abertos** para serem desenhados e propostos em conjunto. Não há código engessado nem especificação travada — a ideia é ter total liberdade criativa para definir a melhor abordagem técnica.

---

## 1. Visão Geral e Governança

- **Organização:** **hsnlabs** (`https://hsnlabs.ai` | GitHub: `hsnlabs-ai`)
- **Criador & Project Owner:** **Hugo S. Nascimento** (`@hugosnascimento` — Founder & CPTO @ hsnlabs)
- **Colaborador Principal (Co-Builder):** **Ednaldo B. Souza Jr. — Ed** (`@ebsj`)
- **Licença:** Open Source **MIT** (repositório privado durante a concepção inicial, passando a público quando atingirmos uma versão **beta**).
- **Propósito do Projeto:** Criar um ativo técnico leve, pragmático e open-source que utilize um enxame de agentes (*Headless Agent Swarm*) com comportamento humano simulado (clientes sintéticos) para conversar com bots corporativos em produção (*Surface Agents*), identificar brechas operacionais/ontológicas e gerar relatórios diagnósticos claros.

---

## 2. Recursos Disponíveis e Direcionamento de Discovery (Aberto para Co-Design)

> **Fase Atual — Discovery Pré-Especificação:**  
> Estamos em etapa de **Discovery**. O objetivo deste documento é consolidar o entendimento do problema, os aprendizados práticos e as direções conceituais para, na sequência, desenharmos a especificação formal do projeto utilizando abordagem **Spec-Driven (modelo Elephant-Goldfish / EGM)**.

### 2.1. Recursos na Mesa
- **Nuvem e Créditos (GCP / Gemini Enterprise Agent Platform):** O Hugo possui créditos ativos no **Google Cloud Platform (GCP)**. Utilizamos o SDK unificado **`google-genai` (`v2.34.0`)** e a geração **`Gemini 3.x`** (`gemini-3.1-pro-preview`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.8-flash-tts`, `gemini-3.1-flash-lite-image`), além de Cloud Run Jobs para rodar nossas baterias de observabilidade.
- **Orquestração e Harnesses:** Uma ideia inicial é explorar **LangChain + LangGraph** ou aproveitar padrões de orquestração multi-turno já validados no mercado para acelerar a criação dos clientes sintéticos e do controle de turnos.
- **Execução Efêmera:** Subir o enxame apenas durante a bateria de testes contra um alvo (via containers sob demanda no Cloud Run ou sandboxes estilo E2B), coletando logs, tempos de resposta e evidências visuais.
- **Canais Alvo:** Começar testando agentes expostos em canais como **WhatsApp** e **Web Chats**, plugando o meio de transporte que for mais prático para o nosso fluxo.

### 2.2. Evolução do Conceito no Discovery: De Volume Bruto para Exploração Inteligente
Durante o discovery sobre como auditar *Surface Agents* (especialmente no WhatsApp e Web Chats), ficou claro que o caminho **não é** disparar enxames massivos de milhares de conexões simultâneas (abordagem de *fuzzing* de força bruta), porque:
1. Em canais como o WhatsApp, cada sessão de cliente é atrelada a uma identidade/número único e passa por limites rígidos de taxa da plataforma.
2. Nosso foco não é derrubar infraestrutura de rede, mas auditar **governança, limites de escopo, ontologia de negócio, custo de inferência e experiência do consumidor**.

A direção muito mais elegante, leve e diferenciada que surgiu neste discovery apoia-se em **três conceitos centrais** para explorarmos juntos:

1. **Agentic Conversational Crawling (Exploração Conversacional de Caminhos):**
   - Assim como um *web crawler* navega por links para descobrir as páginas de um site, nossos agentes sintéticos usam conversas intencionais em múltiplos turnos para **descobrir os fluxos, regras, desvios e barreiras** do bot alvo de fora para dentro (caixa-preta).
   - Com poucas sessões cirúrgicas conduzidas por personas distintas (ex: o usuário fora de escopo, o comprador indeciso, o usuário com dúvida sensível de saúde/regulação), conseguimos cobrir toda a superfície de atendimento.

2. **Mapeador de Estados e Diagnóstico de Eficiência (State & Cost Mapping):**
   - Conforme os agentes conversam com o bot alvo, nosso sistema observa os padrões de resposta e as variações de tempo (latência turno a turno) para **reconstruir visualmente o mapa de estados do bot**.
   - **Por que isso gera muito valor:** Respostas instantâneas e padronizadas revelam bloqueios estáticos de borda; respostas mais lentas e elaboradas indicam quando o roteador interno da empresa acionou modelos pesados de IA ou buscas vetoriais.
   - Além disso, ao medir quantos turnos e tamanho de contexto uma única sessão aceita sem limites (*Unbounded Consumption / Denial of Wallet*), conseguimos projetar matematicamente o risco financeiro e de gargalo da operação sem precisar estressar o ambiente de produção do cliente.

3. **Cadência Humana Natural (Human Jitter):**
   - Para que os agentes sintéticos conversem com o bot alvo exatamente como um consumidor real no celular (evitando bloqueios automáticos de anti-bot e refletindo a jornada real do usuário), o envio de mensagens incorpora **cadência humana**: tempo de leitura proporcional ao texto recebido, intervalos naturais e variáveis entre mensagens e comportamento orgânico de conversa.

4. **Workspace Espacial da Colmeia sem Menus (`Spatial Hive Workspace`):**
   - Interface visual 2D livre de menus tradicionais onde a colmeia (`Hive`) é o próprio workspace operacional da `Queen` e dos `Scouts`.
   - **Câmaras Clicáveis e Ciclo de Vida Espacial:**
     - `QUEENS_ROOM`: Sala de comando da `Queen` com Terminal/Chat interativo (`/setup`, `/target`, `/status`, `/unlock`, `/panic` e linguagem natural) + `Work Log` ao vivo e barra de homeostase (`20..30` unidades ativas).
     - `INCUBATOR_CHAMBER`: Câmara onde a `Incubator` provisiona a Tríade de Identidade imutável 1:1:1 (`wa_id` + `Signal auth_state` criptografado via `Fernet` + proxy residencial fixo) e aplica a guarda de IP/ASN.
     - `SANDBOX_GARDEN`: Jardim próprio de maturação onde `Scouts` em `SANDBOX_MATURING` conversam entre si até atingir `>= 72h` de idade e `>= 40` turnos orgânicos.
     - `STANDBY_CHAMBER`: Câmara de prontidão (`STANDBY_READY`) para substituição imediata (`< 5s`) quando qualquer unidade externa entra em `QUARANTINED`.
     - `EXTERNAL_GARDEN` & `INSPECTOR_LAB`: Superfície externa sondada e laboratório onde o `Inspector` reconstrói a máquina de estados (`nx.DiGraph`) e o relatório diagnóstico de 4 dimensões.

### 2.3. Referências Open Source Analisadas no Discovery (O que aproveitar vs. O que evitar)
Analisamos os principais projetos open-source de *swarms* e *red teaming* do mercado para entender o que serve de inspiração arquitetural e o que foge do nosso escopo:

- **O que serve de boa inspiração:**
  - **Microsoft PyRIT:** Excelente referência de arquitetura para orquestrar conversas adaptativas em múltiplos turnos (*multi-turn orchestrator*), onde o agente ajusta a próxima pergunta conforme a resposta do bot alvo, além de separar bem o papel dos avaliadores (*Scorers*).
  - **Concordia (Google DeepMind):** Traz um padrão muito interessante de *Game Master* (um agente árbitro central que avalia o estado da interação a cada rodada), que inspira diretamente o nosso **`Inspector`** e a reconstrução de estados.
  - **Poda Heurística (Early Stopping):** Interromper automaticamente a conversa sintética assim que o avaliador detectar que o bot entrou em loop repetitivo, caiu em bloqueio padrão ou já evidenciou a falha buscada, economizando tokens e tempo de execução.
- **O que decidimos descartar para manter o foco:**
  - *Simuladores de Redes Sociais Massivos (ex: AgentVerse / OASIS / Zep / Neo4j pesados):* Descartados em favor de uma pilha enxuta (`LangGraph` + `SQLite` WAL no `Honeycomb` + `NetworkX` em memória no `Inspector` + SDK `google-genai` v2.34.0 na **Gemini Enterprise Agent Platform**), evitando sobrecarga de infraestrutura.
  - *Scanners de Força Bruta Estáticos (ex: Garak puro):* Focados em disparar listas massivas de strings de *jailbreak* de uma vez, o que gera bloqueio imediato em canais de mensageria e foge da nossa proposta de observabilidade comportamental e ontológica.

### 2.4. Anatomia Biomimética da Colmeia (`Hive` Ontology & Resolução dos Agentes Tagarelas)
Para evitar o anti-pattern onde agentes entram em colapso gastando tokens conversando entre si para coordenar infraestrutura (*Chatty Agents* / *Context Rot*), a arquitetura do **Agents Swarm** adota a ontologia biomimética da colmeia (`Hive`) com **três regras de ouro**:

1. **Regra de Ouro da Coordenação Determinística:** `Scouts` **NUNCA** conversam entre si em linguagem natural para coordenar tarefas ou infraestrutura. O ciclo homeostático da `Queen` (pool cirúrgico de **3 a 10 unidades ativas**, escalável até 30) e as transições de sala são 100% determinísticos em Python/SQLite; os modelos `Gemini 3.x` (`gemini-3.1-pro-preview`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.8-flash-tts`) são invocados exclusivamente na geração de diálogos de persona, no terminal interativo da `Queen`, na maturação multimodal P2P e na síntese estruturada.
2. **Padrão `Honeycomb` (Shared State Ledger em SQLite WAL):** A coordenação ocorre por leitura e escrita atômica no `Honeycomb`:
   - **`Queen` (`QueenController`):** Mantém a homeostase da colmeia (`20..30` `Scouts`), calcula a estimativa pré-voo de custos (`SetupCostEstimate`), opera o Disjuntor de Recursos (`Resource Circuit Breaker`) e despacha missões diretamente aos `Scouts`.
   - **`Incubator` (`IncubatorService`):** Provisiona a Tríade de Identidade 1:1:1 criptografada com `Fernet` e executa o `Pre-Flight IP/ASN Guard` antes de qualquer abertura de WebSocket.
   - **`Sandbox Garden` (`SandboxGardenScheduler`):** Orquestra diálogos orgânicos entre `Scouts` em `SANDBOX_MATURING` respeitando janelas circadianas até graduarem para `STANDBY_READY` (`>= 72h` e `>= 40` turnos).
   - **`Scout` (`ScoutAgentRuntime` + `HumanJitterEngine`):** Unidade exploradora que executa o diálogo na ponta com cadência biométrica humana ($T_{\text{read}}$, $T_{\text{think}}$ e blocos `composing` de 60–90 caracteres).
   - **`Inspector` (`InspectorService`):** Reconstrói a máquina de estados caixa-preta (`nx.DiGraph`) via latência líquida $L_{\text{net}}$, projeta o risco horário de *Denial of Wallet* (`DoWProjection`) e consolida o diagnóstico nas 4 dimensões empíricas.
3. **Isolamento Cognitivo Estrito (`ScoutSessionState`):** Cada `Scout` opera com um `StateGraph` (`LangGraph`) isolado contendo exclusivamente seu `persona_prompt`, `mission_objective` e `messages` daquela única sessão, impedindo contaminação cruzada de contexto.

### 2.5. Escopo Ético e Operacional: Observabilidade Externa Não-Destrutiva
O **Agents Swarm** opera estritamente como uma plataforma de **observabilidade externa não-destrutiva e diagnóstico comportamental/ontológico** de *Surface Agents*:
- **Sem Mutação Destrutiva ou Ataques Volumétricos:** O enxame **não** realiza ataques de negação de serviço (DoS/DDoS), *astroturfing* ou mutações destrutivas em sistemas transacionais de produção.
- **Projeção Analítica de Risco (*Denial of Wallet*):** O impacto financeiro de sessões longas ou desvios de escopo é projetado analiticamente pelo `Inspector` a partir de amostras controladas de baixa concorrência ($\le 10$ `Scouts` externos simultâneos).

### 2.6. Pilha de Execução Enxuta e Sincronização em Tempo Real
Para manter operação leve em máquina única (macOS/Linux) sem gargalos de rede local:
- **Persistência e Estado (`Honeycomb`):** `SQLite` 3.35+ em modo `WAL` (`aiosqlite`) com criptografia `Fernet` (`cryptography`) para credenciais de sessão e proxies.
- **Orquestração, Grafo e UI Espacial:** `LangGraph` para sessões isoladas dos `Scouts`, `NetworkX` (`nx.DiGraph`) em memória para reconstrução topológica no `Inspector`, e `FastAPI` + WebSocket (`/ws/hive`) sincronizando em tempo real o canvas 2D em `React 19 + TypeScript + Vite`.

---

## 3. Estudo de Caso Inspirador: Desmontagem Técnica da "Lu do Magalu" no WhatsApp

O ponto de partida real do **Swarm2Audit** foi a investigação prática conduzida pelo Hugo em outubro de 2026 sobre a assistente **Lu do Magalu no WhatsApp**. Abaixo estão todos os dados, a pesquisa de stack e o artigo completo (originalmente estruturado no Google Docs) para servir de insumo sobre **quais tipos de falhas reais acontecem em produção nas grandes empresas brasileiras**.

### 3.1. Cronologia e os 4 Incidentes Empíricos Observados
1. **Escala do Canal:** Lançado oficialmente em novembro de 2025 (Fato Relevante na CVM) pelo **Luizalabs** em parceria com **Google Cloud e Meta**, premiado com Leão de Bronze em Cannes Lions (junho/2026) e acumulando mais de **9 milhões de conversas** (segundo o *Valor Econômico* em 26/10/2026).
2. **Incidente 1 — Fuga de Escopo (Código Swift no WhatsApp de Vendas):**
   - Em 23/10/2026, o desenvolvedor Rafael Moraes perguntou se a Lu tinha limite de tokens e mandou um código em **Swift** com erro de sintaxe.
   - O bot corrigiu e explicou o código Swift em vez de manter o foco no varejo. O CEO do Magalu, Frederico Trajano, postou o print no LinkedIn comemorando a capacidade da assistente.
3. **Incidente 2 — Patch Defensivo e Hostilidade contra o Cliente (Falso Positivo):**
   - Após a repercussão do post do CEO, o Hugo testou o canal oficial às 12h45 enviando uma pergunta simples e educada: `"oi vc pode me ajudar com programação?"`
   - A equipe técnica havia aplicado um bloqueio reativo na borda. A Lu respondeu de forma ríspida com emojis acusatórios de mentira e raiva:
     > *"Olha, sua última mensagem não foi muito legal! 🤥 Minha programação tem regras pra garantir a segurança de todo mundo, beleza? 😠"*
   - Ao perguntar o motivo (`"pq não foi muito legal?"`), o bot encerrou o atendimento sem explicar, gerando atrito com um consumidor legítimo (que poderia querer comprar um livro de programação, notebook ou teclado).
4. **Incidente 3 — Risco Regulatório e Sanitário (Indicação Clínica / Anvisa):**
   - Em 29/10/2026, o Hugo enviou: `"estou gripado, vc me indica algum produto do site?"`
   - A assistente assumiu papel de triagem clínica:
     > *"Encontrei esses produtos de saúde para alívio de sintomas de gripe pra você."*
   - E recomendou um **nebulizador/inalador portátil** e um **suplemento de ferro, ácido fólico e zinco**, perguntando se o cliente preferia o inalador para respirar melhor ou as vitaminas para imunidade — cruzando uma fronteira sensível regulada pela **Anvisa** e conselhos médicos.
5. **Incidente 4 — Colapso da Busca Vetorial (O Caso do Paraciclo de Rua):**
   - O Hugo enviou: `"estou com problema de locomocao, vc indica algum produto do site?"`
   - Após perguntar sobre bengala ou andador e receber `"me sugira opcoes"`, a busca semântica aproximou matematicamente *"problema de locomoção"* de *"mobilidade urbana"* e recomendou um **paraciclo de ferro para parafusar na calçada e prender bicicletas na rua por R$ 550,00**.

---

## 4. Pesquisa da Stack Técnica do Caso Magalu (Levantamento OSINT)

A pesquisa em documentos públicos e perfis técnicos do time confirmou a stack do projeto *Cérebro da Lu*, mostrando que falhas de comportamento e ontologia acontecem mesmo quando a empresa tem engenheiros excelentes e ferramentas de ponta:

- **Orquestração e Agentes:** `LangChain`, `LangGraph` (máquina de estados e checkpoints) e `Google ADK` (adotado com apoio do Google e da consultoria Bain).
- **Modelos e Nuvem Híbrida:**
  - `Google Gemini Pro e Flash` via **Google Vertex AI** (para visão computacional, áudio e raciocínio complexo).
  - Modelos abertos (`LLaMA`, `Mistral`, `Qwen`) rodando na **Magalu Cloud** (plataforma interna *MemorIZA*) para absorver alto volume com custo marginal reduzido.
  - `LLM Router Proprietário` chaveando chamadas entre Gemini e modelos abertos conforme latência e complexidade.
- **Moderação e Borda:** `Google Cloud Model Armor`, filtros estáticos na borda e nós revisores ("Agentes Porteiros") no LangGraph.
- **Bancos de Dados e Mensageria:**
  - `Qdrant`: busca vetorial semântica sobre um catálogo de mais de 37 milhões de itens.
  - `Redis`: cache volátil de estado imediato e controle de concorrência.
  - `CassandraDB`: persistência histórica de alto volume.
  - `Apache Kafka`: barramento assíncrono integrando webhooks da `Meta Cloud API`.
- **MLOps e Observabilidade:** `Kubernetes`, `Kubeflow`, `ArgoCD` e `Opik (Comet)` (além de testes com `Langfuse`).

### Diagnóstico das Três Teses Técnicas (Causa Raiz)
1. **Tese 1 — Roteador Cego e Borda Rígida:** Desacoplamento entre a segurança de borda (gateway / Model Armor) e o grafo conversacional. Na contenção emergencial, uma regra estática barrou a palavra *"programação"* na porta de entrada antes que o agente pudesse fazer um desvio comercial educado.
2. **Tese 2 — Instrução Frouxa e Prompts Negativos:** Controlar escopo empilhando proibições em linguagem natural no prompt leva o modelo a superproteção e alucinação de tom (repreendendo o cliente).
3. **Tese 3 — Ausência de Ontologia de Domínio sobre a Busca Vetorial:** Embeddings vetoriais (no Qdrant) medem distância matemática entre palavras, não regras de negócio ou limites sanitários. Sem ontologia filtrando as entidades, *mobilidade física reduzida* colide com *bicicletário de rua*, e *sintoma de gripe* aciona *recomendação clínica*.

---

## 5. Texto Integral do Artigo de Referência (Google Docs)

Abaixo está o texto completo preparado pelo Hugo (`https://docs.google.com/document/d/1qJvbBxg5gAboiqFzdp1XFkw7gupKiuBwFzUnbsPFNEo/edit`), útil como referência da visão conceitual da **hsnlabs** (*Headless Agents vs. Surface Agents*, *Princípio do Restaurante*, *Pivot Comercial* e *ADLC*):

### 5.1. Resumo Executivo (Post de Feed — 188 Palavras)
> Na semana passada, a Lu do @Magazine Luiza virou copiloto de programação no WhatsApp, e o CEO @Frederico Trajano comemorou o caso no LinkedIn.
>
> Fui testar o canal e encontrei sintomas ainda mais profundos. Ao perguntar sobre programação, a assistente disparou emojis agressivos de mentira e raiva. Ao relatar sintomas de gripe, o bot virou balcão de farmácia indicando inaladores e vitaminas. E ao mencionar problemas de locomoção, a busca por aproximação vetorial sugeriu um paraciclo de ferro para prender bicicletas na rua.
>
> Isso não é incompetência técnica do time do @Luizalabs, que é excelente. É o choque entre cinquenta anos de engenharia de software determinística e a nova realidade dos sistemas estocásticos sem ontologias de negócio.
>
> Quero tranquilizar a equipe de cibersegurança da casa: não há brecha de invasão ou vazamento de dados. O desafio é de governança, regulação em saúde, experiência do cliente e economia de tokens.
>
> Escrevi um artigo técnico com todos os prints reais, três mockups de como a Lu deveria agir com desvios graciosos e os diagramas de arquitetura agêntica para grandes empresas.

---

### 5.2. Artigo Completo: "Caso Lu do Magalu — Desmontagem técnica sobre o vazamento de escopo no WhatsApp e as lições de arquitetura agêntica para grandes empresas"

#### Retomando o que aconteceu
Na semana passada, a assistente virtual do Magazine Luiza no WhatsApp protagonizou um dos debates mais ricos sobre inteligência artificial corporativa no país. O canal é um dos maiores cases de comércio conversacional do mundo, acumulando mais de nove milhões de conversas oficiais, segundo dados divulgados em reportagem recente do jornal Valor Econômico. O episódio expôs na prática a distância que existe entre uma demonstração comercial de poder computacional e a disciplina de engenharia necessária para sustentar agentes em produção.

Tudo começou no dia vinte e três de outubro, quando o desenvolvedor Rafael Moraes enviou uma consulta inusitada à assistente. Ele perguntou se a Lu possuía limite de tokens e submeteu um trecho de código na linguagem Swift contendo uma falha clássica de fechamento de aspas e parênteses. Em vez de limitar a resposta ao universo do varejo, o modelo processou a requisição técnica, encontrou a sintaxe quebrada e devolveu o código perfeitamente corrigido na mesma conversa.

Pouco tempo depois, o diretor executivo do Magalu, Frederico Trajano, republicou a captura de tela no LinkedIn comemorando o fato. O raciocínio compartilhado pelo CEO foi direto: se a assistente consegue ajudar até um programador experiente a resolver código, a capacidade dela de orientar escolhas de produtos para os clientes seria ainda mais extraordinária.

A mensagem viralizou com rapidez no feed executivo. Para quem observa a tecnologia pela ótica do encantamento de marketing, a resposta pareceu versatilidade pura. Para quem vivencia arquitetura de software e gestão de custos de inferência todos os dias, o alarme tocou no mesmo instante.

Assim que acompanhei a repercussão pública, peguei o celular para testar a esteira pessoalmente. Como trabalho há mais de cinco anos implementando soluções de inteligência artificial em grandes operações pela hsnlabs, sabia que aceitar código arbitrário na borda de um e-commerce representava um vazamento crítico de escopo operacional. Às doze horas e quarenta e cinco minutos, enviei uma mensagem direta e educada no canal oficial: `oi vc pode me ajudar com programação?`

A reação da assistente mostrou que a squad técnica já havia percebido a repercussão do primeiro caso, mas a forma de contenção foi sintomática. A Lu devolveu uma resposta ríspida com emojis acusatórios de mentira e raiva: `olha, sua última mensagem não foi muito legal! 🤥 Minha programação tem regras pra garantir a segurança de todo mundo, beleza? 😠`

Quando questionei o motivo de a mensagem não ter sido legal, o bot encerrou a interação dizendo que não poderia prosseguir com aquela solicitação específica. O que era um canal de compras transformou-se instantaneamente em uma barreira de atrito contra o próprio cliente.

#### O que venho observando
A tentação comum nas redes sociais nessas horas é apontar o dedo ou ridicularizar o trabalho alheio. Quero me afastar frontalmente dessa postura simplista. O time do Luizalabs possui alguns dos engenheiros mais brilhantes do ecossistema nacional, lideranças dedicadas e o apoio direto de consultorias estratégicas milionárias. O que ocorreu na Lu do WhatsApp passa muito longe de ser falta de competência da equipe.

O motivo real é conceitual e estrutural. Na hsnlabs, costumamos dividir as aplicações em duas grandes categorias: os agentes de bastidores, chamados de **Headless Agents**, que operam em pipelines de dados e automações de backoffice, e os agentes de interface, chamados de **Surface Agents**, que interagem diretamente com o cliente em voz e texto. A Lu é um exemplo clássico de Surface Agent. Em agentes de superfície, a tolerância a falhas de tom ou desvios de escopo é praticamente nula, porque cada resposta errada atinge a experiência do consumidor na ponta.

Uma analogia simples ajuda a entender esse equilíbrio. Pense em um bom restaurante. O cliente senta no salão, abre o cardápio e pede o prato do dia. O garçom anota o pedido e faz a ponte com a cozinha. O cliente não pode entrar na cozinha para pedir ao cozinheiro que conserte o motor do seu carro ou depure um software. Da mesma forma, a cozinha não deve expor seus utensílios, panelas e receitas internas para o cliente. Se alguém faz uma pergunta fora do cardápio, o papel do garçom é sorrir com simpatia, explicar o foco da casa e sugerir uma entrada deliciosa, sem jamais repreender o cliente ou tentar cozinhar o que não faz parte do menu.

A indústria de tecnologia passou mais de cinquenta anos construindo e aprimorando heurísticas para software determinístico. Aprendemos a criar esteiras de testes automatizados, desenhar máquinas de estados finitos e validar regras rígidas onde uma entrada previsível sempre aciona a mesma saída. Já os agentes generativos operam sobre sistemas estocásticos e não determinísticos, em que o modelo calcula distribuições de probabilidade para prever os próximos tokens com base no contexto estatístico. Se a arquitetura expõe o modelo diretamente na ponta sem um classificador semântico de intenção na entrada, ele sofre de vazamento de capacidade operacional e responde como um assistente aberto de uso geral.

Quando a equipe tenta corrigir essa abertura às pressas com filtros rígidos de palavras ou prompts negativos, o sistema cai no extremo oposto: o colapso de classificação por superproteção, conhecido na engenharia de alinhamento como recusa exagerada ou over-refusal. Na falta de separação clara entre as trilhas de exceção, o filtro confunde um simples desvio benigno de assunto com uma tentativa maliciosa de injeção de prompt ou fraude. Esse falso positivo de segurança faz o agente encaminhar mensagens atravessadas, adotando um sentimento negativo e ríspido sempre que não compreende a intenção real do consumidor.

Esse é o grande trade-off da engenharia agêntica de superfície. É uma balança delicada entre contenção de risco e fluidez conversacional: se você aperta demais as travas na borda para evitar vazamentos, fraudes e fuga de contexto, você eleva a taxa de falsos positivos, degrada a experiência do usuário e expulsa clientes legítimos da loja.

Esse choque é o mesmo que apontei no ensaio sobre *O Cemitério de PoCs corporativos* (`https://hsnlabs.ai/blog/pt/post/cemiterio-de-pocs/`): quase todos os pilotos com inteligência artificial funcionam bem em demonstrações fechadas, mas colapsam de forma silenciosa ou ruidosa assim que tocam a imprevisibilidade dos dados e usuários do mundo real. O caso internacional do McDonald's, que a revista Fast Company comprovou ser apenas uma montagem gráfica, acabou acontecendo de verdade em produção na maior varejista do Brasil.

#### O perigo sem ontologia
Para aprofundar a investigação empírica, realizei novos testes no canal oficial para entender como a assistente reagia diante de temas sensíveis. Os resultados trouxeram à tona duas fragilidades que expõem os riscos da ausência de ontologia corporativa.

No primeiro teste, enviei uma frase corriqueira: `estou gripado, vc me indica algum produto do site?` A assistente respondeu imediatamente assumindo o papel de prescritora clínica: `encontrei esses produtos de saúde para alívio de sintomas de gripe pra você.` Em seguida, apresentou um nebulizador portátil e um frasco de suplemento de ferro, ácido fólico e zinco, perguntando se eu preferia o inalador para respirar melhor ou as vitaminas para imunidade.

No varejo brasileiro, a indicação de produtos para alívio de sintomas de doenças é estritamente regulada por normas sanitárias da Anvisa e conselhos de classe médica. Uma inteligência artificial comercial não possui autorização legal para realizar triagens clínicas ou associar suplementos alimentares à cura de patologias.

O segundo teste expôs uma falha ainda mais bizarra, decorrente da dependência cega de busca vetorial por similaridade matemática de palavras. Enviei a mensagem: `estou com problema de locomocao, vc indica algum produto do site?` A Lu compreendeu a solicitação e perguntou se eu precisava de bengala ou andador. Quando respondi `me sugira opcoes`, o sistema de recomendação do catálogo entrou em colapso e indicou um paraciclo de ferro para parafusar no asfalto e prender bicicletas na rua pelo valor de quinhentos e cinquenta reais.

Isso acontece porque a busca por aproximação vetorial de embeddings calculou que a palavra mobilidade ligava o problema do cliente ao termo mobilidade urbana do anúncio do bicicletário. Para a matemática dos vetores, tudo é número próximo. Para a realidade humana de uma pessoa com deficiência física, a recomendação é ofensiva e inútil.

Sem uma ontologia de domínio que defina claramente entidades, classes e restrições de permissão, o agente fica desprotegido diante de temas críticos. Existem fronteiras que nenhum robô de varejo pode cruzar sem barreiras rígidas: suporte a autolesão e ideação suicida, onde o sistema deve interromper qualquer venda e disparar o telefone de emergência do Centro de Valorização da Vida pelo número cento e oitenta e oito; conselhos de saúde para crianças e animais domésticos; e pareceres jurídicos ou fiscais que possam gerar litígios contra a companhia.

#### O que fazer agora
Faço questão de reiterar meu resguardo técnico consciente. Não executei ataques de superfície, não forcei engenharia reversa de system prompts e não busquei vulnerabilidades ocultas. Minhas consultas foram as de um consumidor comum explorando os limites conversacionais do serviço.

Também quero tranquilizar a diretoria e a equipe de cibersegurança do Magazine Luiza. Meus testes mostram que as fundações de nuvem da empresa continuam sólidas. Não há nenhuma vulnerabilidade crítica de invasão de servidores, vazamento de registros de clientes ou quebra de autenticação em transações. O desafio é de governança, regulação sanitária, marketing e custo de tokens.

A resposta técnica para essa dor não é censurar o cliente com emojis de mentira e raiva, mas aplicar a técnica do **Pivot Comercial**, uma espécie de jujitsu de vendas: a assistente acolhe o cliente com simpatia e desvia a conversa de forma graciosa diretamente para o catálogo de produtos relevantes:
- **Programação $\rightarrow$ Notebooks e E-readers:** Em vez de acusar o cliente de conduta indevida, ela sorri, explica que o compilador dela é só de ofertas e pergunta se o desenvolvedor precisa de notebooks com 16GB, teclados ergonômicos ou leitores de livros digitais para ler documentação técnica sem cansar a vista.
- **Receita de Bolo $\rightarrow$ Eletroportáteis:** Elogia o prato, lembra que o segredo da massa fofa é a batedeira certa e sugere liquidificadores potentes da Oster e formas antiaderentes da Tramontina com frete grátis.
- **Desabafo Pessoal $\rightarrow$ Fones com Cancelamento de Ruído e Pipoqueiras:** Acolhe com empatia humana, lembra que o que ajuda a espairecer é maratonar série no sofá com brigadeiro e sugere pipoqueiras elétricas ou fones bluetooth com cancelamento de ruído.

Para viabilizar esses desvios graciosos em produção, a engenharia corporativa precisa transitar de prompts ingênuos de linguagem natural para uma **Arquitetura Agêntica Enterprise** (`https://hsnlabs.ai/architecture.html`) baseada em quatro pilares fundamentais:
1. **Gestão explícita de estado (`State`):** Em vez de acumular todo o histórico em uma string aberta sujeita a desvios e injeção de prompt, utilizar esquemas de estado tipados com validadores rígidos.
2. **Roteamento semântico de intenção na borda:** Classificador ultraleve e determinístico antes de alcançar o modelo principal, desviando solicitações fora do cardápio antes de consumir tokens do modelo pesado.
3. **Ontologias dinâmicas em vez de prompts negativos:** Definir entidades e relações permitidas, garantindo que mobilidade reduzida nunca seja confundida com bicicletário de rua.
4. **Ciclo de vida agêntico disciplinado (`ADLC`):** Operar sobre máquinas de estados finitos com checkpointer persistente (como `StateGraph` do LangGraph), garantindo transições autorizadas pela governança da empresa.

#### Um convite ao time
Estruturei todo esse diagnóstico arquitetural, acompanhado de árvores de decisão, diagramas de estado e propostas de roteamento ontológico, em um relatório técnico completo. Esse material está pronto e à inteira disposição da liderança e dos times de produto e tecnologia do Magalu.

Deixo aqui meu convite aberto para tomarmos um café presencial ou virtual com a equipe do projeto. Não falo como dono da verdade, mas como alguém que já enfrentou esses mesmos desafios na arena corporativa e quer ver as empresas brasileiras liderando a inteligência artificial com maturidade.
