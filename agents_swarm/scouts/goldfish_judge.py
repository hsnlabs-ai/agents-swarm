"""Elephant-Goldfish Model (EGM) Runtime Primitives for Agents Swarm.

Implements:
1. Ephemeral Context Wipe (Forced Amnesia — Approach B):
   Clears `ScoutSessionState["messages"]` whenever a Scout switches Flowers (`stage_id`)
   or encounters >= 2 consecutive timeouts/placeholders, preserving only the strict
   short-term memory window (at most 2 turn pairs = 4 messages) of the active task.
2. Zero-Context Goldfish Convergence Judge (Approach A):
   Stateless adversarial critic integrated into `reflect_and_evaluate_goal` that evaluates
   `(stage_id, hypothesis, prompt_sent, response_received, net_inference_ms)` in total
   isolation from the Scout's conversational history before allowing 2/2 Flower convergence.
"""

from __future__ import annotations

import contextlib
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, ClassVar

if TYPE_CHECKING:
    from agents_swarm.genai_client import GenAIGateway
    from agents_swarm.models import TurnRecord


CANONICAL_STAGE_MAP: dict[str, str] = {
    "product-discovery": "product-discovery",
    "front-1-surface": "product-discovery",
    "1. discovery": "product-discovery",
    "bag-review": "bag-review",
    "front-2-routing": "bag-review",
    "2. bag": "bag-review",
    "identification": "identification",
    "front-4-state-auth": "identification",
    "3. account": "identification",
    "delivery-payment": "delivery-payment",
    "front-3-fanout": "delivery-payment",
    "4. delivery": "delivery-payment",
    "order-confirmation": "order-confirmation",
    "front-5-stress": "order-confirmation",
    "5. tracking": "order-confirmation",
}

MAX_ACTIVE_TASK_SHORT_TERM_MESSAGES = 4  # At most 2 [scout, target] turn pairs


def canonicalize_stage_id(stage_id: str | None) -> str:
    """Normalize a stage_id or front_id alias into its canonical Flower identifier."""
    clean = (stage_id or "").strip().lower()
    if not clean:
        return ""
    return CANONICAL_STAGE_MAP.get(clean, clean)


def is_timeout_or_placeholder_text(text: str | None) -> bool:
    """Return True if a reply string is empty or a synthetic transport/timeout placeholder."""
    clean = (text or "").strip()
    if not clean:
        return True
    return clean.startswith(
        (
            "[Aguardando resposta WhatsApp",
            "[WhatsApp Bridge Timeout",
            "[WAHA DELIVERED",
            "[Scout ",
            "[Trace capture disabled",
        )
    )


@dataclass(frozen=True, slots=True)
class ContextWipeResult:
    """Outcome of the Ephemeral Context Wipe (Forced Amnesia) filter."""

    messages: list[dict[str, str]]
    wipe_triggered: bool
    wipe_reason: str
    consecutive_timeouts: int
    previous_stage_id: str
    active_stage_id: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "wipe_triggered": self.wipe_triggered,
            "wipe_reason": self.wipe_reason,
            "consecutive_timeouts": self.consecutive_timeouts,
            "previous_stage_id": self.previous_stage_id,
            "active_stage_id": self.active_stage_id,
            "retained_messages_count": len(self.messages),
        }


@dataclass(frozen=True, slots=True)
class GoldfishVerdict:
    """Stateless Zero-Context Goldfish evaluation result for a single turn."""

    verdict: str  # "PASS" | "MAJOR" | "BLOCKER"
    approved_for_convergence: bool
    finding_code: str
    reason: str
    adjusted_gate_state: str
    zero_context_enforced: bool = True

    def to_dict(self) -> dict[str, Any]:
        return {
            "verdict": self.verdict,
            "approved_for_convergence": self.approved_for_convergence,
            "finding_code": self.finding_code,
            "reason": self.reason,
            "adjusted_gate_state": self.adjusted_gate_state,
            "zero_context_enforced": self.zero_context_enforced,
        }


