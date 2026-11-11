# Plano de melhorias antes da produção

A análise usa a linha Alpha `2.15.2`, com base no `main` `471ce5a` (`2.15.1`). O piloto será na Stable do macOS, em um host com acesso local, uma Scout, uma sessão de origem e um alvo controlado. O orçamento é de um envio real. Os P0 abaixo são requisitos pendentes de implementação ou ensaio. A aprovação depende da evidência de cada etapa. [Arquitetura e fluxos](ARQUITETURA_E_FLUXOS.md).

Na revisão de `2.12.0-alpha.3`, havia um backend Docker `2.0.0-alpha.4` em `:8090` e um bridge em `:3001`. O ensaio local posterior usou a `2.12.0-alpha.5` com transporte simulado. O piloto parte de um cofre dedicado em um macOS com as portas livres. Uma eventual migração de dados ou sessões do Docker precisa de ensaio próprio.

## P0.1 — Instalação, promoção e retorno à versão anterior

**Evidência e impacto.** O instalador tenta encerrar processos nas portas `:3001`, `:8090` e `:5173` antes de registrar os LaunchAgents. A promoção copia arquivos para a Stable antes de compilar o frontend e só aciona rollback automaticamente após falha do GET de onboarding. Erros de build ou reinício podem deixar a árvore Stable parcialmente atualizada. O onboarding também pode receber `401` se a chave estiver ativa e a chamada do script não enviar autenticação. [Instalador](../scripts/setup_mac_architecture.sh), [promoção](../scripts/promote.sh), [rollback](../scripts/rollback.sh).

**Ação e responsável.** Operação prepara um host macOS com portas livres e cofre de ensaio. Engenharia valida as dependências a partir dos locks e o build da versão candidata em área separada antes de trocar a árvore Stable. O procedimento deve manter a versão anterior disponível e restaurá-la se a troca, o reinício ou o smoke falhar. O ensaio usa transporte simulado e depende de dados sintéticos ou de cópia isolada, conforme o P0.2.

**Aceite.** Registrar uma instalação limpa, uma promoção bem-sucedida, uma falha de build antes da troca e uma falha de prontidão após a troca. Na última, repetir o smoke com a versão anterior. Usar 90 segundos como prazo inicial do smoke após cada reinício e registrar:

- `GET /api/hive/health` responde com `ok: true`. `GET /api/version` pela API direta (`:8090`) e pelo frontend (`:5173`) retorna a versão esperada e o mesmo `build_id`. A interface exibe a versão esperada e um deep link abre e recarrega com seus assets.
- `GET /api/v1/system/whats-new` retorna a versão e as notas esperadas do changelog da candidata. No ensaio, `POST /api/v1/system/update/check` com `{"simulate": true}` confirma o fluxo simulado da interface. A troca da versão instalada é verificada pelo procedimento de promoção.
- `/ws/hive` pela origem da UI entrega `SNAPSHOT_SYNC` em até 10 segundos. `GET /api/v1/system/preflight` informa o estado do SQLite e das dependências. Registrar IDs e estados dos checks, sem exportar o payload completo.
- O bridge responde em `:3001/health` e a sessão dedicada é confirmada no bridge e no onboarding antes do piloto. Bridge ou sessão indisponível bloqueia a sondagem. Falhas de Docker ou Langfuse são avaliadas separadamente do smoke principal. [Runbook macOS](MACOS_24x7_OPERATIONS_GUIDE.md), [preflight](../agents_swarm/preflight.py).

## P0.2 — Preservar e recuperar o cofre

**Evidência e impacto.** A inicialização standalone pode chamar o reset de calibração ao detectar um banco legado ou uma contagem de Scouts acima do limite. O reset apaga Gardens, missões, turnos, tarefas e outros registros. O rollback do aplicativo restaura arquivos e reinicia serviços, enquanto SQLite e credenciais de sessão ficam em um cofre separado. [Inicialização](../agents_swarm/server/app.py), [reset do ledger](../agents_swarm/honeycomb/ledger.py), [rollback](../scripts/rollback.sh).

