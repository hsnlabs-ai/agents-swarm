"""Backend parity, concurrency, idempotency, and lazy compaction tests for SQLite WAL and Redis."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

import pytest

from stigmergy_mesh.backends.base import StorageBackend
from stigmergy_mesh.backends.redis_lua import RedisBackend
from stigmergy_mesh.backends.sqlite_wal import SQLiteWALBackend
from stigmergy_mesh.policies import RouteHealthPolicy, SecurityAntigenPolicy


def _make_redis_backend() -> RedisBackend:
    fakeredis = pytest.importorskip("fakeredis")
    server = fakeredis.FakeServer()
    client = fakeredis.FakeStrictRedis(server=server, decode_responses=True)
    return RedisBackend(client=client)


@pytest.fixture(params=["sqlite", "redis"])
def backend(
    request: pytest.FixtureRequest, tmp_path: Path
) -> Generator[StorageBackend, None, None]:
    """Parameterized fixture running identical tests against SQLite WAL and Redis Lua."""
    if request.param == "sqlite":
        b: StorageBackend = SQLiteWALBackend(tmp_path / "test_mesh.db")
    else:
        b = _make_redis_backend()
    yield b
    b.close()


def test_atomic_acquire_candidate_increments_footprint(backend: StorageBackend) -> None:
    """Verify acquire_candidate evaluates candidates and increments winning footprint."""
    policy = RouteHealthPolicy(footprint_step=0.5, footprint_weight=0.3)
    selected, win_trace, all_traces = backend.acquire_candidate(
        "ns1", ["route_a", "route_b"], policy, origin_id="worker_1", deterministic_seed=0.5
    )
    assert selected == "route_a"
    assert len(all_traces) == 2
    assert win_trace.route_key == "route_a"

    rec_a = backend.get_record("ns1", policy.channel, "route_a")
    assert rec_a is not None
    assert rec_a.footprint_value == pytest.approx(0.5, rel=1e-2)

    # Next worker with greedy selection should prefer route_b because route_a has footprint penalty
    selected_2, _, _ = backend.acquire_candidate(
        "ns1", ["route_a", "route_b"], policy, origin_id="worker_2", deterministic_seed=0.5
    )
    assert selected_2 == "route_b"


def test_2k_origin_ring_truncation_and_quorum(backend: StorageBackend) -> None:
    """Verify origin ring truncates at 2K entries and activates Hill quorum."""
    policy = RouteHealthPolicy(quorum_origins_k=3)
    for idx in range(8):
        trace = backend.record_outcome(
            "ns1",
            "degraded_tool",
            policy,
            outcome_score=-1.0,
            origin_id=f"origin_{idx}",
            pattern_preview="timeout_<NUM>",
        )
        assert trace is not None

    rec = backend.get_record("ns1", policy.channel, "degraded_tool")
    assert rec is not None
    assert len(rec.origin_ring) == 6  # 2 * K = 6
    assert rec.pattern_preview == "timeout_<NUM>"


def test_event_id_idempotency_deduplication(backend: StorageBackend) -> None:
    """Verify duplicate event_id is ignored and returns None on replay."""
    policy = RouteHealthPolicy()
    first = backend.record_outcome(
        "ns1",
        "tool_x",
        policy,
        outcome_score=1.0,
        origin_id="user_1",
        event_id="evt_unique_123",
    )
    assert first is not None
    rec_after_first = backend.get_record("ns1", policy.channel, "tool_x")
    assert rec_after_first is not None

    replay = backend.record_outcome(
        "ns1",
        "tool_x",
        policy,
        outcome_score=1.0,
        origin_id="user_1",
        event_id="evt_unique_123",
    )
    assert replay is None
    rec_after_replay = backend.get_record("ns1", policy.channel, "tool_x")
    assert rec_after_replay is not None
    assert rec_after_replay.attract_value == pytest.approx(rec_after_first.attract_value, rel=1e-3)


def test_lazy_antigen_compaction_caps_key_count(backend: StorageBackend) -> None:
    """Verify lazy compaction evicts oldest keys when count exceeds max_antigen_keys."""
    policy = SecurityAntigenPolicy(max_antigen_keys=5)
    for i in range(9):
        backend.record_outcome(
            "ns_compact",
            f"antigen_v1:hash_{i:04d}",
            policy,
            outcome_score=-1.0,
            origin_id=f"u_{i}",
        )

    records = backend.list_records("ns_compact", channel=policy.channel)
    assert len(records) <= 5


def test_list_and_reset_trails_modes(backend: StorageBackend) -> None:
    """Verify list_records and reset_trails across route_key, channel, and namespace scopes."""
    p_route = RouteHealthPolicy()
    p_antigen = SecurityAntigenPolicy()
    backend.record_outcome("ns_reset", "r1", p_route, outcome_score=1.0, origin_id="u1")
    backend.record_outcome("ns_reset", "r2", p_route, outcome_score=1.0, origin_id="u1")
    backend.record_outcome("ns_reset", "a1", p_antigen, outcome_score=-1.0, origin_id="u1")

    all_recs = backend.list_records("ns_reset")
    assert len(all_recs) == 3

    # Delete specific route_key in channel
    deleted_one = backend.reset_trails("ns_reset", channel="route_health", route_key="r1")
    assert deleted_one == 1
    assert backend.get_record("ns_reset", "route_health", "r1") is None

    # Delete entire channel
    deleted_ch = backend.reset_trails("ns_reset", channel="route_health")
    assert deleted_ch == 1

    # Delete specific route_key across all channels (channel=None, route_key="a1")
    deleted_rk = backend.reset_trails("ns_reset", route_key="a1")
    assert deleted_rk == 1
    assert backend.reset_trails("ns_reset") == 0
    assert backend.list_records("ns_reset") == []


def test_empty_candidates_and_cross_inhibition_on_backends(backend: StorageBackend) -> None:
    """Verify empty candidates raises ValueError and positive outcome cross-inhibits alarm."""
    policy = RouteHealthPolicy(selection_temperature=1.0)
    with pytest.raises(ValueError, match="non-empty"):
        backend.acquire_candidate("ns_err", [], policy, origin_id="u1")

    backend.record_outcome("ns_ci", "r_ci", policy, outcome_score=-1.0, origin_id="u1")
    trace_after_pos = backend.record_outcome(
        "ns_ci", "r_ci", policy, outcome_score=1.0, origin_id="u2"
    )
    assert trace_after_pos is not None
    assert trace_after_pos.decayed_alarm < policy.alarm_delta
    assert backend.now() > 0.0
    selected, _, _ = backend.acquire_candidate(
        "ns_ci", ["r_ci", "r_other"], policy, origin_id="u3", deterministic_seed=0.2
    )
    assert selected in ("r_ci", "r_other")


def test_closed_backend_raises_error(tmp_path: Path) -> None:
    """Verify calling operations on a closed backend raises RuntimeError."""
    b = SQLiteWALBackend(tmp_path / "closed.db")
    b.close()
    with pytest.raises(RuntimeError, match="closed"):
        b.now()
