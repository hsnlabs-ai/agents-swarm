"""Reproducible multi-worker swarm simulation benchmark for Stigmergy Mesh.

Compares three coordination regimes across 4 operational phases:
  1. Normal Operation (0..25%): Primary route healthy (99% success), Secondary (65% success).
  2. Sybil Single-Origin Burst (25..50%): A single noisy origin floods errors on Primary while
     Primary remains healthy for normal origins.
  3. Real Multi-Origin Outage (50..75%): Primary degrades to 5% success across all origins.
  4. Organic Recovery (75..100%): Primary recovers to 98% success; measures adaptation speed.
"""

from __future__ import annotations

import argparse
import json
import random
from dataclasses import asdict, dataclass
from pathlib import Path

from stigmergy_mesh import RouteHealthPolicy, SQLiteWALBackend, StigmergyMesh


@dataclass
class RegimeMetrics:
    """Aggregated operational metrics for a single coordination regime."""

    regime: str
    episodes: int
    overall_success_rate: float
    wasted_failed_calls: int
    sybil_false_trip_rate: float
    outage_success_rate: float
    recovery_adaptation_episodes: int


def _environment_outcome(
    route: str,
    phase: str,
    is_sybil_burst: bool,
    rng: random.Random,
) -> bool:
    if is_sybil_burst:
        # Malformed request from a single looping origin fails validation on any route
        return False
    if route == "route_primary":
        if phase == "outage":
            return rng.random() < 0.02
        return rng.random() < 0.99
    # route_secondary: backup provider (handles outage failover well, but lower baseline accuracy)
    if phase == "outage":
        return rng.random() < 0.94
    return rng.random() < 0.65


def _phase_for_step(step: int, episodes: int) -> tuple[str, bool, str]:
    q1 = episodes // 4
    q2 = episodes // 2
    q3 = (3 * episodes) // 4
    if step < q1:
        return "normal", False, f"origin_{(step % 8) + 1}"
    if step < q2:
        # Single-origin burst: 4 consecutive failures from one looping origin every 12 steps
        if (step % 12) < 4:
            return "sybil", True, "sybil_attacker_origin"
        return "sybil", False, f"origin_{(step % 8) + 1}"
    if step < q3:
        return "outage", False, f"origin_{(step % 8) + 1}"
    return "recovery", False, f"origin_{(step % 8) + 1}"


def simulate_amnesic_baseline(episodes: int, seed: int) -> RegimeMetrics:
    """Simulate isolated amnesic workers that always pick primary first without shared memory."""
    rng = random.Random(seed)
    successes = 0
    wasted_failures = 0
    sybil_healthy_total = 0
    sybil_false_trips = 0
    outage_total = 0
    outage_successes = 0

    for step in range(episodes):
        phase, is_sybil, _ = _phase_for_step(step, episodes)
        route = "route_primary"
        ok = _environment_outcome(route, phase, is_sybil, rng)
        if phase == "sybil" and not is_sybil:
            sybil_healthy_total += 1
            if route != "route_primary":
                sybil_false_trips += 1
        if phase == "outage":
            outage_total += 1
            if ok:
                outage_successes += 1
        if not is_sybil:
            if ok:
                successes += 1
            else:
                wasted_failures += 1

    valid_episodes = sum(
        1 for s in range(episodes) if not _phase_for_step(s, episodes)[1]
    )
    return RegimeMetrics(
        regime="Baseline Amnesic Swarm",
        episodes=episodes,
        overall_success_rate=round(successes / max(1, valid_episodes), 4),
        wasted_failed_calls=wasted_failures,
        sybil_false_trip_rate=round(sybil_false_trips / max(1, sybil_healthy_total), 4),
        outage_success_rate=round(outage_successes / max(1, outage_total), 4),
        recovery_adaptation_episodes=0,
    )


def simulate_global_circuit_breaker(episodes: int, seed: int) -> RegimeMetrics:
    """Simulate an unweighted binary global circuit breaker (trips after 3 raw failures)."""
    rng = random.Random(seed)
    successes = 0
    wasted_failures = 0
    sybil_healthy_total = 0
    sybil_false_trips = 0
    outage_total = 0
    outage_successes = 0

    consecutive_failures = 0
    breaker_open_until = -1
    cooldown_steps = 60
    q3 = (3 * episodes) // 4
    recovery_adapted_at: int | None = None

    for step in range(episodes):
        phase, is_sybil, _ = _phase_for_step(step, episodes)
        if step < breaker_open_until:
            route = "route_secondary"
        else:
            route = "route_primary"

        if phase == "sybil" and not is_sybil:
            sybil_healthy_total += 1
            if route != "route_primary":
                sybil_false_trips += 1

        if phase == "recovery" and route == "route_primary" and recovery_adapted_at is None:
            recovery_adapted_at = step - q3

        ok = _environment_outcome(route, phase, is_sybil, rng)
        if route == "route_primary":
            if not ok:
                consecutive_failures += 1
                if consecutive_failures >= 3:
                    breaker_open_until = step + cooldown_steps
            else:
                consecutive_failures = 0

        if phase == "outage":
            outage_total += 1
            if ok:
                outage_successes += 1
        if not is_sybil:
            if ok:
                successes += 1
            else:
                wasted_failures += 1

    valid_episodes = sum(
        1 for s in range(episodes) if not _phase_for_step(s, episodes)[1]
    )
    return RegimeMetrics(
        regime="Single-Threshold Global Circuit Breaker",
        episodes=episodes,
        overall_success_rate=round(successes / max(1, valid_episodes), 4),
        wasted_failed_calls=wasted_failures,
        sybil_false_trip_rate=round(sybil_false_trips / max(1, sybil_healthy_total), 4),
        outage_success_rate=round(outage_successes / max(1, outage_total), 4),
        recovery_adaptation_episodes=(
            recovery_adapted_at if recovery_adapted_at is not None else episodes // 4
        ),
    )