**Ação e responsável.** Engenharia elimina a limpeza destrutiva automática no boot e mantém operações de calibração explícitas e restritas ao ambiente de ensaio. Operação mantém uma cópia consistente do SQLite, das configurações e dos arquivos de sessão com acesso restrito. Definir um procedimento de restauração separado, usando uma cópia fora do cofre ativo e sem conectar sessões reais durante o ensaio.

**Aceite.** Subir a candidata duas vezes sobre uma cópia representativa que acionaria o reset anterior. Verificar esquema compatível, integridade SQLite e preservação dos IDs e vínculos de Gardens, missões e turnos. Restaurar o backup em outro diretório e abrir o mesmo conjunto de dados com a versão prevista para recuperação. Registrar versão, ponto recuperado e tempo de restauração. A operação com cofre existente depende desse ensaio.

## P0.3 — Restringir acesso e limitar o envio

**Evidência e impacto.** O middleware HTTP usa `HIVE_API_KEY` quando configurada, enquanto `/ws/hive` aceita a conexão e envia o snapshot antes de qualquer validação de origem ou chave. A política atual descreve proteção para esse WebSocket. A rota de saúde do bridge também pode expor dados das sessões. A rota de pânico chamada pelo CLI e pela UI está ausente no backend Alpha, e parar a Queen afeta a campanha, que é separada da sondagem manual. O handler manual admite seleção alternativa e fallback simulado. Esses comportamentos impedem usar a configuração atual como contenção do piloto. [FastAPI](../agents_swarm/server/app.py), [transporte](../agents_swarm/bridge/whatsapp_client.py), [bridge](../whatsapp_bridge/server.mjs), [CLI](../scripts/hive_ctl.sh), [política de segurança](../SECURITY.md).

**Ação e responsável.** Engenharia mantém os serviços do piloto em loopback, valida a origem do WebSocket antes do snapshot e protege as ações administrativas. A UI local precisa continuar funcional com o controle habilitado. Manter campanhas e auto-start desarmados. Para o piloto, autorizar explicitamente a combinação de Garden, Scout, sessão e destino, rejeitar fallback e validar novamente no caminho de despacho. Reservar de forma atômica e persistente o orçamento de uma mensagem por execução. A parada deve ser verificada no ponto de envio, inclusive para uma execução que já começou. Operação valida as portas, a conta de origem e a autorização do alvo. Revisar as garantias técnicas da política de segurança contra os controles efetivos antes da liberação.

**Aceite.** Em simulação com transporte instrumentado, comprovar um envio no caso válido e zero envios para Garden, Scout, sessão ou destino inválido, sessão desconectada, fallback ou disparo desarmado. Repetir o mesmo identificador em paralelo e depois de reiniciar. A soma permanece em um envio, inclusive se houver timeout com resultado desconhecido. Validar a UI local, a rejeição de origem não autorizada antes de receber o snapshot e a rejeição de chamadas administrativas sem acesso. Essa etapa depende de um cofre com persistência preservada.

## P0.4 — Aprovar o primeiro piloto com evidência real

**Dependências e responsável.** Operação executa somente após a aprovação dos P0.1 a P0.3, com uma conta de origem e um agente alvo dedicados e autorizados. Engenharia confirma os pontos de observação no bridge, no Honeycomb e na interface. O alvo deve responder `SWARM-PONG <id>` ao receber `SWARM-PING <id>`, com identificador novo e conteúdo sintético.

**Procedimento e evidência.** Na Stable, confirmar versão, sessão dedicada, orçamento e parada. Disparar a sondagem manual uma vez e exigir a mesma correlação no envio do bridge, na recepção pelo alvo, na resposta, em um único turno do Honeycomb e na exibição na UI. O transporte atual tem uma janela nominal de 26 segundos para receber a resposta. O registro operacional inclui versão, identificador, horários, duração, contagens e resultado por etapa, com referências opacas. Usar um ambiente restrito e dados sintéticos para validar separadamente a ingestão do `trace_id` no Langfuse. Um trace pode existir no modo simulado e pode incluir mensagens, por isso a telemetria é evidência complementar. [Sondagem manual](../agents_swarm/server/app.py), [transporte](../agents_swarm/bridge/whatsapp_client.py), [telemetria](../agents_swarm/observability.py).

