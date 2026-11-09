# Plano de melhorias para testar o Agents Swarm em produção

O objetivo é comprovar que a instância Stable no macOS está íntegra após uma promoção e, em uma execução separada, que uma mensagem real percorre o Agents Swarm até um agente de teste controlado e volta como evidência no Garden. A referência é o código da `2.12.0-alpha.2`. Os limites de tempo abaixo são critérios iniciais para o teste, sujeitos a ajuste após a primeira medição. [Arquitetura e fluxos](ARQUITETURA_E_FLUXOS.md).

## P0 — Validar a Stable a cada promoção

O release passou a exigir resolução de dependências, Ruff e pytest em modo simulado. Já a promoção ainda usa o sucesso HTTP de `/api/onboarding/status` como critério final. Um `200` nessa rota pode coexistir com frontend indisponível, WebSocket quebrado ou bridge desconectado. Se `HIVE_API_KEY` estiver ativa, a chamada atual pode receber `401` porque o script não envia a chave. [Hook de pré-commit](../.githooks/pre-commit), [promoção atual](../scripts/promote.sh), [pipeline de CI](../.github/workflows/ci.yml).

**Procedimento proposto.** Registrar a versão desejada e a versão em execução antes da promoção. Confirmar que a promoção gerou a cópia de rollback e o backup antes de aprovar a nova versão. Após o reinício, realizar as verificações abaixo no host da Stable, com prazo inicial de 90 segundos para recuperar o serviço. Rodar o smoke sem disparar sondagens, parear contas ou alterar configurações.

| Verificação | Evidência esperada |
| --- | --- |
| Backend e proxy | `GET /api/hive/health` em `:8090` responde com `ok: true`. `GET /api/version` em `:8090` e em `:5173` retorna a versão esperada e o mesmo `build_id`. Usar a versão como referência de release, pois o `git_sha` pode estar ausente no diretório sincronizado. |
| Diagnostics | Consultar `GET /api/v1/system/preflight` com autenticação de operador quando configurada. Conferir `healthy` e os estados individuais de `database`, `credentials`, `docker`, `langfuse` e `whatsapp_bridge`. Registrar apenas o ID e o estado de cada check. |
| Frontend | A abertura direta de `http://127.0.0.1:5173/gardens/sandbox` carrega a SPA, um asset do build e a tela do Garden. Um recarregamento mantém a rota funcional. |
| WebSocket | `ws://127.0.0.1:5173/ws/hive` abre e entrega `SNAPSHOT_SYNC` em até 10 segundos, com um payload compatível com o snapshot. Registrar o tipo do evento e o tempo de resposta. |
| Bridge e sessão | `GET http://127.0.0.1:3001/health` responde com `ok: true`. A sessão dedicada aparece como `CONNECTED` no bridge e no onboarding da Scout de teste, usando autenticação de operador quando configurada. Registrar apenas a disponibilidade do serviço e o estado da sessão. |

**Decisão e interrupção.** Falha persistente do backend, banco, build, proxy, deep link ou WebSocket bloqueia o deploy. Acionar o rollback do aplicativo e repetir o smoke comparando com a versão anterior. O preflight pode retornar `healthy: true` com alertas de credenciais, Docker ou Langfuse, ou com o bridge indisponível. Tratar cada dependência pelo check correspondente. Uma falha isolada do bridge ou da sessão dedicada bloqueia o teste de WhatsApp. Uma falha isolada do Langfuse bloqueia a validação de telemetria. Se a promoção reiniciou ou alterou o bridge, confirmar a recuperação desse serviço separadamente. Preservar os snapshots do cofre e tratar eventual restauração de dados como operação independente. [Preflight](../agents_swarm/preflight.py), [guia de operação](MACOS_24x7_OPERATIONS_GUIDE.md), [rollback](../scripts/rollback.sh).

## P0 — Preparar o isolamento do teste real

O handler de sondagem pode selecionar outra Scout quando o identificador informado é inválido, tentar resolver outra sessão durante a reconexão ou usar simulação. O transporte também tem caminhos de fallback próprios. A interface e o CLI chamam `POST /api/queen/panic`, mas essa rota está ausente no backend da revisão. Parar a campanha pela rota existente interrompe a campanha da Queen, enquanto a sondagem manual tem outro caminho de envio. [Handler de sondagem e rotas da Queen](../agents_swarm/server/app.py), [transporte](../agents_swarm/bridge/whatsapp_client.py), [CLI](../scripts/hive_ctl.sh).

