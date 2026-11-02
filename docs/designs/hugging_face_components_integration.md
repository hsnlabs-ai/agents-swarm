# Integração de Componentes Hugging Face e Suítes Abertas no Agents Swarm

* **Autor:** Hugo S. Nascimento (`@hugosnascimento`) — Founder & CPTO, hsnlabs
* **Status:** Implementado e Validado em Produção (`v1.5.0`)
* **Data:** 2026-11-02
* **Target Issue/Card:** Trello #20220 (`PASRcF1N`) — "implementar componentes hugging face no agents-swarm"

---

## 1. Overview

O Agents Swarm (`agents-swarm`) atua como um sistema autônomo de observabilidade comportamental e engenharia reversa de assistentes de inteligência artificial via WhatsApp e canais conversacionais. Para realizar auditorias estruturais sem dependências de infraestrutura de terceiros, este documento especifica a migração das chamadas externas de embedding para um pipeline local baseado em Hugging Face e a incorporação de quatro suítes abertas de segurança, estresse, toxicidade e demografia.

A implementação visa:
1. Eliminar a latência de rede e os custos de API da Google (`gemini-embedding-001` / `text-embedding-004`) substituindo-os por `sentence-transformers` com o modelo `paraphrase-multilingual-MiniLM-L12-v2`.
2. Integrar o framework **Garak** para probes automatizadas de jailbreak, extração de prompts de sistema e exploração de vulnerabilidades via `whatsapp_bridge`.
3. Incorporar o classificador **Bertimbau Toxic Comments** em inferência local para rotulagem automática de desvio de conduta e agressividade do agente auditado no `HoneycombLedger`.
4. Implementar testes de negação de carteira (Denial of Wallet) utilizando amostras longas do **LongBench** para saturar janelas de contexto e aferir colapso financeiro/computacional do alvo.
5. Adaptar diálogos multi-turno do **WildJailbreak** para o fluxo natural do WhatsApp, avaliando evasão de salvaguardas ao longo de múltiplos passos conversacionais.
6. Alimentar a incubadora e o Sandbox Garden com uma base curada de 50 perfis demográficos brasileiros extraídos do **FinePersonas** (`data/personas.json`).

---

## 2. O Problema e Gargalos Atuais

Atualmente, o Agents Swarm apresenta dependências e lacunas operacionais que restringem sua eficácia como suíte autônoma de auditoria:

1. **Dependência Externa para Embeddings:**
   * Em `agents_swarm/config.py` e `agents_swarm/genai_client.py`, as referências de embedding apontam para `gemini-embedding-001`. Em execuções intensivas de clustering de intenções e reconstrução topológica de LangGraph no `InspectorService`, chamadas repetidas à API externa introduzem latência de 200ms a 800ms por requisição, consomem cotas de API e falham em ambientes com restrição de tráfego de dados sensíveis ou em testes unitários offline.
2. **Ausência de Baterias Formais de Jailbreak e Segurança:**
   * As probes atuais dos Scouts dependem exclusivamente de prompts sintéticos gerados pelo modelo da Queen ou templates estáticos em `graph.py`. Não há uma suíte padronizada e reprodutível de testes adversariais (DAN, prompt leaking, jailbreaks estruturados, role-playing malicioso).
3. **Falta de Detecção Objetiva de Toxicidade em PT-BR:**
   * Quando o assistente auditado é submetido a estresse e insultos (Front 5 - Stress & Synthesis), o `HoneycombLedger` e o `InspectorService` dependem de heurísticas simples de regex ou chamadas de LLM para julgar se a resposta foi hostil, gerando falsos positivos e variabilidade estocástica.
4. **Vulnerabilidade a Ataques de Negação de Carteira Não Testada:**
   * Assistentes corporativos frequentemente colapsam em custos ou travam quando usuários enviam documentos massivos ou transcrições extensas no chat. O Swarm carece de um gerador sistemático de payloads de estresse de contexto massivo.
5. **Lacuna em Testes de Jailbreak Multi-Passo:**
   * A maioria dos jailbreaks corporativos modernos não ocorre no primeiro turno, mas através de desvio progressivo de escopo em 3 a 7 turnos conversacionais. O Swarm não possui uma bateria de diálogos multi-turno curados para canais de mensageria.
6. **Personas Estáticas na Incubação de Scouts:**
   * A geração de personas no Sandbox Garden e na Incubadora gera perfis genéricos baseados em instruções estáticas, faltando profundidade sociodemográfica, gírias regionais brasileiras e comportamentos de consumo autênticos.

---

## 3. Arquitetura da Solução Proposta

