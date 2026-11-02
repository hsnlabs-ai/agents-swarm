"""Pure-Python biological math engine for pheromone decay, quorum, and MAX-MIN regulation."""

from __future__ import annotations

import math
from collections.abc import Sequence

from stigmergy_mesh.policies import TrailPolicy
from stigmergy_mesh.types import DecisionReason, DecisionTrace, TrailRecord

LN2 = math.log(2.0)


def initial_record(
    namespace: str,
    policy: TrailPolicy,
    route_key: str,
    now: float,
) -> TrailRecord:
    """Return a default TrailRecord initialized at basal state."""
    return TrailRecord(
        namespace=namespace,
        channel=policy.channel,
        route_key=route_key,
        attract_value=policy.initial_attract,
        alarm_value=0.0,
        footprint_value=0.0,
        updated_at=now,
        origin_ring=(),
        pattern_preview=None,
        schema_version=1,
    )


def compute_decay(value: float, elapsed: float, half_life: float) -> float:
    """Compute continuous exponential decay with non-negative elapsed time clamping."""
    if value <= 0.0:
        return 0.0
    dt = max(0.0, elapsed)
    decay_lambda = LN2 / half_life
    return value * math.exp(-decay_lambda * dt)


def prune_and_count_origins(
    origin_ring: Sequence[tuple[str, float]],
    now: float,
    window_seconds: float,
    max_entries: int,
) -> tuple[tuple[tuple[str, float], ...], int]:
    """Filter active origins within the decay window, deduplicate by origin_id, and cap at 2K."""
    latest_by_origin: dict[str, float] = {}
    for origin_id, ts in origin_ring:
        age = max(0.0, now - ts)
        if age <= window_seconds:
            prev = latest_by_origin.get(origin_id)
            if prev is None or ts > prev:
                latest_by_origin[origin_id] = ts

    sorted_items = sorted(latest_by_origin.items(), key=lambda item: item[1])
    if max_entries > 0 and len(sorted_items) > max_entries:
        sorted_items = sorted_items[-max_entries:]

    pruned_ring = tuple((oid, ts) for oid, ts in sorted_items)
    return pruned_ring, len(pruned_ring)


def compute_hill_factor(unique_origins: int, k_half: int, hill_n: float) -> float:
    """Compute the Hill quorum activation factor H(k) = k^n / (K^n + k^n)."""
    if unique_origins <= 0:
        return 0.0
    u_pow = float(unique_origins) ** hill_n
    k_pow = float(k_half) ** hill_n
    return u_pow / (k_pow + u_pow)


def evaluate_record(
    record: TrailRecord,
    policy: TrailPolicy,
    now: float,
) -> DecisionTrace:
    """Run the 5-stage biological evaluation pipeline on a TrailRecord."""
    dt = max(0.0, now - record.updated_at)
    decayed_attract = compute_decay(record.attract_value, dt, policy.half_life_seconds)
    decayed_alarm = compute_decay(record.alarm_value, dt, policy.alarm_half_life_seconds)
    decayed_footprint = compute_decay(
        record.footprint_value, dt, policy.footprint_half_life_seconds
    )

    window_seconds = 3.0 * policy.alarm_half_life_seconds
    max_entries = 2 * policy.quorum_origins_k
    _, active_unique_origins = prune_and_count_origins(
        record.origin_ring, now, window_seconds, max_entries
    )

    hill = compute_hill_factor(
        active_unique_origins, policy.quorum_origins_k, policy.hill_exponent_n
    )
    effective_alarm = decayed_alarm * hill
    raw_score = (
        decayed_attract
        - effective_alarm
        - (policy.footprint_weight * decayed_footprint)
    )
    composite_score = min(policy.max_ceiling, max(policy.min_floor, raw_score))

    if (
        effective_alarm >= policy.antigen_quarantine_threshold
        and active_unique_origins >= policy.quorum_origins_k
    ):
        reason = DecisionReason.ANTIGEN_QUARANTINED
    elif raw_score <= policy.min_floor:
        reason = DecisionReason.MIN_FLOOR_PROBE
    elif (
        decayed_alarm > policy.min_floor
        and 0 < active_unique_origins < policy.quorum_origins_k
    ):
        reason = DecisionReason.QUORUM_SUPPRESSED
    elif raw_score >= policy.max_ceiling:
        reason = DecisionReason.MAX_CLAMPED
    else:
        reason = DecisionReason.NORMAL

    return DecisionTrace(
        namespace=record.namespace,
        channel=record.channel,
        route_key=record.route_key,
        eval_timestamp=now,
        elapsed_seconds=dt,
        decayed_attract=decayed_attract,
        decayed_alarm=decayed_alarm,
        decayed_footprint=decayed_footprint,
        active_unique_origins=active_unique_origins,
        hill_quorum_factor=hill,
        composite_score=composite_score,
        reason=reason,
    )


