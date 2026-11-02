"""Unit tests for Phase 1 biological math engine, policies, and antigen canonicalization."""

from __future__ import annotations

import math

import pytest

from stigmergy_mesh.antigen import (
    ANTIGEN_SCHEMA_VERSION,
    AntigenCanonicalizer,
    canonicalize_text_structure,
    compute_antigen_hash,
)
from stigmergy_mesh.engine import (
    apply_signal,
    compute_decay,
    compute_hill_factor,
    evaluate_record,
    initial_record,
    prune_and_count_origins,
    select_candidate_index,
)
from stigmergy_mesh.policies import (
    AdaptiveStrategyPolicy,
    RouteHealthPolicy,
    SecurityAntigenPolicy,
    TrailPolicy,
)
from stigmergy_mesh.types import DecisionReason


def test_clock_skew_clamping_and_exact_half_life() -> None:
    """Verify t < t_0 clamps dt=0 and elapsed == half_life decays intensity by 50%."""
    assert compute_decay(4.0, elapsed=-15.0, half_life=60.0) == pytest.approx(4.0)
    assert compute_decay(4.0, elapsed=60.0, half_life=60.0) == pytest.approx(2.0)
    assert compute_decay(4.0, elapsed=120.0, half_life=60.0) == pytest.approx(1.0)
    assert compute_decay(0.0, elapsed=30.0, half_life=60.0) == 0.0


def test_policy_validation_and_presets() -> None:
    """Verify policy invariants and built-in factory presets."""
    route_policy = RouteHealthPolicy()
    assert route_policy.channel == "route_health"
    strategy_policy = AdaptiveStrategyPolicy()
    assert strategy_policy.half_life_seconds == 1800.0
    antigen_policy = SecurityAntigenPolicy()
    assert antigen_policy.channel == "antigen"

    with pytest.raises(ValueError, match="half_life_seconds"):
        TrailPolicy(half_life_seconds=0.0)
    with pytest.raises(ValueError, match="alarm_half_life_seconds"):
        TrailPolicy(alarm_half_life_seconds=-1.0)
    with pytest.raises(ValueError, match="footprint_half_life_seconds"):
        TrailPolicy(footprint_half_life_seconds=0.0)
    with pytest.raises(ValueError, match="min_floor"):
        TrailPolicy(min_floor=0.0)
    with pytest.raises(ValueError, match="max_ceiling"):
        TrailPolicy(min_floor=2.0, max_ceiling=1.0)
    with pytest.raises(ValueError, match="quorum_origins_k"):
        TrailPolicy(quorum_origins_k=0)
    with pytest.raises(ValueError, match="hill_exponent_n"):
        TrailPolicy(hill_exponent_n=0.5)
    with pytest.raises(ValueError, match="max_antigen_keys"):
        TrailPolicy(max_antigen_keys=0)


def test_hill_quorum_suppression_vs_activation() -> None:
    """Verify single-origin failures are suppressed while K origins activate Hill quorum."""
    policy = RouteHealthPolicy(quorum_origins_k=3, hill_exponent_n=2.0)
    assert compute_hill_factor(0, 3, 2.0) == 0.0
    # k=1, K=3, n=2 -> 1 / (9 + 1) = 0.1
    assert compute_hill_factor(1, 3, 2.0) == pytest.approx(0.1)
    # k=3, K=3, n=2 -> 9 / (9 + 9) = 0.5
    assert compute_hill_factor(3, 3, 2.0) == pytest.approx(0.5)

    now = 1000.0
    rec = initial_record("ns", policy, "tool_a", now)
    # Single origin bursts 3 times
    for _ in range(3):
        rec = apply_signal(rec, policy, now, outcome_score=-1.0, origin_id="user_1")
    trace_single = evaluate_record(rec, policy, now)
    assert trace_single.active_unique_origins == 1
    assert trace_single.hill_quorum_factor == pytest.approx(0.1)
    assert trace_single.reason == DecisionReason.QUORUM_SUPPRESSED

    # Two additional distinct origins report failure
    rec = apply_signal(rec, policy, now + 1.0, outcome_score=-1.0, origin_id="user_2")
    rec = apply_signal(rec, policy, now + 2.0, outcome_score=-1.0, origin_id="user_3")
    trace_quorum = evaluate_record(rec, policy, now + 2.0)
    assert trace_quorum.active_unique_origins == 3
    assert trace_quorum.hill_quorum_factor == pytest.approx(0.5)
    assert trace_quorum.reason == DecisionReason.ANTIGEN_QUARANTINED


def test_origin_ring_window_and_2k_cap() -> None:
    """Verify origin ring buffer prunes expired origins and caps size at 2K."""
    now = 500.0
    ring = [
        ("old_origin", 100.0),
        ("u1", 490.0),
        ("u2", 491.0),
        ("u3", 492.0),
        ("u4", 493.0),
        ("u5", 494.0),
        ("u6", 495.0),
        ("u7", 496.0),
        ("u1", 498.0),  # duplicate updated later
    ]
    pruned, count = prune_and_count_origins(ring, now=now, window_seconds=180.0, max_entries=6)
    assert count == 6
    origins = [oid for oid, _ in pruned]
    assert "old_origin" not in origins
    assert "u2" not in origins  # oldest active evicted when 7 active > 6 cap
    assert origins[-1] == "u1"