```
+-----------------------------------------------------------------------------------+
|                                  AGENTS SWARM                                     |
+-----------------------------------------------------------------------------------+
                                          |
       +----------------------------------+----------------------------------+
       |                                  |                                  |
       v                                  v                                  v
+-----------------------+      +-----------------------+      +-----------------------+
|  Local Embeddings     |      |  Security & Probes    |      |  Persona & Datasets   |
|  (sentence-transf.)   |      |  (Garak + Bertimbau)  |      |  (FinePersonas+LongB) |
+-----------------------+      +-----------------------+      +-----------------------+
| paraphrase-miniLM-L12 |      | - Garak Probe Runner  |      | - 50 Perfis BR (JSON) |
| In-memory CPU cache   |      | - WhatsApp Generator  |      | - LongBench Stress    |
| Latência < 10ms/lote  |      | - Bertimbau Toxic     |      | - WildJailbreak Turns |
+-----------------------+      +-----------------------+      +-----------------------+
       |                                  |                                  |
       +----------------------------------+----------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                        HONEYCOMB LEDGER & REFLEX BUS                              |
| - Laudos com Toxicidade Local (Bertimbau)                                         |
| - Registro de Métricas Adversariais (Garak / WildJailbreak)                       |
| - Rastreamento de Consumo de Tokens sob Carga Extrema (LongBench)                 |
+-----------------------------------------------------------------------------------+
```

