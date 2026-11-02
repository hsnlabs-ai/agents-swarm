"""Integration tests for StigmergyMesh decorators, selection, receipts, and fail-open behavior."""

from __future__ import annotations

import inspect
from pathlib import Path

import pytest

from stigmergy_mesh import (
    AdaptiveStrategyPolicy,
    AntigenQuarantinedError,
    DecisionReason,
    RouteHealthPolicy,
    StigmergyMesh,
    get_current_origin,
    origin_context,
)
from stigmergy_mesh.receipts import decode_and_verify_receipt, encode_receipt


def test_sync_and_async_trail_preserves_signature() -> None:
    """Verify @mesh.trail preserves inspect.signature on both sync and async functions."""
    mesh = StigmergyMesh(":memory:")

    @mesh.trail("search_api")
    def sync_tool(query: str, limit: int = 10) -> str:
        return f"{query}:{limit}"

    @mesh.trail("async_search_api")
    async def async_tool(query: str, limit: int = 5) -> str:
        return f"async:{query}:{limit}"

    sig_sync = inspect.signature(sync_tool)
    assert list(sig_sync.parameters.keys()) == ["query", "limit"]
    assert sig_sync.parameters["limit"].default == 10

    sig_async = inspect.signature(async_tool)
    assert list(sig_async.parameters.keys()) == ["query", "limit"]
    assert sig_async.parameters["limit"].default == 5

    assert sync_tool("hello", 3) == "hello:3"
    mesh.close()


@pytest.mark.asyncio
async def test_origin_context_sync_and_async_propagation() -> None:
    """Verify origin_context supports both with and async with and resets cleanly."""
    assert get_current_origin() == "anonymous_origin"
    with origin_context("tenant_sync"):
        assert get_current_origin() == "tenant_sync"
        async with origin_context("tenant_async"):
            assert get_current_origin() == "tenant_async"
        assert get_current_origin() == "tenant_sync"
    assert get_current_origin() == "anonymous_origin"

    with pytest.raises(ValueError, match="origin_id"):
        origin_context("   ")


@pytest.mark.asyncio
async def test_sybil_resistance_and_multi_origin_quarantine() -> None:
    """Verify single-origin failure bursts do not quarantine a route, while K origins do."""
    mesh = StigmergyMesh(":memory:")
    policy = RouteHealthPolicy(
        quorum_origins_k=3, alarm_delta=2.5, antigen_quarantine_threshold=1.5
    )
    should_fail = True

    @mesh.trail("fragile_provider", policy=policy)
    async def call_provider(payload: str) -> str:
        if should_fail:
            raise ConnectionError(f"Connection reset for payload '{payload}' id 99123")
        return "ok"

    # Single origin triggers 5 failures in a burst -> should NOT quarantine route
    with origin_context("noisy_user_1"):
        for _ in range(5):
            with pytest.raises(ConnectionError):
                await call_provider("req")

    # Healthy user still executes without AntigenQuarantinedError when provider recovers
    should_fail = False
    with origin_context("healthy_user"):
        assert await call_provider("req") == "ok"

    # Now 2 more distinct origins (total 3 = quorum K) encounter failures -> triggers quarantine
    should_fail = True
    for idx in range(2, 4):
        with origin_context(f"distinct_origin_{idx}"), pytest.raises(ConnectionError):
            await call_provider("req")

    with origin_context("another_user"):
        with pytest.raises(AntigenQuarantinedError) as exc_info:
            await call_provider("req")
        assert exc_info.value.trace.reason == DecisionReason.ANTIGEN_QUARANTINED

    # Verify antigen hash was also recorded in the antigen channel
    antigen_records = mesh.backend.list_records(mesh.namespace, channel="antigen")
    assert len(antigen_records) == 1
    assert antigen_records[0].pattern_preview is not None
    assert "<STR>" in antigen_records[0].pattern_preview
    mesh.close()


