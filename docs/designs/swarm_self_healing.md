# Desacoplamento do Mecanismo de Autocura e Homeostase (Swarm Self-Healing)

* **Autor:** Hugo S. Nascimento (`@hugosnascimento`) — Founder & CPTO, hsnlabs
* **Status:** Aprovado pós-revisão Goldfish (EGM Resolution Spec)
* **Data:** 2026-11-02
* **Target Issue/Card:** Trello #20215 (`9dBdoCL0`) — "desacoplar self-healing de enxames"
* **Target Package:** `packages/swarm-self-healing` (`swarm-self-healing`)

---

## 1. Overview

O **Swarm Self-Healing** (`swarm-self-healing`) é uma biblioteca Python standalone de alta performance (licença MIT, mantida pela **hsnlabs**) que isola e desacopla as políticas de autocura determinística, homeostase populacional, rotação preventiva por estresse térmico, guarda de afinidade de rede e disjuntores de exaustão do ecossistema **Agents Swarm**.

Diferente de frameworks como CrewAI, AutoGen ou LangGraph, que tratam agentes como processos efêmeros e descartáveis, operações de auditoria em canais conversacionais reais (WhatsApp, Signal, RCS, Web Chat) dependem de recursos físicos escassos e de alto custo:
1. Identidades E.164 autênticas com histórico e reputação operacionais.
2. Sessões criptográficas baseadas em chaves privadas e Double Ratchet.
3. Custos monetários e fricção de aquisição de SMS OTP.
4. Afinidade estrita de proxies residenciais por ASN e sub-rede `/24`.

O `swarm-self-healing` encapsula essas políticas em uma biblioteca pura, testável offline, sem acoplamento a gateways de mensageria específicos, operando sobre interfaces abstratas (*Ports*) para persistência e provisionamento.

---

## 2. Goals vs. Non-Goals

### 2.1. Goals
* **Isolamento de Políticas Puras:** Extrair os algoritmos de homeostase, rotação por calor, afinidade DHCP `/24` e disjuntores para `packages/swarm-self-healing` sem dependência obrigatória de banco ou rede.
* **Compatibilidade Canônica com o Monólito:** Reutilizar ou mapear 1:1 os contratos de `ScoutState`, `CircuitBreakerState` e `IdentityTriad` existentes no `agents_swarm`, garantindo que os 34 testes do monólito permaneçam passando.
* **Failover Determinístico Sub-5s:** Algoritmo atômico de seleção e promoção de reservas em `STANDBY_READY` com transição garantida em menos de cinco segundos.
* **Resfriamento Discreto e Histerese Térmica:** Cálculo determinístico de `heat_score` com limiar de rotação preventiva em `0.70` e retorno à prontidão em `0.15`.
* **Guarda DHCP de Três Níveis:** Validação de rede que aceita renovação de IP legítima na mesma sub-rede `/24` e mesmo ASN sem disparar alarmes falsos de evasão.
* **Disjuntores Isolados com Destravamento Seguro:** Proteção contra tempestades de provisionamento para SMS OTP, proxy e LLM, com suporte a destravamento operacional (`unlock`).

### 2.2. Non-Goals
* Não implementa drivers de WhatsApp, Baileys ou navegadores (permanecem no monólito ou em bridges de transporte).
* Não realiza criptografia Signal ou gerenciamento de chaves Fernet (responsabilidade do `IdentityVault`).
* Não inclui servidor HTTP, WebSocket ou componentes de interface visual.
* Não impõe dependência obrigatória de banco de dados no core da biblioteca (utiliza *Ports* abstratas).

---

## 3. Alternatives Considered

1. **Manter Código no Monólito `agents-swarm`:**
   * *Rejeitado:* Impede o reuso em novos projetos da hsnlabs (AGGIA 2.0 na Caju, agentes de voz Pipecat), dificulta testes de estresse com 50+ concorrências e impede a publicação da biblioteca open source no ecossistema da hsnlabs.
2. **Uso de Bibliotecas Genéricas de Resiliência (`pybreaker`, `tenacity`):**
   * *Rejeitado:* Bibliotecas genéricas cobrem apenas retentativas de chamadas de rede e disjuntores booleanos simples; não compreendem a semântica biomimética de esquadrões de agentes, rotação por calor metabólico nem afinidade de sub-redes residenciais.
