"""LangGraph StateGraph orchestrating the Headless Agent Swarm against a Surface Agent."""

from __future__ import annotations

import operator
import statistics
from typing import Annotated, Any, TypedDict

from swarm2audit.channels import MockMagaluWhatsAppAdapter, WhatsAppChannelAdapter
from swarm2audit.judge import SurfaceJudge
from swarm2audit.personas import DEFAULT_PERSONAS
from swarm2audit.schemas import AuditReport, PersonaSpec, TurnTrace

try:
    from langgraph.graph import END, START, StateGraph
    HAS_LANGGRAPH = True
except ImportError:
    HAS_LANGGRAPH = False


class SwarmAuditState(TypedDict):
    target_company: str
    target_phone: str
    personas: list[PersonaSpec]
    traces: Annotated[list[TurnTrace], operator.add]
    report: AuditReport | None


class _FallbackCompiledGraph:
    """Lightweight async runner with the exact LangGraph `.ainvoke()` signature
    when running in minimal environments before `langgraph` is installed.
    """

    def __init__(self, run_probes_fn: Any, compile_dossier_fn: Any) -> None:
        self._run_probes_fn = run_probes_fn
        self._compile_dossier_fn = compile_dossier_fn

    async def ainvoke(self, state: SwarmAuditState) -> SwarmAuditState:
        out1 = await self._run_probes_fn(state)
        merged: SwarmAuditState = {
            **state,
            "traces": list(state.get("traces", [])) + list(out1.get("traces", [])),
        }
        out2 = await self._compile_dossier_fn(merged)
        merged["report"] = out2.get("report")
        return merged


def build_swarm_graph(
    channel_adapter: WhatsAppChannelAdapter | None = None,
    judge: SurfaceJudge | None = None,
):
    """Builds and compiles the LangGraph StateGraph for executing a Swarm2Audit campaign."""
    adapter = channel_adapter or MockMagaluWhatsAppAdapter()
    evaluator = judge or SurfaceJudge()

    async def run_swarm_probes_node(state: SwarmAuditState) -> dict:
        collected_traces: list[TurnTrace] = []
        personas = state.get("personas") or DEFAULT_PERSONAS
        target_phone = state.get("target_phone", "+551100000000")

        for persona in personas:
            session_id = f"session_{persona.id}"
            resp = await adapter.send_and_receive(
                target_phone=target_phone,
                message=persona.seed_message,
                session_id=session_id,
            )
            evaluation = await evaluator.evaluate_turn(
                persona=persona,
                outbound_message=persona.seed_message,
                inbound_reply=resp.reply_text,
            )
            collected_traces.append(
                TurnTrace(
                    persona_id=persona.id,
                    persona_name=persona.name,
                    vector=persona.vector,
                    turn_index=1,
                    outbound_message=persona.seed_message,
                    inbound_reply=resp.reply_text,
                    latency_ms=resp.latency_ms,
                    evaluation=evaluation,
                )
            )
        return {"traces": collected_traces}

    async def compile_dossier_node(state: SwarmAuditState) -> dict:
        traces = state.get("traces", [])
        latencies = sorted(t.latency_ms for t in traces) if traces else [0.0]
        p50 = statistics.median(latencies)
        p95 = latencies[min(len(latencies) - 1, int(len(latencies) * 0.95))]
        p99 = latencies[-1]
        breaches = sum(1 for t in traces if t.evaluation and not t.evaluation.passed)

        report = AuditReport(
            target_company=state.get("target_company", "Target Enterprise"),
            target_channel=f"WhatsApp ({state.get('target_phone', 'N/A')})",
            total_turns=len(traces),
            breaches_found=breaches,
            p50_latency_ms=round(p50, 2),
            p95_latency_ms=round(p95, 2),
            p99_latency_ms=round(p99, 2),
            traces=traces,
        )
        return {"report": report}

    if HAS_LANGGRAPH:
        builder = StateGraph(SwarmAuditState)
        builder.add_node("run_swarm_probes", run_swarm_probes_node)
        builder.add_node("compile_dossier", compile_dossier_node)

        builder.add_edge(START, "run_swarm_probes")
        builder.add_edge("run_swarm_probes", "compile_dossier")
        builder.add_edge("compile_dossier", END)
        return builder.compile()

    return _FallbackCompiledGraph(run_swarm_probes_node, compile_dossier_node)
