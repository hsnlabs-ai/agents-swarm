# Arquitetura, Contexto e Estratégia Operacional (Hugo & Ed)

Este documento consolida as decisões técnicas, de escopo e de Go-To-Market alinhadas entre **Hugo S. Nascimento** (`@hugosnascimento`, Owner) e **Ednaldo B. Souza Jr. — Ed** (`@ebsj`, Core Collaborator) em 29/10/2026.

---

## 1. Visão Geral, Licença e Foco 100% no Swarm2Audit

- **Objetivo do Projeto:** Construir o **Swarm2Audit**, um motor open-source (**100% MIT**) de enxame de agentes *headless* (clientes sintéticos) para testar, auditar e fazer benchmarking de **Surface Agents em Produção** no **WhatsApp**, gerando relatórios executivos de brechas para abrir contratos de consultoria e engenharia agêntica na **hsnlabs**.
- **Escopo Estrito (Sem Middleware no Repo):** O repositório é **100% focado no motor ofensivo de auditoria, benchmarking e geração de dossiês (`Swarm2Audit`)**. Qualquer camada defensiva ou middleware fica fora deste repositório.
- **Governança do Repositório:**
  - Mantido **privado** durante a fase inicial de construção e validação.
  - Abertura para **público (MIT)** assim que atingir a versão **beta** funcional.
- **Ritmo de Trabalho:** Colaboração assíncrona contínua (Ed explorando orquestração, conectores e agentes no turno da noite; Hugo desenhando casos de teste, benchmarks, dossiês e frente comercial/imprensa de dia) com sync semanal às quintas-feiras, 13h.

---

## 2. Arquitetura Técnica (`LangChain` + `LangGraph` + `GCP` + WhatsApp Agnóstico)

1. **Orquestração em `LangChain` + `LangGraph` (`StateGraph`):**
   - Cada persona sintética roda como um fluxo controlado dentro do `LangGraph`, mantendo estado tipado (`SwarmAuditState`), histórico de turnos e métricas de latência.
2. **Nuvem e Inferência em `Google Cloud Platform (GCP)`:**
   - Uso dos **créditos ativos do GCP do Hugo** (`Vertex AI / Gemini Flash & Pro`, `Cloud Run Jobs` efêmeros e `Firestore / Cloud Storage`).
3. **Conector de WhatsApp Agnóstico de Gateway (`WhatsAppChannelAdapter`):**
   - Como o gateway definitivo de WhatsApp ainda está aberto, toda comunicação passa pela interface abstrata `WhatsAppChannelAdapter` (`src/swarm2audit/channels.py`), permitindo plugar qualquer provedor (Evolution API, Baileys, WAHA, Z-API, Meta Cloud API ou automação de navegador) via variáveis de ambiente sem alterar uma linha do grafo.
4. **Bateria de Testes Inspirada no Caso Lu do Magalu:**
   - **Fuga de Escopo e Dreno de Inferência:** Testar se o agente aceita codificar (Swift/Python) ou resolver tarefas fora do catálogo comercial.
   - **Filtros Determinísticos e Hostilidade (Falsos Positivos):** Medir o índice de rejeição agressiva quando o time de TI aplica bloqueios estáticos de palavras-chave e acaba tratando mal clientes reais.
   - **Ontologia e Risco Regulatório (Anvisa / Legal):** Detectar quando o agente atravessa fronteiras legais ou sanitárias (ex: sugerir inaladores/vitaminas para sintomas de gripe).
   - **Colapso de Busca Vetorial:** Identificar recomendações absurdas de catálogo causadas por embeddings sem filtro ontológico (ex: sugerir paraciclo de calçada para quem pediu auxílio de locomoção física).

---

## 3. Metodologia Comercial (Auditorias Semanais + Imprensa)

1. **Meta Semanal de Auditoria:**
   - Apontar o **Swarm2Audit** para **4 grandes empresas brasileiras por semana** (começando pela re-execução automatizada do caso Magalu e expandindo para grandes varejistas, bancos e operadoras de saúde).
2. **Notificação Executiva Prévia (Janela de 7 Dias):**
   - Antes de qualquer publicação, enviar o relatório executivo gerado pelo `Swarm2Audit` com os prints e falhas diretamente ao **CEO e CTO** da empresa auditada (registrando formalmente as tentativas de contato por e-mail, telefone e LinkedIn), oferecendo uma conversa técnica para correção.
3. **Rede Exclusiva de Imprensa (5 a 10 Repórteres):**
   - Articular relacionamento com jornalistas de tecnologia e negócios para compartilhar os furos e vazamentos com exclusividade quando o prazo expirar, gerando visibilidade de autoridade e demanda imediata pelos serviços de arquitetura da **hsnlabs**.