def test_conditional_cross_inhibition_and_max_min_bounds() -> None:
    """Verify cross-inhibition only fires when alarm > min_floor and respects MAX-MIN bounds."""
    policy = RouteHealthPolicy(min_floor=0.05, max_ceiling=5.0)
    now = 100.0
    rec = initial_record("ns", policy, "route_1", now)

    # Reinforce beyond max_ceiling
    for _ in range(10):
        rec = apply_signal(rec, policy, now, outcome_score=1.0, origin_id="u1")
    assert rec.attract_value == pytest.approx(5.0)
    assert rec.alarm_value == 0.0
    trace_max = evaluate_record(rec, policy, now)
    assert trace_max.reason == DecisionReason.MAX_CLAMPED

    # Add alarm, then verify positive outcome cross-inhibits alarm
    rec_alarm = apply_signal(rec, policy, now, outcome_score=-1.0, origin_id="u1")
    assert rec_alarm.alarm_value == pytest.approx(2.0)
    rec_inhibited = apply_signal(rec_alarm, policy, now, outcome_score=1.0, origin_id="u2")
    # cross_inhibition_factor (0.5) * alarm_delta (2.0) = 1.0 reduction
    assert rec_inhibited.alarm_value == pytest.approx(1.0)


def test_footprint_depletion_and_min_floor_probe() -> None:
    """Verify footprint claims reduce score and extreme penalties clamp to min_floor."""
    policy = RouteHealthPolicy(min_floor=0.05, footprint_step=0.5, footprint_weight=0.3)
    now = 200.0
    rec = initial_record("ns", policy, "route_fp", now)
    rec_claimed = apply_signal(
        rec, policy, now, outcome_score=0.0, origin_id="w1", claim_footprint=True
    )
    assert rec_claimed.footprint_value == pytest.approx(0.5)
    trace = evaluate_record(rec_claimed, policy, now)
    assert trace.composite_score == pytest.approx(1.0 - 0.3 * 0.5)

    # Heavy footprint forces MIN_FLOOR_PROBE
    rec_heavy = rec
    for _ in range(20):
        rec_heavy = apply_signal(
            rec_heavy, policy, now, outcome_score=0.0, origin_id="w1", claim_footprint=True
        )
    trace_floor = evaluate_record(rec_heavy, policy, now)
    assert trace_floor.composite_score == pytest.approx(policy.min_floor)
    assert trace_floor.reason == DecisionReason.MIN_FLOOR_PROBE


def test_select_candidate_index_greedy_and_temperature() -> None:
    """Verify greedy selection, basal floor exploration probe, and temperature sampling."""
    policy = RouteHealthPolicy(min_floor=0.10, selection_temperature=0.0)
    now = 100.0
    r_low = initial_record("ns", policy, "low", now)
    r_high = apply_signal(
        initial_record("ns", policy, "high", now),
        policy,
        now,
        outcome_score=2.0,
        origin_id="u1",
    )
    traces = [evaluate_record(r_low, policy, now), evaluate_record(r_high, policy, now)]

    # Greedy picks index 1 when rand_u >= min_floor
    assert select_candidate_index(traces, policy, rand_u=0.5) == 1
    # Basal probe picks index 0 when rand_u in [0, min_floor/2)
    assert select_candidate_index(traces, policy, rand_u=0.01) == 0
    assert select_candidate_index(traces, policy, rand_u=0.08) == 1
    assert select_candidate_index([traces[0]], policy, rand_u=0.5) == 0

    with pytest.raises(ValueError, match="non-empty"):
        select_candidate_index([], policy, rand_u=0.5)

    temp_policy = RouteHealthPolicy(selection_temperature=1.0)
    assert select_candidate_index(traces, temp_policy, rand_u=0.01) == 0
    assert select_candidate_index(traces, temp_policy, rand_u=0.95) == 1


def test_antigen_canonicalization_strips_pii_and_entropy() -> None:
    """Verify UUIDs, emails, paths with digits, quoted strings, and numbers are stripped."""
    msg_a = (
        "User alice@example.com (id 550e8400-e29b-41d4-a716-446655440000) "
        "failed GET https://api.internal/v2/orders/98765 with token 'secret_tok_1' code 503"
    )
    msg_b = (
        "User bob.smith@corp.org (id 123e4567-e89b-12d3-a456-426614174000) "
        "failed GET https://api.internal/v2/orders/11111 with token 'other_secret' code 504"
    )
    canon_a = canonicalize_text_structure(msg_a)
    canon_b = canonicalize_text_structure(msg_b)
    assert canon_a == canon_b
    assert "alice@example.com" not in canon_a
    assert "550e8400" not in canon_a
    assert "secret_tok_1" not in canon_a
    assert "<EMAIL>" in canon_a
    assert "<UUID>" in canon_a
    assert "<PATH>" in canon_a
    assert "<STR>" in canon_a
    assert "<NUM>" in canon_a

    key_a, preview_a = compute_antigen_hash("billing_api", "TimeoutError", msg_a, 503)
    key_b, _ = AntigenCanonicalizer.hash_exception(
        "billing_api", TimeoutError(msg_b), status_code=503
    )
    assert key_a == key_b
    assert key_a.startswith(f"{ANTIGEN_SCHEMA_VERSION}:")
    assert AntigenCanonicalizer.canonicalize(msg_a) == preview_a
    assert not math.isnan(len(preview_a))