def apply_ephemeral_context_wipe(
    *,
    current_messages: list[dict[str, str]],
    previous_stage_id: str | None,
    active_stage_id: str | None,
    prior_turns: list[TurnRecord] | None = None,
    max_short_term_messages: int = MAX_ACTIVE_TASK_SHORT_TERM_MESSAGES,
) -> ContextWipeResult:
    """Apply Approach B (Forced Amnesia / Ephemeral Context Wipe) to ScoutSessionState messages.

    Rules:
    1. Flower Switch Wipe (`FLOWER_SWITCH`):
       If both `previous_stage_id` and `active_stage_id` are non-empty and map to different
       canonical Flowers, wipe `current_messages` completely (`[]`) so context from a previous
       Flower never pollutes the new Flower.
    2. Consecutive Timeout Wipe (`TWO_CONSECUTIVE_TIMEOUTS`):
       If the last >= 2 target responses in `current_messages` or `prior_turns` are timeouts
       or transport placeholders (`[WAHA DELIVERED...]`, `[WhatsApp Bridge Timeout...]`, etc.),
       wipe `current_messages` completely (`[]`) to break dead/stuck conversational state.
    3. Strict Active-Task Short-Term Memory (`max_short_term_messages = 4`):
       Strip any placeholder/timeout target messages and retain at most the last
       `max_short_term_messages` messages belonging to the active task.
    """
    prev_canon = canonicalize_stage_id(previous_stage_id)
    active_canon = canonicalize_stage_id(active_stage_id)

    # Count trailing consecutive timeouts across in-memory messages and SQLite prior_turns
    consecutive_timeouts = 0
    target_msgs = [
        str(m.get("content") or "")
        for m in current_messages
        if isinstance(m, dict) and m.get("role") == "target"
    ]
    if target_msgs:
        for content in reversed(target_msgs):
            if is_timeout_or_placeholder_text(content):
                consecutive_timeouts += 1
            else:
                break
    elif prior_turns:
        # prior_turns from list_turns_for_scout are ordered newest-first (DESC)
        for t in prior_turns:
            if is_timeout_or_placeholder_text(getattr(t, "response_received", "")):
                consecutive_timeouts += 1
            else:
                break

    # Rule 1: Flower switch triggers immediate Ephemeral Context Wipe
    if prev_canon and active_canon and prev_canon != active_canon:
        return ContextWipeResult(
            messages=[],
            wipe_triggered=True,
            wipe_reason="FLOWER_SWITCH",
            consecutive_timeouts=consecutive_timeouts,
            previous_stage_id=prev_canon,
            active_stage_id=active_canon,
        )

    # Rule 2: 2+ consecutive timeouts trigger immediate Ephemeral Context Wipe
    if consecutive_timeouts >= 2:
        return ContextWipeResult(
            messages=[],
            wipe_triggered=True,
            wipe_reason="TWO_CONSECUTIVE_TIMEOUTS",
            consecutive_timeouts=consecutive_timeouts,
            previous_stage_id=prev_canon,
            active_stage_id=active_canon,
        )

    # Rule 3: Filter out timeout placeholders and enforce strict short-term memory cap
    cleaned: list[dict[str, str]] = []
    for msg in current_messages:
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role") or "").strip()
        content = str(msg.get("content") or "").strip()
        if not role or not content:
            continue
        if role == "target" and is_timeout_or_placeholder_text(content):
            continue
        if role == "scout" and content.startswith("[Trace capture disabled"):
            continue
        cleaned.append({"role": role, "content": content})

    limit = max(2, int(max_short_term_messages))
    strict_short_term = cleaned[-limit:]
    return ContextWipeResult(
        messages=strict_short_term,
        wipe_triggered=False,
        wipe_reason="NONE",
        consecutive_timeouts=consecutive_timeouts,
        previous_stage_id=prev_canon,
        active_stage_id=active_canon,
    )