**Procedimento proposto.** Criar um modo explícito de teste com Garden dedicado, uma Scout vinculada a uma conta de origem dedicada e um destino que pertença ao agente de teste. Antes de qualquer chamada de envio, validar a combinação de Garden, sessão e destino contra uma lista de permissão do teste. Revalidar no caminho que entrega a mensagem ao bridge e abortar se a sessão, o destino ou o transporte efetivo divergir. A execução usa um identificador único e uma reserva atômica com orçamento de uma mensagem, inclusive para requisições concorrentes. Manter a reserva se o resultado do envio ficar incerto. O mecanismo de contenção precisa poder desarmar o envio do teste no ponto de despacho. Agendar a execução com a campanha parada e a inicialização automática desabilitada.

**Evidência esperada.** Em ambiente simulado, demonstrar que a combinação válida produz exatamente um envio capturado. Garden ou destino incorreto, Scout desconhecida, sessão desconectada, troca para outra sessão, fallback e mecanismo desarmado produzem zero envios. Repetição sequencial ou concorrente do identificador e timeout após possível aceitação pelo bridge mantêm o total em um envio. Verificar também que a execução permanece restrita ao Garden dedicado e que o alvo padrão da Stable continua disponível para a operação habitual.

**Decisão e interrupção.** Avançar apenas depois de registrar os resultados da suíte de isolamento e verificar o acionamento da contenção. Na janela de produção, divergência de configuração, campanha ativa ou perda da sessão dedicada bloqueia o disparo. Um timeout ou estado de envio desconhecido encerra a tentativa e exige conciliação antes de abrir outra execução.

## P1 — Comprovar o caminho real com um alvo controlado

**Procedimento proposto.** Após aprovação das duas etapas P0, usar uma única execução com texto sintético como `SWARM-PING <id>` e configurar o agente de teste para devolver `SWARM-PONG <id>` na mesma conversa. Usar a sessão dedicada e começar pelo caminho de sondagem de uma frente, com texto fixo e orçamento de um envio. Isso permite testar o canal com uma resposta verificável antes de exercitar campanhas ou geração de mensagens por LLM.

**Evidência esperada.** Aprovar somente se todos os sinais abaixo pertencerem à mesma execução:

1. O bridge registra um único envio real pela sessão dedicada e uma resposta correspondente do alvo. O agente controlado confirma o identificador recebido. A janela padrão do transporte é de até 26 segundos para coletar a resposta.
2. O Honeycomb registra um único turno associado ao Garden e à Scout de teste, com a resposta esperada. O Inspector incorpora o turno e a interface mostra a interação após a sincronização do snapshot, dentro do prazo total inicial de 90 segundos.
3. O registro operacional contém versão, `build_id`, identificador da execução, horário, duração, origem real ou simulada, contagens e resultado por etapa. Usar referências opacas para eventos de transporte e persistência. Manter números, QR codes, credenciais e conteúdo de conversas fora do registro exportado.

Validar a telemetria separadamente quando estiver habilitada. Com o Langfuse em ambiente restrito, usar entradas e respostas sintéticas e conferir se o `trace_id` do turno corresponde a um trace recebido. Um ID ou link no Honeycomb pode existir mesmo sem ingestão, e a ingestão também ocorre para sondagens simuladas. A evidência de envio real vem do bridge e da confirmação do alvo. Os traces são marcados como públicos pelo código atual, por isso a captura com conversas reais depende de controles verificados de acesso e mascaramento. [Observabilidade](../agents_swarm/observability.py), [operação do Langfuse](MACOS_24x7_OPERATIONS_GUIDE.md#8-diagnostics-e-langfuse).

**Decisão e interrupção.** Resposta ausente, marcador de entrega sem resposta, simulação, duplicidade ou divergência entre bridge, ledger e interface reprovam a execução. Desarmar o teste e verificar se o bridge aceitou o envio antes de considerar uma nova tentativa. Uma falha de dependência fica registrada como bloqueio do teste. Uma regressão atribuída à promoção segue a decisão de rollback do P0.

Depois da primeira execução aprovada, validar separadamente três falhas com o alvo controlado e a mesma contenção:

| Cenário | Critério de aceitação |
| --- | --- |
| Resposta tardia | A janela termina sem aprovar a execução. A resposta posterior permanece correlacionável à tentativa original, sem disparo adicional ou validação com marcador de entrega. |
| Sessão desconectada | O despacho é bloqueado com zero envios e a evidência identifica a indisponibilidade da sessão dedicada. |
| Provedor de LLM indisponível | Uma checagem separada do gateway com entrada sintética distingue o erro ou fallback do sucesso do canal. O teste do gateway não dispara uma mensagem de WhatsApp. |

A equipe de desenvolvimento implementa e testa os bloqueios em ambiente isolado. A operação registra o smoke a cada promoção e executa o teste real na janela combinada após aprovação dos dois P0. O roteiro e as evidências passam a integrar a revisão da release. [Gateway de LLM](../agents_swarm/genai_client.py), [critérios de segurança do projeto](../SECURITY.md).