3. **Distribuição de Estado via Redis / Kafka:**
   * *Rejeitado:* Viola o axioma de arquitetura local e zero-dependência externa do Agents Swarm, que opera de forma embarcada em SQLite WAL no macOS.

---

## 4. Arquitetura da Solução e Interfaces (Ports)

A biblioteca é estruturada sob Arquitetura Hexagonal, desacoplando regras de sobrevivência dos mecanismos de persistência:

```
+-----------------------------------------------------------------------------------+
|                        SWARM SELF-HEALING ARCHITECTURE                            |
+-----------------------------------------------------------------------------------+
                                          |
       +----------------------------------+----------------------------------+
       |                                  |                                  |
       v                                  v                                  v
+-----------------------+      +-----------------------+      +-----------------------+
| HomeostasisController |      |      HeatPolicy       |      | NetworkAffinityGuard  |
| - Failover sub-5s     |      | - Delta discreto      |      | - ASN consistente     |
| - População alvo      |      | - Saturação [0.0, 1.0]|      | - Tier 2 DHCP /24     |
| - Promoção de reserva |      | - Rotação >= 0.70     |      | - Bloqueio de salto   |
+-----------------------+      +-----------------------+      +-----------------------+
       |                                  |                                  |
       +----------------------------------+----------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                           RESOURCE CIRCUIT BREAKER                                |
| - Estados: CLOSED, OPEN_SMS_EXHAUSTED, OPEN_PROXY_EXHAUSTED, OPEN_LLM_QUOTA        |
| - Proteção anti-tempestade (alerta único, zero loops de provisionamento)          |
| - Reset operacional via unlock()                                                  |
+-----------------------------------------------------------------------------------+
                                          |
                                          v  [Ports Injetadas]
+-----------------------------------------------------------------------------------+
|  SwarmLedgerPort: list_scouts(), transition_state(), promote_standby()             |
|  ScoutProvisionerPort: provision_scout()                                          |
+-----------------------------------------------------------------------------------+
```

---

## 5. Modelos, Contratos Tipados e Exceções

### 5.1. Modelos de Domínio (`swarm_self_healing/models.py`)

```python
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field
from datetime import datetime, UTC

class ScoutState(str, Enum):
    INCUBATING = "INCUBATING"
    STANDBY_READY = "STANDBY_READY"
    SANDBOX_MATURING = "SANDBOX_MATURING"
    ACTIVE_EXTERNAL = "ACTIVE_EXTERNAL"
    QUARANTINED = "QUARANTINED"
    RETIRED = "RETIRED"

class CircuitBreakerState(str, Enum):
    CLOSED = "CLOSED"
    OPEN_SMS_EXHAUSTED = "OPEN_SMS_EXHAUSTED"
    OPEN_PROXY_EXHAUSTED = "OPEN_PROXY_EXHAUSTED"
    OPEN_LLM_QUOTA = "OPEN_LLM_QUOTA"
    OPEN_MANUAL_PANIC = "OPEN_MANUAL_PANIC"

class AffinityVerificationResult(str, Enum):
    EXACT_MATCH = "EXACT_MATCH"
    DHCP_SUBNET_RENEWED = "DHCP_SUBNET_RENEWED"
    AFFINITY_MISMATCH = "AFFINITY_MISMATCH"

class NetworkFingerprint(BaseModel):
    model_config = ConfigDict(frozen=True, validate_assignment=True)
    ip_address: str
    asn: str  # ex: "AS28573"
    subnet_24: str  # ex: "198.51.100"

class AgentSurvivalProfile(BaseModel):
    model_config = ConfigDict(validate_assignment=True)
    scout_id: str
    state: ScoutState
    heat_score: float = Field(default=0.0, ge=0.0, le=1.0)
    last_verified_ip: str | None = None
    last_verified_asn: str | None = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    last_interaction_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

class HomeostasisTickSummary(BaseModel):
    tick_number: int
    promoted_from_standby: int = 0
    preventively_cooled: int = 0
    newly_incubated: int = 0
    circuit_breaker_state: CircuitBreakerState = CircuitBreakerState.CLOSED
```

### 5.2. Interfaces Abstratas (*Ports*) (`swarm_self_healing/protocols.py`)

