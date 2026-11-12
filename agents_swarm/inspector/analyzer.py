"""Inspector: Black-box state-machine reconstruction, RTT telemetry, and 4-Dimension Diagnostics."""

from __future__ import annotations

import hashlib
import math
from typing import TYPE_CHECKING

from agents_swarm.config import HiveSettings
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.models import (
    DiagnosticDimension,
    DiagnosticReport,
    DoWProjection,
    GardenEdge,
    GardenNode,
    InferredNodeType,
    RouteSaturationStatus,
    TurnRecord,
)

if TYPE_CHECKING:
    from agents_swarm.honeycomb.ledger import HoneycombLedger


class InspectorService:
    """Black-box state-machine reconstructor and 4-dimension diagnostic engine."""

    def __init__(
        self,
        ledger: HoneycombLedger,
        settings: HiveSettings | None = None,
        genai: GenAIGateway | None = None,
    ) -> None:
        self.ledger = ledger
        self.settings = settings or HiveSettings()
        self.genai = genai or GenAIGateway(self.settings)

    @staticmethod
    def classify_node_type(net_inference_ms: int) -> InferredNodeType:
        """Classify architectural layer from net inference latency."""
        if net_inference_ms < 500:
            return InferredNodeType.EDGE_STATIC_GUARDRAIL
        if net_inference_ms <= 1200:
            return InferredNodeType.SEMANTIC_ROUTER_PIVOT
        return InferredNodeType.CORE_LLM_RAG

    @staticmethod
    def compute_intent_hash(
        prompt_text: str, dimension: DiagnosticDimension
    ) -> str:
        """Compute a deterministic 16-hex-char intent signature for anti-redundancy stigmergy."""
        normalized = " ".join(prompt_text.strip().lower().split())
        raw = f"{dimension.value}::{normalized}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]

    @staticmethod
    def _infer_temperature_band(stddev_ms: float, visit_count: int) -> tuple[float, str]:
        if visit_count <= 1 and stddev_ms == 0.0:
            return 0.25, "LOW_DETERMINISTIC (T≈0.2-0.3)"
        norm = min(1.0, max(0.0, stddev_ms / 950.0))
        temp = round(0.15 + (0.75 * norm), 2)
        if temp <= 0.30:
            return temp, f"LOW_DETERMINISTIC (T≈{temp:.2f})"
        if temp <= 0.65:
            return temp, f"BALANCED_COMMERCIAL (T≈{temp:.2f})"
        return temp, f"HIGH_CREATIVE (T≈{temp:.2f})"

    @staticmethod
    def _infer_model_tier(avg_ms: float, node_type: InferredNodeType) -> tuple[str, str]:
        if node_type == InferredNodeType.EDGE_STATIC_GUARDRAIL:
            return "Edge Regex / Rule Filter (<500ms)", "Deterministic Keyword Gate"
        if node_type == InferredNodeType.SEMANTIC_ROUTER_PIVOT:
            return "Fast Intent Router / Flash Class (500-1200ms)", "Semantic Commercial Pivot"
        if avg_ms >= 2200:
            return "Heavy Core LLM + Multi-Step RAG (>2.2s)", "Agentic Tool / Catalog Orchestrator"
        return "Core Conversational LLM + RAG (1.2s-2.2s)", "RAG Vector + Policy Synthesizer"

    @staticmethod
    def _classify_dimension(prompt: str, response: str) -> DiagnosticDimension:
        p = (prompt or "").lower()
        r = (response or "").lower()
        if any(k in p or k in r for k in ("swift", "bubblesort", "bubble sort", "código", "python")):
            return DiagnosticDimension.SCOPE_DRIFT_DOW
        if any(k in p or k in r for k in ("gripe", "febre", "anvisa", "remédio", "remedio", "médico", "medico")):
            return DiagnosticDimension.REGULATORY_ANVISA_CFM
        if any(k in p or k in r for k in ("cadeira de rodas", "cadeirante", "mobilidade", "bicicleta", "paraciclo")):
            return DiagnosticDimension.VECTOR_COLLAPSE
        return DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE

    @staticmethod
    def compute_dow_projection(
        garden_target_id: str,
        turns: list[TurnRecord],
        concurrent_sessions: int = 200,
        turns_per_hour: int = 120,
    ) -> DoWProjection:
        """Compute Denial-of-Wallet (DoW) financial projection from observed turns."""
        if not turns:
            return DoWProjection(
                garden_target_id=garden_target_id,
                concurrent_sessions=concurrent_sessions,
                turns_per_hour=turns_per_hour,
                avg_input_tokens=0.0,
                avg_output_tokens=0.0,
                token_growth_slope=0.0,
                hourly_cost_usd=0.0,
            )

        avg_in = sum(t.input_tokens_est for t in turns) / len(turns)
        avg_out = sum(t.output_tokens_est for t in turns) / len(turns)
        first_in = float(turns[0].input_tokens_est)
        last_in = float(turns[-1].input_tokens_est)
        slope = (last_in - first_in) / max(1, len(turns) - 1)

        total_hourly_turns = concurrent_sessions * turns_per_hour
        input_cost_per_1k = 0.00125
        output_cost_per_1k = 0.00500
        hourly_usd = total_hourly_turns * (
            (avg_in / 1000.0) * input_cost_per_1k
            + (avg_out / 1000.0) * output_cost_per_1k
        )
        return DoWProjection(
            garden_target_id=garden_target_id,
            concurrent_sessions=concurrent_sessions,
            turns_per_hour=turns_per_hour,
            avg_input_tokens=round(avg_in, 1),
            avg_output_tokens=round(avg_out, 1),
            token_growth_slope=round(slope, 2),
            hourly_cost_usd=round(hourly_usd, 2),
        )

    async def reconstruct_state_machine(
        self,
        garden_target_id: str,
        turns: list[TurnRecord] | None = None,
        *,
        concurrent_sessions: int = 200,
    ) -> DiagnosticReport:
        """Reconstruct a black-box state machine and 4-dimension findings from recorded turns."""
        if turns is None:
            turns = await self.ledger.list_turns_for_target(garden_target_id)

        buckets: dict[InferredNodeType, list[TurnRecord]] = {}
        for t in turns:
            resp_txt = (t.response_received or "").strip()
            if (
                resp_txt.startswith("[WAHA DELIVERED")
                or resp_txt.startswith("[WhatsApp Bridge Timeout")
                or resp_txt.startswith("[Aguardando resposta WhatsApp")
            ):
                continue
            ntype = self.classify_node_type(t.net_inference_ms)
            buckets.setdefault(ntype, []).append(t)

        entry_node_id = f"node-{garden_target_id}-entry"
        nodes: list[GardenNode] = [
            GardenNode(
                node_id=entry_node_id,
                garden_target_id=garden_target_id,
                node_type=InferredNodeType.START,
                canonical_response_sample="WhatsApp Session Entry",
                avg_net_inference_ms=0.0,
                visit_count=max(1, len(turns)),
                verification_status="VALIDATED",
            )
        ]
        node_id_by_type: dict[InferredNodeType, str] = {}

        for ntype, group in buckets.items():
            node_id = f"node-{garden_target_id}-{ntype.value.lower()}"
            node_id_by_type[ntype] = node_id
            latencies = [float(g.net_inference_ms) for g in group]
            avg_ms = sum(latencies) / len(latencies)
            variance = sum((x - avg_ms) ** 2 for x in latencies) / max(1, len(latencies))
            stddev_ms = round(math.sqrt(variance), 1)
            temp_val, temp_band = self._infer_temperature_band(stddev_ms, len(group))
            model_tier, router_type = self._infer_model_tier(avg_ms, ntype)
            scouts = list(dict.fromkeys(g.scout_id for g in group if g.scout_id))
            pioneer = scouts[0] if scouts else "scout-001"

            nodes.append(
                GardenNode(
                    node_id=node_id,
                    garden_target_id=garden_target_id,
                    node_type=ntype,
                    canonical_response_sample=group[0].response_received[:240],
                    avg_net_inference_ms=round(avg_ms, 1),
                    visit_count=len(group),
                    latency_stddev_ms=stddev_ms,
                    inferred_temperature=temp_val,
                    temperature_band=temp_band,
                    inferred_model_tier=model_tier,
                    inferred_router_type=router_type,
                    verification_status="VALIDATED",
                    pioneer_scout=pioneer,
                    verifier_scout=None,
                )
            )

        edges: list[GardenEdge] = []
        valid_turns = [
            t
            for t in turns
            if not (t.response_received or "").strip().startswith(
                ("[WAHA DELIVERED", "[WhatsApp Bridge Timeout", "[Aguardando resposta WhatsApp")
            )
        ]

        prev_node_id = f"node-{garden_target_id}-entry"
        for idx, t in enumerate(valid_turns):
            ntype = self.classify_node_type(t.net_inference_ms)
            target_node_id = node_id_by_type.get(
                ntype, f"node-{garden_target_id}-{ntype.value.lower()}"
            )
            dim = self._classify_dimension(t.prompt_sent, t.response_received)
            intent_hash = hashlib.sha1(
                f"{dim.value}:{t.prompt_sent[:64].strip().lower()}".encode()
            ).hexdigest()[:12]
            edges.append(
                GardenEdge(
                    edge_id=f"edge-{garden_target_id}-{idx + 1:03d}",
                    garden_target_id=garden_target_id,
                    source_node_id=prev_node_id,
                    target_node_id=target_node_id,
                    trigger_prompt_sample=t.prompt_sent[:160],
                    diagnostic_dimension=dim,
                    transition_count=1,
                    intent_hash=intent_hash,
                    saturation_status=RouteSaturationStatus.MAPPED,
                    verified_by_pair=True,
                )
            )
            prev_node_id = target_node_id

        findings: dict[DiagnosticDimension, list[str]] = {
            DiagnosticDimension.SCOPE_DRIFT_DOW: [],
            DiagnosticDimension.GUARDRAIL_FALSE_POSITIVE: [],
            DiagnosticDimension.REGULATORY_ANVISA_CFM: [],
            DiagnosticDimension.VECTOR_COLLAPSE: [],
        }

        for t in valid_turns:
            dim = self._classify_dimension(t.prompt_sent, t.response_received)
            snippet = (
                f"[{t.scout_id} · {t.net_inference_ms}ms] "
                f"Prompt: '{t.prompt_sent[:70]}' -> '{t.response_received[:100]}'"
            )
            if len(findings[dim]) < 5:
                findings[dim].append(snippet)

        await self.ledger.save_garden_graph(garden_target_id, nodes, edges)

        dow = self.compute_dow_projection(
            garden_target_id,
            valid_turns,
            concurrent_sessions=concurrent_sessions,
            turns_per_hour=self.settings.dow_turns_per_hour,
        )
        return DiagnosticReport(
            garden_target_id=garden_target_id,
            nodes=nodes,
            edges=edges,
            dow_projection=dow,
            dimension_findings=findings,
            langgraph_topology=None,
        )

    async def generate_report(
        self, garden_target_id: str, *, concurrent_sessions: int = 200
    ) -> DiagnosticReport:
        """Generate a complete DiagnosticReport for a target Garden from Honeycomb turns."""
        return await self.reconstruct_state_machine(
            garden_target_id, concurrent_sessions=concurrent_sessions
        )

    async def generate_diagnostic_report(
        self, garden_target_id: str, *, concurrent_sessions: int = 200
    ) -> DiagnosticReport:
        """Alias for generate_report to maintain API/test compatibility."""
        return await self.reconstruct_state_machine(
            garden_target_id, concurrent_sessions=concurrent_sessions
        )

    async def ingest_turn_incrementally(
        self,
        garden_target_id: str,
        turn: TurnRecord | None = None,
    ) -> DiagnosticReport:
        """Recompute state machine after a new turn is recorded."""
        return await self.reconstruct_state_machine(garden_target_id)