@pytest.mark.asyncio
async def test_route_failover_and_hmac_receipt_confirmation() -> None:
    """Verify candidate failover and delayed HMAC receipt confirmation with idempotency."""
    mesh = StigmergyMesh(":memory:", secret_key="test-secret-key")
    policy = AdaptiveStrategyPolicy()

    sel = await mesh.aselect(
        ["strategy_a", "strategy_b"],
        policy=policy,
        origin_id="worker_alpha",
        deterministic_seed=0.5,
    )
    assert sel.selected_key in ("strategy_a", "strategy_b")
    assert sel.receipt_token

    # Confirm positive outcome via receipt
    trace = await mesh.aconfirm_outcome(
        sel.receipt_token,
        score=1.0,
        policy=policy,
        event_id="webhook_evt_1",
    )
    assert trace is not None
    assert trace.decayed_attract > policy.initial_attract

    # Replay same event_id -> deduplicated (returns None)
    replay_trace = await mesh.aconfirm_outcome(
        sel.receipt_token,
        score=1.0,
        policy=policy,
        event_id="webhook_evt_1",
    )
    assert replay_trace is None

    # Tampered receipt token raises ValueError
    with pytest.raises(ValueError, match="HMAC"):
        mesh.confirm_outcome(sel.receipt_token + "tamper", score=1.0)

    # Expired receipt token raises ValueError
    old_token = encode_receipt(
        b"test-secret-key",
        namespace="default",
        channel="strategy",
        route_key="strategy_a",
        origin_id="u1",
        issued_at=100.0,
    )
    with pytest.raises(ValueError, match="expired"):
        decode_and_verify_receipt(b"test-secret-key", old_token, max_age_seconds=60.0, now=500.0)

    mesh.close()


def test_fail_open_degradation_when_storage_closed(tmp_path: Path) -> None:
    """Verify StigmergyMesh degrades fail-open to default candidate when storage fails."""
    mesh = StigmergyMesh(tmp_path / "failopen.db", fail_open=True)
    mesh.close()

    res = mesh.select(["primary_route", "backup_route"])
    assert res.selected_key == "primary_route"
    assert res.trace.reason == DecisionReason.FAIL_OPEN_DEFAULT
    assert mesh.fail_open_count == 1

    @mesh.trail("decorated_route", validator=lambda x: 0.8)
    def run_task() -> str:
        return "completed_despite_storage_down"

    assert run_task() == "completed_despite_storage_down"
    assert mesh.fail_open_count >= 2


def test_fail_closed_raises_and_sync_trail_exception_recording(tmp_path: Path) -> None:
    """Verify fail_open=False propagates storage errors and sync @mesh.trail records exceptions."""
    mesh = StigmergyMesh(tmp_path / "sync_err.db", secret_key=b"bytes-secret", fail_open=False)

    with pytest.raises(ValueError, match="non-empty"):
        mesh.select([])

    @mesh.trail("sync_failing_tool", record_antigens=True)
    def broken_sync() -> str:
        raise RuntimeError("Database connection 10.0.0.1 failed for 'admin'")

    with origin_context("caller_sync"), pytest.raises(RuntimeError, match="Database connection"):
        broken_sync()

    antigens = mesh.backend.list_records(mesh.namespace, channel="antigen")
    assert len(antigens) == 1

    mesh.close()
    with pytest.raises(RuntimeError, match="closed"):
        mesh.select(["a", "b"])


def test_receipt_edge_cases_and_set_current_origin() -> None:
    """Verify receipt validation edge cases and set_current_origin."""
    from stigmergy_mesh.context import _ORIGIN_VAR, set_current_origin

    tok = set_current_origin("manual_origin")
    assert get_current_origin() == "manual_origin"
    _ORIGIN_VAR.reset(tok)

    with pytest.raises(ValueError, match="non-empty"):
        set_current_origin("")

    with pytest.raises(ValueError, match="format"):
        decode_and_verify_receipt(b"sec", "no_dot_token")

    with pytest.raises(ValueError, match="structure"):
        decode_and_verify_receipt(b"sec", "a.b.c")


def test_opentelemetry_recording_span_attributes(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify emit_decision_telemetry attaches span attributes when a span is recording."""
    from opentelemetry import trace as otel_trace

    recorded: dict[str, object] = {}

    class DummySpan:
        def is_recording(self) -> bool:
            return True

        def set_attribute(self, key: str, value: object) -> None:
            recorded[key] = value

    monkeypatch.setattr(otel_trace, "get_current_span", lambda: DummySpan())
    mesh = StigmergyMesh(":memory:")
    sel = mesh.select(["route_otel"], deterministic_seed=0.5)
    assert recorded["stigmergy.route_key"] == "route_otel"
    assert recorded["stigmergy.operation"] == "select"
    assert sel.selected_key == "route_otel"
    mesh.close()