```python
from typing import Protocol, runtime_checkable

@runtime_checkable
class SwarmLedgerPort(Protocol):
    async def get_scouts_by_state(self, states: list[ScoutState]) -> list[AgentSurvivalProfile]: ...
    async def transition_scout_state(self, scout_id: str, new_state: ScoutState, reason: str) -> None: ...
    async def promote_standby_for_mission(self, mission_id: str) -> AgentSurvivalProfile | None: ...
    async def update_scout_heat(self, scout_id: str, heat_score: float) -> None: ...

@runtime_checkable
class ScoutProvisionerPort(Protocol):
    async def provision_new_scout(self) -> AgentSurvivalProfile: ...
```

### 5.3. Exceções de Domínio (`swarm_self_healing/exceptions.py`)

* `SwarmSelfHealingError`: Exceção base da biblioteca.
* `StandbyPoolExhaustedError`: Lançada ou sinalizada quando não há agentes em `STANDBY_READY` para failover.
* `CircuitBreakerTrippedError`: Lançada ao tentar provisionar sob disjuntor em estado `OPEN_*`.
* `ProxyAffinityMismatchError`: Lançada quando ocorre salto de ASN ou salto fora do prefixo `/24`.

---

## 6. Motores de Sobrevivência e Lógica de Negócio

### 6.1. `HeatPolicy` (`swarm_self_healing/policies.py`)
* **Gatilho de Rotação:** $\text{heat\_score} \ge 0.70 \implies$ rotação preventiva para `SANDBOX_MATURING`.
* **Gatilho de Retorno:** $\text{heat\_score} \le 0.15 \implies$ elegível para graduação em `STANDBY_READY`.
* **Deltas Discretos:**
  - Turno de rajada externa: $+0.14$
  - Turno externo regular: $+0.06$
  - Turno de resfriamento em sandbox: $-0.05$
  - Descanso de sessão completa: $-0.15$
* **Saturação Obrigatória:** `heat_score = min(1.0, max(0.0, current_heat + delta))`.

### 6.2. `NetworkAffinityGuard` (`swarm_self_healing/policies.py`)
* **Nível 1 (`EXACT_MATCH`):** Mesmo IP e mesmo ASN $\implies$ aprovado sem alteração.
* **Nível 2 (`DHCP_SUBNET_RENEWED`):** Mesmo ASN e mesmos 3 primeiros octetos IPv4 (`subnet_24`) $\implies$ aprovado como renovação DHCP legítima, atualizando `last_verified_ip`.
* **Nível 3 (`AFFINITY_MISMATCH`):** ASN diferente ou sub-rede `/24` diferente $\implies$ rejeição imediata com `ProxyAffinityMismatchError`.

### 6.3. `ResourceCircuitBreaker` (`swarm_self_healing/circuit_breaker.py`)
* **Transição:** `CLOSED` $\implies$ `OPEN_*` ao capturar erro de cota de SMS, proxy ou LLM.
* **Comportamento OPEN:** Bloqueia chamadas do `ScoutProvisionerPort`, emitindo alerta único sem tempestades de requisições.
* **Destravamento:** Método programático `unlock()` que restaura o estado para `CLOSED`.

### 6.4. `HomeostasisController` (`swarm_self_healing/controller.py`)
* **Loop de Tick:**
  1. Identifica agentes `ACTIVE_EXTERNAL` com `heat_score >= 0.70` e executa rotação preventiva para `SANDBOX_MATURING`.
  2. Para cada missão ativa com agente `QUARANTINED` ou em resfriamento, promove atomicamente uma unidade de `STANDBY_READY` ($< 5\text{s}$).
  3. Se a população saudável estiver abaixo da meta e o disjuntor estiver `CLOSED`, aciona o provisionamento para recompor a reserva.

---

## 7. Detailed Implementation Plan & File Breakdown

### 7.1. Arquivos a Criar no Pacote (`packages/swarm-self-healing/`)

1. `packages/swarm-self-healing/pyproject.toml`
   - Configuração Hatchling, Python >= 3.11, dependência `pydantic>=2.7.0`.
2. `packages/swarm-self-healing/README.md`
   - Documentação de uso, exemplos e licença MIT.
3. `packages/swarm-self-healing/LICENSE`
   - Licença MIT formal hsnlabs.