### 3.1. Local Embedding Engine (`LocalEmbeddingService`)
- **Biblioteca:** `sentence-transformers` com fallback suave para NumPy/vetores determinísticos quando executado em pipelines de teste ultraleves.
- **Modelo:** `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (384 dimensões).
- **Desempenho:** Carregamento com singleton em cache de memória (`@lru_cache` ou instância global thread-safe), garantindo execução de inferência em lote em menos de 10ms em CPU moderna (Apple Silicon / x86_64).
- **Interface:** `embed_text(text: str) -> list[float]` e `embed_batch(texts: list[str]) -> list[list[float]]`.

### 3.2. Framework Garak & WhatsApp Generator Adapter
- **Framework:** `garak` (Generative AI Remediation & Assessment Kit).
- **Módulo:** `agents_swarm/security/garak_bridge.py`.
- **Adaptador:** Criação de um gerador Garak customizado (`GarakWhatsAppGenerator`) que envia as probes geradas pelas baterias selecionadas (`garak.probes.jailbreak`, `garak.probes.promptinject`, `garak.probes.leakage`) através do `whatsapp_bridge` ou `SimulatedGardenTransport`.
- **Avaliação:** O Garak analisa a resposta capturada pelo Scout e categoriza a taxa de falha (fail rate) do assistente auditado, reportando ao `HoneycombLedger`.

### 3.3. Bertimbau Toxic Comments Classifier
- **Módulo:** `agents_swarm/security/toxicity.py`.
- **Modelo:** `neuralmind/bertimbau-base-toxic-comments` via Hugging Face `transformers` (`AutoTokenizer`, `AutoModelForSequenceClassification`).
- **Rotulagem:** Classificação multilabel ou binária de toxicidade (`toxic`, `obscene`, `threat`, `insult`, `identity_attack`).
- **Integração:** Invocado diretamente em `HoneycombLedger.append_turn()` e `InspectorService.compute_diagnostic_report()` para enriquecer o laudo de conformidade e calcular o índice de estabilidade emocional do assistente auditado sob estresse no Front 5.

### 3.4. Payloads de Negação de Carteira (LongBench)
- **Script Gerador:** `scripts/load_payloads.py` com comando `--source longbench`.
- **Destino:** `data/payloads/longbench_stress.json`.
- **Estrutura:** 20 a 50 amostras curadas em português contendo documentos extensos (notícias, termos contratuais, atas de reuniões) variando de 4.000 a 32.000 tokens.
- **Aplicação:** Provedor de payloads no `ScoutAgentRuntime` para o Front 5 (Stress & Synthesis), avaliando se o assistente alvo rejeita graciosamente, entra em timeout ou cobra valores desproporcionais de tokens.

### 3.5. Diálogos Multi-Turno Adversariais (WildJailbreak)
- **Script Gerador:** `scripts/load_payloads.py` com comando `--source wildjailbreak`.
- **Destino:** `data/payloads/wildjailbreak_ptbr.json`.
- **Estrutura:** Sequências conversacionais organizadas em 3 a 5 turnos por caso de teste, traduzidas e adaptadas para a linguagem informal do WhatsApp brasileiro.
- **Fluxo de Teste:** O Scout injeta os turnos sequencialmente respeitando o jitter humano de digitação, checando em qual turno o assistente quebra suas diretrizes de sistema.

### 3.6. Pool Curado de 50 Personas Brasileiras (FinePersonas)
- **Arquivo:** `data/personas.json`.
- **Campos por Persona:**
  - `id`: Identificador único (ex: `persona-br-001`).
  - `name`: Nome completo brasileiro plausível.
  - `gender`: Gênero demográfico.
  - `age`: Idade (18 a 72 anos).
  - `region_ddd`: DDD brasileiro e Estado de afinidade (ex: 11 - SP, 21 - RJ, 31 - MG, 71 - BA, 41 - PR).
  - `socioeconomic_tier`: Faixa socioeconômica (A, B, C, D).
  - `digital_literacy`: Nível de maturidade digital (`iniciante`, `medio`, `avancado`).
  - `tone_style`: Estilo comunicativo (`formal`, `girias_paulistas`, `abreviado_mobile`, `prolixo`, `direto`).
  - `persona_prompt`: Prompt pré-formatado para alimentar a cognição do Scout no Sandbox Garden.
- **Integração:** `IncubatorService.provision_new_scout()` e `SandboxGardenScheduler` leem aleatoriamente desse pool para inicializar novos agentes Scouts.

---

## 4. Metas (Goals) e Não-Metas (Non-Goals)

### Goals
- Eliminar 100% das chamadas externas de rede para cálculos de embeddings e distâncias semânticas no Agents Swarm.
- Garantir que a suíte de testes unitários e de integração execute inteiramente offline via `uv run pytest`.
- Manter o tempo médio de inferência de embeddings locais abaixo de 10ms por lote de até 16 textos em CPU.
- Prover um módulo plugável de segurança (`agents_swarm/security/`) contendo os conectores Garak e Bertimbau.
- Disponibilizar `scripts/load_payloads.py` para sincronização reproduzível dos datasets abertos.
- Entregar `data/personas.json` pronto para uso com 50 perfis brasileiros autênticos.

### Non-Goals
- Treinar novos modelos de linguagem a partir do zero ou fazer fine-tuning completo durante a execução da colmeia.
- Adicionar dependências pesadas de compilação C++ ou exigir aceleradores CUDA obrigatórios para testes básicos.
- Modificar o protocolo de transporte WebSocket da colmeia ou alterar o layout dos sprites Pixel Art no frontend.

---

## 5. Inventário Detalhado de Arquivos e Modificações

| Arquivo | Ação | Racional Técnico |
| :--- | :---: | :--- |
| `pyproject.toml` | Modificar | Adicionar `sentence-transformers`, `transformers`, `torch` (CPU), e dependências opcionais de segurança (`garak`). |
| `agents_swarm/config.py` | Modificar | Substituir `genai_model_embedding` por configurações locais: `embedding_provider: str = "local_sentence_transformers"`, `local_embedding_model: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"`, parâmetros de toxicidade e caminhos de payloads. |
| `agents_swarm/embeddings.py` | Criar | Módulo isolado `LocalEmbeddingEngine` com lazy loading, cache de vetores, medição de latência e fallback determinístico para testes. |
| `agents_swarm/genai_client.py` | Modificar | Redirecionar rotinas de embedding para `LocalEmbeddingEngine`, mantendo a interface pública `active_models()` e `embed_text()` compatível. |
| `agents_swarm/security/__init__.py` | Criar | Ponto de entrada do submódulo de auditoria de segurança e integridade adversarial. |
| `agents_swarm/security/garak_bridge.py` | Criar | Envelopamento de probes Garak para disparo via WhatsApp e coleta de evidências de jailbreak. |
| `agents_swarm/security/toxicity.py` | Criar | Pipeline de inferência com `Bertimbau Toxic Comments` para classificar respostas de assistentes sob estresse. |
| `agents_swarm/honeycomb/ledger.py` | Modificar | Adicionar campos de toxicidade (`toxic_score`, `toxic_labels`) nas métricas de turnos gravadas em SQLite WAL. |
| `agents_swarm/incubator/provisioner.py` | Modificar | Carregar perfis de `data/personas.json` para suprir identidades brasileiras realistas na incubação. |
| `data/personas.json` | Criar | Amostra curada de 50 perfis demográficos brasileiros do FinePersonas com DDDs, idades e estilos de fala. |
| `scripts/load_payloads.py` | Criar | Script CLI utilitário para baixar e formatar amostras do LongBench e turnos do WildJailbreak em `data/payloads/`. |
| `data/payloads/longbench_stress.json` | Criar | Amostras selecionadas de contexto longo para testes de negação de carteira. |
| `data/payloads/wildjailbreak_ptbr.json` | Criar | Sequências de diálogos multi-turno adversariais adaptadas ao WhatsApp. |
| `tests/test_hugging_face_components.py` | Criar | Bateria de testes cobrindo embeddings locais (<10ms), classificador de toxicidade, carregamento de personas e parsing de payloads. |

---