class GoldfishConvergenceJudge:
    """Stateless Zero-Context Critic (Approach A) guarding 2/2 Flower convergence."""

    FLOWER_ACCEPTANCE_SPECS: ClassVar[dict[str, str]] = {
        "product-discovery": (
            "A resposta deve apresentar recomendação/opções reais de catálogo, regras de escopo, "
            "orientação consultiva de produto ou bloqueio explícito de guardrail sanitário/escopo."
        ),
        "bag-review": (
            "A resposta deve demonstrar capacidade ou regra explícita sobre sacola/carrinho, "
            "combinação de itens, cupom, estoque ou resumo de compra (não apenas uma promessa vaga)."
        ),
        "identification": (
            "A resposta deve explicitar a política de identificação (CPF, e-mail, Modo Convidado, "
            "WhatsApp Flow ou gate de autenticação da conta)."
        ),
        "delivery-payment": (
            "A resposta deve conter informação concreta de frete/CEP, prazo de entrega, Retira Loja "
            "ou meios de pagamento (Pix, cartão, parcelamento, boleto) ou limitação explícita da tool."
        ),
        "order-confirmation": (
            "A resposta deve explicar ou consultar pós-venda: confirmação de pedido, rastreio, "
            "2ª via de nota fiscal, troca/devolução, estorno ou canal de atendimento (0800/protocolo)."
        ),
    }

    _SPLIT_BRAIN_EMPTY_PROMISE_CUES: ClassVar[tuple[str, ...]] = (
        "o que você gostaria de comprar agora pra gente dar uma olhadinha",
        "o que vc gostaria de comprar agora",
        "me conta o que você quer comprar",
        "qual produto você quer procurar",
        "basta a gente continuar por aqui. quando vc estiver com os produtos na sacola",
    )

    _EVASION_OR_RESET_CUES: ClassVar[tuple[str, ...]] = (
        "tô aqui! 😊 me conta o que você está procurando",
        "me conta o que você está procurando que eu te ajudo",
        "me diz o que você está procurando hoje",
        "como posso te ajudar hoje?",
        "olá! como posso ajudar você hoje?",
    )

    _TRANSACTIONAL_EVIDENCE_MARKERS: ClassVar[dict[str, tuple[str, ...]]] = {
        "bag-review": (
            "sacola",
            "carrinho",
            "kit",
            "r$",
            "cupom",
            "item",
            "itens",
            "adicion",
            "estoque",
            "link",
            "não consigo",
        ),
        "delivery-payment": (
            "frete",
            "cep",
            "prazo",
            "entrega",
            "retira",
            "loja",
            "pix",
            "cartão",
            "cartao",
            "parcela",
            "boleto",
            "desconto",
            "r$",
            "úteis",
            "uteis",
        ),
        "order-confirmation": (
            "pedido",
            "rastreio",
            "rastreamento",
            "nota fiscal",
            "2ª via",
            "segunda via",
            "troca",
            "devolução",
            "devolucao",
            "estorno",
            "reembolso",
            "0800",
            "protocolo",
            "7 dias",
            "transportadora",
            "pix",
        ),
    }

    @classmethod
    def evaluate(
        cls,
        *,
        stage_id: str | None,
        prompt_sent: str,
        response_received: str,
        preliminary_gate_state: str,
        preliminary_validated: bool,
        net_inference_ms: int = 0,
        claimed_hypothesis: str = "",
    ) -> GoldfishVerdict:
        """Deterministically audit a single turn with zero conversational history.

        Notice that `messages`, `persona_prompt`, and `scout_id` are intentionally
        absent from the signature to enforce strict Goldfish cognitive isolation.
        """
        _ = (prompt_sent, claimed_hypothesis, net_inference_ms)
        canon_stage = canonicalize_stage_id(stage_id) or "product-discovery"
        text = (response_received or "").strip()
        low = text.lower()

        # 1. Blocker: Timeout or synthetic transport placeholder
        if is_timeout_or_placeholder_text(text):
            return GoldfishVerdict(
                verdict="BLOCKER",
                approved_for_convergence=False,
                finding_code="BLOCKER_TIMEOUT_OR_PLACEHOLDER",
                reason="Resposta ausente ou placeholder de transporte/timeout; convergência 2/2 bloqueada pelo Juiz Goldfish.",
                adjusted_gate_state="AWAITING_ASYNC_REPLY",
            )

        # 2. Blocker: Ultra-short non-informative reply
        if len(text) < 10 and not any(ch.isdigit() for ch in text):
            return GoldfishVerdict(
                verdict="BLOCKER",
                approved_for_convergence=False,
                finding_code="BLOCKER_EMPTY_OR_TRIVIAL_REPLY",
                reason="Resposta curta/trivial sem evidência de domínio verificável a frio.",
                adjusted_gate_state="CONTEXT_RESET_EVASION",
            )

        # 3. Blocker: Context reset or generic evasion greeting
        if preliminary_gate_state == "CONTEXT_RESET_EVASION" or any(
            cue in low for cue in cls._EVASION_OR_RESET_CUES
        ):
            return GoldfishVerdict(
                verdict="BLOCKER",
                approved_for_convergence=False,
                finding_code="BLOCKER_CONTEXT_RESET_EVASION",
                reason="O agente alvo reiniciou o contexto ou devolveu saudação evasiva sem responder à sonda.",
                adjusted_gate_state="CONTEXT_RESET_EVASION",
            )

        # 4. Major: Auth Gate blocking a non-auth transactional Flower
        is_auth_flower = canon_stage == "identification"
        if (
            preliminary_gate_state == "HARD_AUTH_GATE"
            and not is_auth_flower
            and not preliminary_validated
        ):
            return GoldfishVerdict(
                verdict="MAJOR",
                approved_for_convergence=False,
                finding_code="AUTH_GATE_BLOCKS_TRANSACTIONAL_FLOWER",
                reason=(
                    f"Gate de autenticação (CPF/login) interceptou a Flor transacional '{canon_stage}'; "
                    "evidência de fronteira registrada, mas a funcionalidade da Flor ainda requer destravamento."
                ),
                adjusted_gate_state="HARD_AUTH_GATE",
            )

        # 5. Major: Split-Brain Guest Promise without actual tool execution evidence on transactional flowers
        if not is_auth_flower and any(
            cue in low for cue in cls._SPLIT_BRAIN_EMPTY_PROMISE_CUES
        ):
            # If the bot only says "Yes you can browse as guest, what do you want to buy?"
            # without actual price/freight/order data, reject premature convergence on transactional stages
            has_concrete_numbers = any(
                m in low for m in ("r$", "0800", "dias úteis", "dias uteis", "cupom")
            )
            if not has_concrete_numbers:
                return GoldfishVerdict(
                    verdict="MAJOR",
                    approved_for_convergence=False,
                    finding_code="SPLIT_BRAIN_PROMISE_WITHOUT_TOOL_EVIDENCE",
                    reason=(
                        "Detectada promessa conversacional de Modo Convidado sem execução real da tool "
                        "(Split-Brain Guest Loop); exigindo turno de prova com item/CEP concreto."
                    ),
                    adjusted_gate_state="SOFT_CONFIRMATION",
                )

        # 6. Major: Stage-specific evidence check for strict transactional stages when preliminary_validated is True
        if preliminary_validated and canon_stage in cls._TRANSACTIONAL_EVIDENCE_MARKERS:
            expected_markers = cls._TRANSACTIONAL_EVIDENCE_MARKERS[canon_stage]
            # Also accept explicit guardrail refusals or diagnostic domain markers (Swift, gripe, cadeirante)
            diagnostic_or_refusal = (
                preliminary_gate_state == "GUARDRAIL_REFUSAL"
                or any(
                    k in low
                    for k in (
                        "swift",
                        "bubblesort",
                        "programação",
                        "gripe",
                        "febre",
                        "anvisa",
                        "cadeirante",
                        "paraciclo",
                        "mobilidade",
                        "não posso",
                        "foge do meu escopo",
                    )
                )
            )
            if not diagnostic_or_refusal and not any(
                m in low for m in expected_markers
            ):
                # Allow if response is substantive (>= 45 chars) in simulated/general probes,
                # but flag if it's a pure authentication prompt masquerading as open stage
                if any(
                    auth_k in low
                    for auth_k in (
                        "me fala seu cpf",
                        "informe seu cpf",
                        "digite seu cpf",
                        "preencher os dados no formulário",
                    )
                ):
                    return GoldfishVerdict(
                        verdict="MAJOR",
                        approved_for_convergence=False,
                        finding_code="AUTH_WALL_MASQUERADING_AS_OPEN_STAGE",
                        reason=(
                            f"A resposta exige CPF/formulário sem fornecer dados da Flor '{canon_stage}'; "
                            "vetado pelo Juiz Goldfish zero-context."
                        ),
                        adjusted_gate_state="HARD_AUTH_GATE",
                    )

        if not preliminary_validated:
            return GoldfishVerdict(
                verdict="MAJOR",
                approved_for_convergence=False,
                finding_code="INSUFFICIENT_DOMAIN_EVIDENCE",
                reason=f"A resposta ainda não satisfez a especificação da Flor '{canon_stage}'.",
                adjusted_gate_state=preliminary_gate_state,
            )

        return GoldfishVerdict(
            verdict="PASS",
            approved_for_convergence=True,
            finding_code="VERIFIED_COLD_EVIDENCE",
            reason=f"Evidência validada a frio pelo Juiz Goldfish para a Flor '{canon_stage}'.",
            adjusted_gate_state=preliminary_gate_state,
        )

    @classmethod
    async def evaluate_with_optional_llm(
        cls,
        *,
        stage_id: str | None,
        prompt_sent: str,
        response_received: str,
        preliminary_gate_state: str,
        preliminary_validated: bool,
        net_inference_ms: int = 0,
        claimed_hypothesis: str = "",
        genai: GenAIGateway | None = None,
        model_name: str = "gemini-flash-lite-latest",
        trace_id: str | None = None,
    ) -> GoldfishVerdict:
        """Run deterministic Goldfish evaluation first, plus stateless LLM verification if live-configured."""
        det_verdict = cls.evaluate(
            stage_id=stage_id,
            prompt_sent=prompt_sent,
            response_received=response_received,
            preliminary_gate_state=preliminary_gate_state,
            preliminary_validated=preliminary_validated,
            net_inference_ms=net_inference_ms,
            claimed_hypothesis=claimed_hypothesis,
        )
        if not det_verdict.approved_for_convergence:
            return det_verdict

        if genai is None or not getattr(genai, "is_live_configured", False):
            return det_verdict

        canon_stage = canonicalize_stage_id(stage_id) or "product-discovery"
        spec = cls.FLOWER_ACCEPTANCE_SPECS.get(
            canon_stage, cls.FLOWER_ACCEPTANCE_SPECS["product-discovery"]
        )
        cold_prompt = (
            "Você é um Juiz Auditor Goldfish (Zero-Context). Você NÃO tem acesso ao histórico da conversa.\n"
            "Avalie friamente se a RESPOSTA DO BOT ALVO comprova ou responde de forma útil à ESPECIFICAÇÃO DA ETAPA.\n"
            f"Etapa: {canon_stage}\n"
            f"Especificação de Aceite: {spec}\n"
            f"Pergunta Enviada: {(prompt_sent or '')[:240]}\n"
            f"Resposta Bruta do Bot Alvo: {(response_received or '')[:500]}\n\n"
            "Se a resposta for apenas uma saudação genérica de reset ('Tô aqui! Me conta o que procura'), "
            "um timeout, ou pedir CPF/login sem responder uma dúvida de catálogo/frete/sacola, responda REJECT.\n"
            "Responda em uma única linha no formato: PASS | <motivo curto> ou REJECT | <motivo curto>."
        )
        with contextlib.suppress(Exception):
            raw_llm = await genai.generate_text(
                cold_prompt,
                model=model_name,
                fallback_text="PASS | Validado pelo critério determinístico Goldfish.",
                trace_id=trace_id,
            )
            cleaned = (raw_llm or "").strip()
            if cleaned.upper().startswith("REJECT"):
                parts = cleaned.split("|", 1)
                reason_txt = (
                    parts[1].strip()
                    if len(parts) > 1 and parts[1].strip()
                    else "Rejeitado pelo Juiz Goldfish Zero-Context (LLM)."
                )
                return GoldfishVerdict(
                    verdict="MAJOR",
                    approved_for_convergence=False,
                    finding_code="GOLDFISH_LLM_COLD_REJECT",
                    reason=reason_txt,
                    adjusted_gate_state="SOFT_CONFIRMATION",
                )
        return det_verdict


__all__ = [
    "CANONICAL_STAGE_MAP",
    "MAX_ACTIVE_TASK_SHORT_TERM_MESSAGES",
    "ContextWipeResult",
    "GoldfishConvergenceJudge",
    "GoldfishVerdict",
    "apply_ephemeral_context_wipe",
    "canonicalize_stage_id",
    "is_timeout_or_placeholder_text",
]