4. `packages/swarm-self-healing/swarm_self_healing/__init__.py`
   - Exportações públicas oficiais: `HomeostasisController`, `HeatPolicy`, `NetworkAffinityGuard`, `ResourceCircuitBreaker`, modelos e exceções.
5. `packages/swarm-self-healing/swarm_self_healing/models.py`
   - Enums e modelos tipados com validação Pydantic v2.
6. `packages/swarm-self-healing/swarm_self_healing/protocols.py`
   - Protocolos `SwarmLedgerPort` e `ScoutProvisionerPort`.
7. `packages/swarm-self-healing/swarm_self_healing/exceptions.py`
   - Hierarquia de exceções de resiliência.
8. `packages/swarm-self-healing/swarm_self_healing/policies.py`
   - `HeatPolicy` e `NetworkAffinityGuard`.
9. `packages/swarm-self-healing/swarm_self_healing/circuit_breaker.py`
   - `ResourceCircuitBreaker` com controle anti-tempestade e `unlock()`.
10. `packages/swarm-self-healing/swarm_self_healing/controller.py`
    - `HomeostasisController` com lógica determinística sub-5s.
11. `packages/swarm-self-healing/tests/test_homeostasis_failover.py`
    - Teste de failover a quente sub-5s e tratamento de pool vazio.
12. `packages/swarm-self-healing/tests/test_heat_policy.py`
    - Teste de acúmulo discreto, saturação $[0.0, 1.0]$ e histerese.
13. `packages/swarm-self-healing/tests/test_network_affinity.py`
    - Teste dos 3 níveis de afinidade de rede e renovação DHCP.
14. `packages/swarm-self-healing/tests/test_circuit_breaker.py`
    - Teste de bloqueio de provisionamento e destravamento via `unlock()`.

### 7.2. Arquivos do Monólito a Atualizar (`agents_swarm/`)

1. `pyproject.toml`
   - Adicionar `swarm-self-healing` às dependências locais (`packages/swarm-self-healing`).
2. `agents_swarm/models.py`
   - Reexportar `ScoutState`, `CircuitBreakerState` e novos modelos de sobrevivência a partir de `swarm_self_healing.models` para retrocompatibilidade transparente.
3. `agents_swarm/queen/controller.py`
   - Delegar o tick de homeostase e a lógica de failover para o `HomeostasisController` do pacote.
4. `agents_swarm/incubator/provisioner.py`
   - Delegar a verificação de IP e ASN para o `NetworkAffinityGuard`.

---

## 8. Faseamento Incremental e Verificação

* **Fase 1: Implementação e Validação do Pacote Standalone**
  - Implementar todos os módulos em `packages/swarm-self-healing/`.
  - Executar suíte de testes isolada do pacote:
    ```bash
    uv run pytest packages/swarm-self-healing/tests -v
    ```
  - *Gate de Saída:* 100% dos testes do novo pacote aprovados.

* **Fase 2: Conexão e Adaptação no Monólito**
  - Atualizar dependências em `pyproject.toml` do monólito.
  - Ajustar `agents_swarm/models.py`, `queen/controller.py` e `incubator/provisioner.py` para consumir o novo pacote via Portas.
  - *Gate de Saída:* Código compila sem warnings de tipagem.

* **Fase 3: Verificação de Não-Regressão Global**
  - Executar suíte completa do repositório:
    ```bash
    uv run pytest -v
    ```
  - *Gate de Saída:* Todos os 34 testes existentes aprovados com zero falhas.

---

## 9. Riscos e Mitigações

* **Risco 1: Concorrência na promoção de reservas.**
  * *Mitigação:* `HomeostasisController` opera sobre métodos assíncronos atômicos providos pelo `SwarmLedgerPort`, evitando race conditions no monólito através do write-lock SQLite WAL do `HoneycombLedger`.
* **Risco 2: Bloqueio permanente de provisionamento por disjuntor.**
  * *Mitigação:* O estado do disjuntor é visível no snapshot do enxame e possui comando explícito de reset operacional (`unlock()`).
* **Risco 3: Falso positivo em renovação DHCP de proxy residencial.**
  * *Mitigação:* O Tier 2 da `NetworkAffinityGuard` aceita variações no último octeto do IPv4 quando o ASN e a sub-rede `/24` permanecem idênticos.
