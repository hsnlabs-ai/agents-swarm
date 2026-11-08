"""Tests for Langfuse Observability Facade and Fail-Open Integration."""

from __future__ import annotations

import asyncio
from unittest.mock import MagicMock, patch

import pytest

from agents_swarm.config import HiveSettings
from agents_swarm.observability import SwarmObservability, get_observability


def test_observability_disabled_by_default() -> None:
    settings = HiveSettings(langfuse_enabled=False)
    obs = SwarmObservability(settings=settings)
    assert not obs.is_enabled
    assert obs.get_langchain_callback() is None

    tid = obs.generate_trace_id("seed-123")
    assert len(tid) == 32
    assert (
        obs.build_trace_url(tid)
        == f"http://localhost:3030/project/agents-swarm/traces/{tid}"
    )

    # Context manager must yield None cleanly and without error
    with obs.start_turn_trace(trace_id=tid) as span:
        assert span is None

    # Recording generation/tool span must not raise
    obs.record_generation(
        name="test_gen",
        model="gemini-flash-latest",
        input_messages=[{"role": "user", "content": "hello"}],
        output_text="hi",
        usage_details={"input": 10, "output": 5, "total": 15},
    )
    obs.record_tool_span("test_tool", {"arg": 1}, {"result": "ok"})
    obs.flush()
    obs.shutdown()


def test_observability_custom_public_url() -> None:
    settings = HiveSettings(
        langfuse_enabled=False,
        langfuse_host="http://langfuse-internal:3030",
        langfuse_public_url="http://localhost:3030/",
    )
    obs = SwarmObservability(settings=settings)
    tid = obs.generate_trace_id()
    assert len(tid) == 32
    assert (
        obs.build_trace_url(tid)
        == f"http://localhost:3030/project/agents-swarm/traces/{tid}"
    )
    assert obs.build_trace_url(None) is None


def test_observability_init_failure_fails_open() -> None:
    settings = HiveSettings(
        langfuse_enabled=True,
        langfuse_public_key="pk-test",
        langfuse_secret_key="sk-test",
        langfuse_host="http://localhost:3000",
    )
    with patch("langfuse.Langfuse", side_effect=RuntimeError("Connection refused")):
        obs = SwarmObservability(settings=settings)
        assert not obs.is_enabled

        # All operations fail open
        with obs.start_turn_trace(trace_id="abc") as span:
            assert span is None
        obs.record_generation("gen", "m", [], "out")


def test_observability_enabled_mock_client() -> None:
    settings = HiveSettings(
        langfuse_enabled=True,
        langfuse_public_key="pk-test",
        langfuse_secret_key="sk-test",
        langfuse_host="http://localhost:3000",
    )
    mock_client = MagicMock()
    mock_span = MagicMock()
    mock_cm = MagicMock()
    mock_cm.__enter__.return_value = mock_span
    mock_client.start_as_current_observation.return_value = mock_cm

    with patch("langfuse.Langfuse", return_value=mock_client):
        obs = SwarmObservability(settings=settings)
        assert obs.is_enabled

        tid = obs.generate_trace_id("turn-1")
        with obs.start_turn_trace(
            trace_id=tid,
            scout_id="scout-test",
            garden_id="g-1",
            turn_index=2,
        ) as span:
            assert span is mock_span

        obs.record_generation(
            name="completion",
            model="gemini-3.8-flash",
            input_messages="hello",
            output_text="world",
            usage_details={"input": 12, "output": 8, "total": 20},
            trace_id=tid,
        )

        obs.record_tool_span(
            name="jitter_tool",
            input_data={"delay": 1.2},
            output_data={"sent": True},
            trace_id=tid,
        )

        assert mock_client.start_as_current_observation.call_count >= 3
        obs.flush()
        obs.shutdown()
        assert mock_client.flush.called or mock_client.shutdown.called


@pytest.mark.asyncio
async def test_concurrent_trace_ids_are_unique() -> None:
    obs = get_observability()

    async def _make_trace() -> str:
        await asyncio.sleep(0.001)
        return obs.generate_trace_id()

    trace_ids = await asyncio.gather(*[_make_trace() for _ in range(50)])
    assert len(set(trace_ids)) == 50
    for tid in trace_ids:
        assert len(tid) == 32