**Aceite e parada.** Aprovar com exatamente um envio e uma resposta confirmados, um turno correspondente e a UI atualizada. Reprovar em caso de timeout, marcador de espera, fallback, duplicidade ou divergência de sessão, destino ou evidência. Desarmar o despacho e conciliar o estado com o bridge antes de autorizar qualquer execução futura. Falha de prontidão que indique regressão da versão segue o rollback ensaiado no P0.1.

## P1 — Ampliar o escopo após o piloto

| Melhoria | Evidência e impacto | Responsável e dependências | Aceite |
| --- | --- | --- | --- |
| Campanhas supervisionadas | A Queen tenta aguardar o cálculo de progresso passando um ID. O ledger recebe um `GardenRecord` e retorna de forma síncrona. A falha pode aparecer após o despacho. [Queen](../agents_swarm/queen/controller.py), [ledger](../agents_swarm/honeycomb/ledger.py). | Engenharia, após os P0. Operação valida uma janela própria com teto de ondas e mensagens. | Testar passo único, limite, conclusão e parada em simulação. Só então homologar uma campanha limitada com o alvo controlado. |
| Respostas tardias | A janela nominal do transporte pode encerrar antes da resposta do alvo. [Transporte](../agents_swarm/bridge/whatsapp_client.py). | Engenharia, após a correlação e a reserva persistente do piloto. | Uma resposta tardia pode ser associada ao envio original sem novo envio, duplicação do turno ou aprovação baseada no marcador de espera. |
| Homologação do Docker | A imagem usa `uv.lock`, o lockfile do frontend e o changelog. A operação em Docker exige validar a instalação, os volumes e a recuperação. [Dockerfile](../Dockerfile), [Compose](../docker-compose.yml). | Engenharia e operação. A homologação Docker tem ambiente, volumes e rollback próprios. | Em checkout limpo, construir as imagens, subir com volumes de ensaio e confirmar versão, notas da release, UI, WebSocket e persistência após reinício. |

**Decisão de liberação.** Engenharia e operação registram a evidência de cada P0 na revisão da candidata. Uma etapa pendente bloqueia a ida para produção. O piloto libera apenas o fluxo de um envio controlado. Campanhas e demais capacidades P1 entram em liberações próprias.

## Governança de Pull Requests, Revisão por IA e Versionamento

Para garantir que nenhuma alteração entre na `main` ou na árvore Stable sem validação técnica e aprovação do gestor (`@hugosnascimento`):

1. **Fluxo via Pull Request (Sem Merge Direto sem Aprovação):**
   - Toda evolução (inclusive documentação, scripts e correções P0/P1) deve ser submetida via branch dedicada (`feat/...`, `fix/...`, `docs/...`) e Pull Request.
   - Os hooks locais em `.githooks/` (`pre-commit`, `commit-msg` e `pre-push`) bloqueiam commits fora do padrão Conventional Commits, testes quebrados e pushes diretos acidentais na `main`.
2. **Proibição de Bump Manual de Versão em PRs:**
   - Pull Requests **não devem** alterar `VERSION` nem `VERSIONS.json` manualmente (o workflow `ci.yml` bloqueia automaticamente PRs que toquem nesses arquivos).
   - O incremento SemVer, o `CHANGELOG.md` e a tag Git são gerados exclusivamente após o merge na `main` pelo workflow `.github/workflows/semver-release.yml` ou pelo script `./scripts/auto_commit_release.sh`.
3. **Revisão Automática na Nuvem (`PR-Agent` + `Gemini 3.8 Flash`):**
   - Todo PR aberto aciona `.github/workflows/pr-agent.yml` (`the-pr-agent/pr-agent@main` com `gemini/gemini-3.8-flash` em `pt-BR`), publicando em ~30 segundos o resumo (`/describe`), a auditoria de riscos (`/review`) e sugestões de código (`/improve`).
   - O merge na `main` ocorre somente após CI verde, parecer do PR-Agent e aprovação final do Code Owner (`@hugosnascimento`).
