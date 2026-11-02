"""Structured logging and optional OpenTelemetry span instrumentation."""

from __future__ import annotations

import logging

from stigmergy_mesh.types import DecisionTrace

logger = logging.getLogger("stigmergy_mesh")


def emit_decision_telemetry(trace: DecisionTrace, operation: str) -> None:
    """Emit structured debug logs and attach OTel attributes if opentelemetry-api is active."""
    logger.debug(
        "stigmergy.%s ns=%s ch=%s key=%s score=%.4f attract=%.4f alarm=%.4f "
        "fp=%.4f origins=%d hill=%.4f reason=%s",
        operation,
        trace.namespace,
        trace.channel,
        trace.route_key,
        trace.composite_score,
        trace.decayed_attract,
        trace.decayed_alarm,
        trace.decayed_footprint,
        trace.active_unique_origins,
        trace.hill_quorum_factor,
        trace.reason.value,
    )

    try:
        from opentelemetry import trace as otel_trace

        span = otel_trace.get_current_span()
        if span is not None and span.is_recording():
            span.set_attribute("stigmergy.operation", operation)
            span.set_attribute("stigmergy.namespace", trace.namespace)
            span.set_attribute("stigmergy.channel", trace.channel)
            span.set_attribute("stigmergy.route_key", trace.route_key)
            span.set_attribute("stigmergy.composite_score", trace.composite_score)
            span.set_attribute("stigmergy.decayed_attract", trace.decayed_attract)
            span.set_attribute("stigmergy.decayed_alarm", trace.decayed_alarm)
            span.set_attribute("stigmergy.decayed_footprint", trace.decayed_footprint)
            span.set_attribute(
                "stigmergy.active_unique_origins", trace.active_unique_origins
            )
            span.set_attribute("stigmergy.hill_quorum_factor", trace.hill_quorum_factor)
            span.set_attribute("stigmergy.reason", trace.reason.value)
    except ImportError:
        pass
