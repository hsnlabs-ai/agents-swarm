# Desacoplamento do Mecanismo de Autocura e Homeostase (Swarm Self-Healing)

* **Autor:** Hugo S. Nascimento (`@hugosnascimento`) — Founder & CPTO, hsnlabs
* **Data:** 2026-11-02
* **Target Issue/Card:** Trello #20215 (`9dBdoCL0`)
* **Target Package:** `packages/swarm-self-healing`

## Overview

Este documento consolida a hipótese arquitetural e a especificação de desacoplamento do motor de autocura, homeostase cirúrgica e prevenção de banimento do ecossistema Agents Swarm para uma biblioteca open source standalone (`swarm-self-healing`, mantida pela hsnlabs sob licença MIT).

Ao contrário de frameworks convencionais de multi-agentes que tratam agentes como instâncias efêmeras e descartáveis, operações de auditoria de superfície em canais reais (WhatsApp, Signal, RCS, Web Chat) operam sob severas restrições de credenciais e custos de infraestrutura: identidades E.164, sessões criptográficas Double Ratchet, custos de SMS OTP e reputação de rede em proxies residenciais.

O objetivo do `swarm-self-healing` é isolar esses padrões de resiliência e estabilização homeostática em uma biblioteca Python pura, sem acoplamento a drivers de mensageria específicos, com suporte direto a ledgers SQLite WAL e memória.

## Analysis

1. **Loop Determinístico de Homeostase:** A classe `HomeostasisController` monitora a população ativa em relação a um alvo configurável, promovendo agentes em reserva (`STANDBY_READY`) para missões ativas em menos de 5 segundos quando o titular sofre bloqueio ou atinge o limiar de calor.
2. **Termômetro de Exposição e Resfriamento (`HeatEngine`):** Calcula a pontuação de estresse térmico (`heat_score`) de cada agente com base na taxa de mensagens, duração de sessões e tempo de descanso. Se o calor atingir 0.70, o agente é preventivamente rotacionado para resfriamento no Sandbox Garden antes de gatilhos anti-spam da plataforma alvo.
3. **Câmara de Recuperação e Renovação Criptográfica (`RecoveryChamber`):** Gerencia a reciclagem de identidades em quarentena (`QUARANTINED`), renovando pares de chaves e limpando estados de sessão corrompidos.
4. **Guarda de Continuidade de Rede (`NetworkAffinityGuard`):** Valida consistência de conexão por ASN e sub-rede regional `/24`. Agentes não trocam de provedor ou país bruscamente no meio de uma missão, evitando gatilhos de segurança de rede.
5. **Disjuntores Automáticos de Infraestrutura (`ResourceCircuitBreaker`):** Implementa máquina de estados de três vias (`CLOSED`, `OPEN`, `HALF_OPEN`) para proteger cotas exauridas de SMS OTP, tráfego de proxy residencial e tokens de modelos fundacionais, prevenindo tempestades de tentativas de reposição.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  - Criação do pacote `packages/swarm-self-healing` com build `hatchling` e dependências enxutas (`pydantic>=2.7.0`, `aiosqlite>=0.20.0`).
  - Isolar `HomeostasisController`, `HeatEngine`, `RecoveryChamber`, `NetworkAffinityGuard` e `ResourceCircuitBreaker`.
  - Suíte de testes dedicada com cobertura de failover concorrente em menos de 5 segundos.
  - Integração limpa no `agents-swarm` como dependência interna modular.
  - Documentação da arquitetura e guia de integração.
* **Out-of-Scope Non-Goals:**
  - Código de conexão com provedores específicos de proxy ou gateways de SMS (deve aceitar adaptadores ou callbacks).
  - Lógica de inferência ou prompts dos agentes.
  - Interfaces visuais de usuário ou menus no frontend.

## Alternatives Weighed

* **Manter a Lógica Embutida no Monólito `agents-swarm`:** Rejeitado. Impede o reuso em novas aplicações de engenharia agêntica da hsnlabs (como AGGIA 2.0 e agentes de voz) e dificulta a evolução independente da camada de estabilização.
* **Utilizar Celery ou Ferramentas Pesadas de Orquestração:** Rejeitado. Introduz nós adicionais de infraestrutura (Redis/RabbitMQ) e quebra a garantia de colmeia autocontida em SQLite WAL.
* **Orquestração Puramente Guiada por LLM:** Rejeitado por custo cumulativo de tokens, latência imprevisível e ausência de determinismo estrito em situações de falha.

## Key Decisions & Staging for Next Steps

* **Decisão 1:** A biblioteca terá arquitetura de portas e adaptadores (`Hexagonal Architecture`), operando contra interfaces assíncronas para persistência de estado e eventos.
* **Decisão 2:** O design formal será salvo em `docs/designs/swarm_self_healing.md` e revisado através do protocolo EGM Goldfish.
* **Decisão 3:** A codificação e execução dos testes será conduzida diretamente no Anti Gravity a partir do plano consolidado neste EGM.