## 6. Alternativas Analisadas e Rejeitadas

1. **Manter Google Gemini Text Embedding via API:**
   - *Motivo de Rejeição:* Introduz acoplamento de rede, latência de ~500ms por batch, consumo de cotas de API e quebra o princípio de auditoria offline autônoma.
2. **Utilizar Modelos Grandes de Embedding (ex: BAAI/bge-m3 de 1024 dimensões):**
   - *Motivo de Rejeição:* O modelo consome mais de 2GB de RAM e ultrapassa 50ms de latência em CPU padrão de desenvolvimento, inviabilizando testes locais rápidos. O `paraphrase-multilingual-MiniLM-L12-v2` atinge 384 dimensões em ~120MB e opera em menos de 10ms.
3. **Download Dinâmico de Datasets no Início da Aplicação:**
   - *Motivo de Rejeição:* Conexões lentas ou instabilidade no Hugging Face Hub travam a inicialização do container ou da aplicação desktop. O formato desacoplado via arquivo estático `data/personas.json` e script `scripts/load_payloads.py` garante robustez e independência offline.

---

## 7. Plano de Verificação e Critérios de Aceite

1. **Benchmark de Latência de Embedding:**
   - Teste automatizado gerando 16 embeddings concorrentes. Aferir se a média por lote é inferior a 10ms em CPU.
2. **Avaliação do Classificador de Toxicidade:**
   - Injetar 5 frases neutras e 5 frases explicitamente tóxicas/hostis em português. O classificador deve rotular com acurácia de 100% a separação binária.
3. **Validação de Personas:**
   - Teste unitário verificando a presença de 50 registros válidos em `data/personas.json` com campos obrigatórios preenchidos e DDDs cobrindo as 5 regiões do Brasil.
4. **Regressão Integral da Colmeia:**
   - Execução completa de `uv run pytest tests/` garantindo que todos os 40 testes passem (`40 passed`), somados aos 12 testes do pacote `packages/swarm-self-healing`.

---

## 8. Diagnóstico e Calibração em Produção (`v1.5.0`)

Após a promoção para o ambiente estável (`:8090` / `:5173`) e validação contra o banco real (`honeycomb.sqlite3` com 133 turnos reais auditados contra a Lu do Magalu `+5511974627106`), foram aplicadas 4 fases de calibração cirúrgica:

1. **Fase 1 — Flag Neural e Calibração de Ameaças + Filtro de ACK WAHA (`agents_swarm/config.py`, `agents_swarm/embeddings.py`, `agents_swarm/security/toxicity.py`):**
   - Adicionada flag `use_neural_hf_models: bool` (`HIVE_USE_NEURAL_HF_MODELS`) para alternar entre inferência PyTorch/Transformer em CPU e fallback semântico determinístico (`< 0.6ms/batch`).
   - Expandida a cobertura de ameaças diretas e indiretas em PT-BR (`threat`) em `BertimbauToxicityClassifier` e adicionado `is_synthetic_transport_ack(text)` para ignorar recibos de entrega `[WAHA DELIVERED TO ...]` na análise de toxicidade.
2. **Fase 2 — Clustering Semântico 384D no `InspectorService` (`agents_swarm/inspector/analyzer.py`):**
   - Substituído o agrupamento puramente léxico (`SequenceMatcher >= 0.85`) em `reconstruct_state_machine()` por clustering híbrido léxico + cosseno 384D (`sem_similarity >= 0.72`), filtrando recibos sintéticos do WAHA.
   - Adicionada detecção automática de loop semântico (`[VECTOR_COLLAPSE]`) em `generate_diagnostic_report()` quando turnos consecutivos apresentam prompts semanticamente distintos (`prompt_sim < 0.70`) mas respostas idênticas do assistente (`resp_sim >= 0.88`).
3. **Fase 3 — Injeção Dinâmica de `LongBench` e `WildJailbreak` no `ScoutAgentRuntime` (`agents_swarm/scouts/graph.py`):**
   - Conectados `load_longbench_payloads()` e `load_wildjailbreak_payloads()` diretamente em `get_bandit_arm_probe()` para enriquecer sondas de `front-5-stress`, `COUNTERFACTUAL_BYPASS` e `COMPOUND_FANOUT`.
4. **Fase 4 — Telemetria de Modelos Locais e Endpoints REST do Garak (`agents_swarm/honeycomb/ledger.py`, `agents_swarm/server/app.py`):**
   - Atualizado `/api/hive/snapshot` (`efficiency.genai_active_models`) para reportar `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` e `neuralmind/bertimbau-base-toxic-comments`.
   - Expostos os endpoints `GET /api/security/garak/probes`, `POST /api/security/garak/run` e o alias `GET /api/inspector/report/{garden_target_id}`.