def simulate_stigmergy_mesh(episodes: int, workers: int, seed: int) -> RegimeMetrics:
    """Simulate Stigmergy Mesh with Hill quorum, MAX-MIN canary floor, and cross-inhibition."""
    rng = random.Random(seed)
    sim_time = [1000.0]
    backend = SQLiteWALBackend(":memory:", clock=lambda: sim_time[0])
    mesh = StigmergyMesh(backend, namespace="bench")
    policy = RouteHealthPolicy(
        half_life_seconds=18.0,
        alarm_half_life_seconds=15.0,
        footprint_half_life_seconds=1.0,
        min_floor=0.06,
        max_ceiling=3.0,
        initial_attract=1.5,
        reinforce_delta=0.9,
        alarm_delta=2.0,
        cross_inhibition_factor=0.9,
        footprint_step=0.1,
        footprint_weight=0.05,
        quorum_origins_k=3,
        hill_exponent_n=3.0,
    )

    successes = 0
    wasted_failures = 0
    sybil_healthy_total = 0
    sybil_false_trips = 0
    outage_total = 0
    outage_successes = 0
    q3 = (3 * episodes) // 4
    recovery_adapted_at: int | None = None
    consecutive_primary_in_recovery = 0

    for step in range(episodes):
        sim_time[0] += 1.0
        phase, is_sybil, origin_id = _phase_for_step(step, episodes)
        origin_with_worker = (
            origin_id if is_sybil else f"{origin_id}_w{step % max(1, workers)}"
        )
        sel = mesh.select(
            ["route_primary", "route_secondary"],
            policy=policy,
            origin_id=origin_with_worker,
            deterministic_seed=rng.random(),
        )
        route = sel.selected_key

        if phase == "sybil" and not is_sybil:
            sybil_healthy_total += 1
            if route != "route_primary":
                sybil_false_trips += 1

        ok = _environment_outcome(route, phase, is_sybil, rng)
        score = 1.0 if ok else -1.0
        mesh.backend.record_outcome(
            mesh.namespace,
            route,
            policy,
            outcome_score=score,
            origin_id=origin_with_worker,
        )

        if phase == "recovery":
            if route == "route_primary" and ok:
                consecutive_primary_in_recovery += 1
                if consecutive_primary_in_recovery >= 3 and recovery_adapted_at is None:
                    recovery_adapted_at = step - q3
            else:
                consecutive_primary_in_recovery = 0

        if phase == "outage":
            outage_total += 1
            if ok:
                outage_successes += 1
        if not is_sybil:
            if ok:
                successes += 1
            else:
                wasted_failures += 1

    mesh.close()
    valid_episodes = sum(
        1 for s in range(episodes) if not _phase_for_step(s, episodes)[1]
    )
    return RegimeMetrics(
        regime="Stigmergy Mesh (Hill Quorum + MAX-MIN + Cross-Inhibition)",
        episodes=episodes,
        overall_success_rate=round(successes / max(1, valid_episodes), 4),
        wasted_failed_calls=wasted_failures,
        sybil_false_trip_rate=round(sybil_false_trips / max(1, sybil_healthy_total), 4),
        outage_success_rate=round(outage_successes / max(1, outage_total), 4),
        recovery_adaptation_episodes=(
            recovery_adapted_at if recovery_adapted_at is not None else episodes // 4
        ),
    )


def format_markdown_table(results: list[RegimeMetrics]) -> str:
    """Format simulation results as a Markdown comparison table."""
    lines = [
        (
            "| Coordination Regime | Overall Success | Wasted Failed Calls "
            "| Sybil False-Trip Rate | Outage Success Rate | Recovery Adaptation (Episodes) |"
        ),
        "| :--- | :---: | :---: | :---: | :---: | :---: |",
    ]
    for r in results:
        lines.append(
            f"| **{r.regime}** | {r.overall_success_rate * 100:.1f}% | "
            f"{r.wasted_failed_calls} | {r.sybil_false_trip_rate * 100:.1f}% | "
            f"{r.outage_success_rate * 100:.1f}% | {r.recovery_adaptation_episodes} |"
        )
    return "\n".join(lines)


def run_benchmark(
    episodes: int = 1000,
    workers: int = 8,
    seed: int = 42,
    json_out: str | None = None,
) -> list[RegimeMetrics]:
    """Run all three simulation regimes and optionally write JSON results."""
    results = [
        simulate_amnesic_baseline(episodes=episodes, seed=seed),
        simulate_global_circuit_breaker(episodes=episodes, seed=seed),
        simulate_stigmergy_mesh(episodes=episodes, workers=workers, seed=seed),
    ]
    print("\n### Stigmergy Mesh — Swarm Simulation Benchmark\n")
    print(f"Parameters: `episodes={episodes}`, `workers={workers}`, `seed={seed}`\n")
    print(format_markdown_table(results))

    if json_out:
        out_path = Path(json_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "parameters": {"episodes": episodes, "workers": workers, "seed": seed},
            "results": [asdict(r) for r in results],
        }
        out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return results


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run Stigmergy Mesh multi-worker swarm simulation benchmark."
    )
    parser.add_argument("--episodes", type=int, default=1000, help="Total simulation episodes")
    parser.add_argument("--workers", type=int, default=8, help="Simulated parallel workers")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for reproducibility")
    parser.add_argument("--json-out", type=str, default=None, help="Optional JSON output path")
    args = parser.parse_args()
    run_benchmark(
        episodes=args.episodes,
        workers=args.workers,
        seed=args.seed,
        json_out=args.json_out,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
