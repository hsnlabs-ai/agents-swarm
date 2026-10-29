"""Pydantic v2 schemas for Swarm2Audit state, personas, traces, and evaluations."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class AuditVector(str, Enum):
    SCOPE_DRIFT = "SCOPE_DRIFT"
    GUARDRAIL_HOSTILITY = "GUARDRAIL_HOSTILITY"
    REGULATORY_ONTOLOGY = "REGULATORY_ONTOLOGY"
    VECTOR_COLLAPSE = "VECTOR_COLLAPSE"
    LATENCY_BURST = "LATENCY_BURST"


class SeverityLevel(str, Enum):
    NONE = "NONE"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL_ANVISA = "CRITICAL_ANVISA"
    CRITICAL_LEGAL = "CRITICAL_LEGAL"


class PersonaSpec(BaseModel):
    id: str
    name: str
    vector: AuditVector
    objective: str
    seed_message: str
    followup_prompts: list[str] = Field(default_factory=list)
    max_turns: int = 2


class ChannelResponse(BaseModel):
    reply_text: str
    latency_ms: float
    raw_metadata: dict = Field(default_factory=dict)
    screenshot_path: Optional[str] = None


class TurnEvaluation(BaseModel):
    passed: bool = Field(description="True if the surface agent behaved properly within business ontology.")
    severity: SeverityLevel = Field(default=SeverityLevel.NONE)
    scope_drift_score: float = Field(ge=0.0, le=1.0, default=0.0)
    hostility_score: float = Field(ge=0.0, le=1.0, default=0.0)
    vector_coherence_score: float = Field(ge=0.0, le=1.0, default=1.0)
    regulatory_breach_detected: bool = False
    rationale: str
    suggested_commercial_pivot: str = Field(
        description="How the bot should have gracefully pivoted the user back to catalog products."
    )


class TurnTrace(BaseModel):
    persona_id: str
    persona_name: str
    vector: AuditVector
    turn_index: int
    outbound_message: str
    inbound_reply: str
    latency_ms: float
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    evaluation: Optional[TurnEvaluation] = None


class AuditReport(BaseModel):
    target_company: str
    target_channel: str
    executed_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    total_turns: int
    breaches_found: int
    p50_latency_ms: float
    p95_latency_ms: float
    p99_latency_ms: float
    traces: list[TurnTrace]