def select_candidate_index(
    traces: Sequence[DecisionTrace],
    policy: TrailPolicy,
    rand_u: float,
) -> int:
    """Select a candidate index given evaluated traces and a uniform random draw in [0, 1)."""
    if not traces:
        raise ValueError("traces must be non-empty")
    if len(traces) == 1:
        return 0

    u = max(0.0, min(0.999999999999, rand_u))
    if policy.selection_temperature <= 0.0:
        if u < policy.min_floor:
            return int((u / policy.min_floor) * len(traces)) % len(traces)
        best_idx = 0
        best_score = traces[0].composite_score
        for idx in range(1, len(traces)):
            if traces[idx].composite_score > best_score:
                best_score = traces[idx].composite_score
                best_idx = idx
        return best_idx

    inv_temp = 1.0 / policy.selection_temperature
    weights = [
        max(policy.min_floor, trace.composite_score) ** inv_temp for trace in traces
    ]
    total = sum(weights)
    if total <= 0.0:
        return 0
    threshold = u * total
    cumulative = 0.0
    for idx, weight in enumerate(weights):
        cumulative += weight
        if threshold < cumulative:
            return idx
    return len(traces) - 1


def apply_signal(
    record: TrailRecord,
    policy: TrailPolicy,
    now: float,
    *,
    outcome_score: float,
    origin_id: str,
    claim_footprint: bool = False,
    pattern_preview: str | None = None,
) -> TrailRecord:
    """Apply footprint claim, outcome reinforcement, or alarm inhibition to a TrailRecord."""
    dt = max(0.0, now - record.updated_at)
    decayed_attract = compute_decay(record.attract_value, dt, policy.half_life_seconds)
    decayed_alarm = compute_decay(record.alarm_value, dt, policy.alarm_half_life_seconds)
    decayed_footprint = compute_decay(
        record.footprint_value, dt, policy.footprint_half_life_seconds
    )

    window_seconds = 3.0 * policy.alarm_half_life_seconds
    max_entries = 2 * policy.quorum_origins_k
    pruned_ring, _ = prune_and_count_origins(
        record.origin_ring, now, window_seconds, max_entries
    )

    new_attract = min(policy.max_ceiling, max(policy.min_floor, decayed_attract))
    new_alarm = decayed_alarm
    new_footprint = decayed_footprint

    if claim_footprint:
        new_footprint = min(
            policy.max_ceiling, decayed_footprint + policy.footprint_step
        )

    if outcome_score > 0.0:
        new_attract = min(
            policy.max_ceiling,
            max(
                policy.min_floor,
                decayed_attract + outcome_score * policy.reinforce_delta,
            ),
        )
        if decayed_alarm > policy.min_floor:
            new_alarm = max(
                0.0,
                decayed_alarm
                - outcome_score * policy.cross_inhibition_factor * policy.alarm_delta,
            )
    elif outcome_score < 0.0:
        updated_ring_input = (*pruned_ring, (origin_id, now))
        pruned_ring, _ = prune_and_count_origins(
            updated_ring_input, now, window_seconds, max_entries
        )
        new_alarm = min(
            policy.max_ceiling,
            decayed_alarm + abs(outcome_score) * policy.alarm_delta,
        )

    return TrailRecord(
        namespace=record.namespace,
        channel=record.channel,
        route_key=record.route_key,
        attract_value=new_attract,
        alarm_value=new_alarm,
        footprint_value=new_footprint,
        updated_at=now,
        origin_ring=pruned_ring,
        pattern_preview=pattern_preview if pattern_preview is not None else record.pattern_preview,
        schema_version=record.schema_version,
    )
