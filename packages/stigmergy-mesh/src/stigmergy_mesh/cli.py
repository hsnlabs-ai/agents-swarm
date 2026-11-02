"""Operational diagnostics and recovery CLI (`stigmergy-mesh inspect`, `explain`, `reset`)."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence

from stigmergy_mesh.backends.base import StorageBackend
from stigmergy_mesh.backends.redis_lua import RedisBackend
from stigmergy_mesh.backends.sqlite_wal import SQLiteWALBackend
from stigmergy_mesh.engine import evaluate_record
from stigmergy_mesh.policies import (
    AdaptiveStrategyPolicy,
    RouteHealthPolicy,
    SecurityAntigenPolicy,
    TrailPolicy,
)


def _resolve_policy_for_channel(channel: str) -> TrailPolicy:
    presets: dict[str, TrailPolicy] = {
        "route_health": RouteHealthPolicy(),
        "strategy": AdaptiveStrategyPolicy(),
        "antigen": SecurityAntigenPolicy(),
    }
    return presets.get(channel, TrailPolicy(channel=channel))


def _open_backend(db_spec: str) -> StorageBackend:
    if db_spec.startswith(("redis://", "rediss://")):
        return RedisBackend(db_spec)
    return SQLiteWALBackend(db_spec)


def _cmd_inspect(args: argparse.Namespace) -> int:
    backend = _open_backend(args.db)
    try:
        now = backend.now()
        records = backend.list_records(args.namespace, channel=args.channel)
        rows = []
        for rec in records:
            policy = _resolve_policy_for_channel(rec.channel)
            trace = evaluate_record(rec, policy, now)
            rows.append(
                {
                    "namespace": trace.namespace,
                    "channel": trace.channel,
                    "route_key": trace.route_key,
                    "composite_score": round(trace.composite_score, 4),
                    "decayed_attract": round(trace.decayed_attract, 4),
                    "decayed_alarm": round(trace.decayed_alarm, 4),
                    "decayed_footprint": round(trace.decayed_footprint, 4),
                    "active_unique_origins": trace.active_unique_origins,
                    "hill_quorum_factor": round(trace.hill_quorum_factor, 4),
                    "reason": trace.reason.value,
                    "pattern_preview": rec.pattern_preview,
                }
            )

        if args.json:
            print(json.dumps(rows, indent=2))
            return 0

        if not rows:
            print(f"No active trails found in namespace '{args.namespace}'.")
            return 0

        header = (
            f"{'CHANNEL':<14} {'ROUTE_KEY':<28} {'SCORE':>8} "
            f"{'ATTRACT':>8} {'ALARM':>8} {'ORIGINS':>7} {'REASON':<20}"
        )
        print(header)
        print("-" * len(header))
        for r in rows:
            print(
                f"{r['channel']!s:<14} {str(r['route_key'])[:28]:<28} "
                f"{float(r['composite_score']):>8.4f} {float(r['decayed_attract']):>8.4f} "
                f"{float(r['decayed_alarm']):>8.4f} {int(r['active_unique_origins']):>7d} "
                f"{r['reason']!s:<20}"
            )
        return 0
    finally:
        backend.close()


def _cmd_explain(args: argparse.Namespace) -> int:
    backend = _open_backend(args.db)
    try:
        now = backend.now()
        rec = backend.get_record(args.namespace, args.channel, args.route_key)
        if rec is None:
            print(
                f"Trail '{args.route_key}' not found in {args.namespace}/{args.channel}.",
                file=sys.stderr,
            )
            return 1

        policy = _resolve_policy_for_channel(args.channel)
        trace = evaluate_record(rec, policy, now)
        fp_penalty = policy.footprint_weight * trace.decayed_footprint
        effective_alarm = trace.decayed_alarm * trace.hill_quorum_factor

        print(f"DecisionTrace Breakdown for {trace.namespace}/{trace.channel}/{trace.route_key}")
        print(f"  Composite Score      : {trace.composite_score:.4f}")
        print(f"  Decision Reason      : {trace.reason.value}")
        print(f"  Elapsed Seconds      : {trace.elapsed_seconds:.3f}s")
        print(
            f"  Decayed Attract      : {trace.decayed_attract:.4f} "
            f"(half-life: {policy.half_life_seconds:.1f}s)"
        )
        print(
            f"  Decayed Alarm        : {trace.decayed_alarm:.4f} "
            f"(half-life: {policy.alarm_half_life_seconds:.1f}s)"
        )
        print(
            f"  Active Unique Origins: {trace.active_unique_origins} "
            f"(K={policy.quorum_origins_k}, Hill factor={trace.hill_quorum_factor:.4f})"
        )
        print(f"  Effective Alarm      : -{effective_alarm:.4f}")
        print(f"  Footprint Penalty    : -{fp_penalty:.4f}")
        if rec.pattern_preview:
            print(f"  Pattern Preview      : {rec.pattern_preview}")
        return 0
    finally:
        backend.close()


def _cmd_reset(args: argparse.Namespace) -> int:
    backend = _open_backend(args.db)
    try:
        deleted = backend.reset_trails(
            args.namespace,
            channel=args.channel,
            route_key=args.route_key,
        )
        print(f"Cleared {deleted} trail record(s) from namespace '{args.namespace}'.")
        return 0
    finally:
        backend.close()


def build_parser() -> argparse.ArgumentParser:
    """Build the argparse CLI parser for stigmergy-mesh."""
    parser = argparse.ArgumentParser(
        prog="stigmergy-mesh",
        description="Inspect, explain, and reset Stigmergy Mesh pheromone trails.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_inspect = sub.add_parser("inspect", help="Inspect live decayed pheromone trails")
    p_inspect.add_argument("--db", required=True, help="SQLite file path or Redis URL")
    p_inspect.add_argument("--namespace", default="default", help="Trail namespace")
    p_inspect.add_argument("--channel", default=None, help="Optional channel filter")
    p_inspect.add_argument("--json", action="store_true", help="Output JSON array")

    p_explain = sub.add_parser("explain", help="Explain DecisionTrace for a route key")
    p_explain.add_argument("route_key", help="Route key to explain")
    p_explain.add_argument("--db", required=True, help="SQLite file path or Redis URL")
    p_explain.add_argument("--namespace", default="default", help="Trail namespace")
    p_explain.add_argument(
        "--channel", default="route_health", help="Channel name (default: route_health)"
    )

    p_reset = sub.add_parser("reset", help="Reset trails back to basal state")
    p_reset.add_argument("--db", required=True, help="SQLite file path or Redis URL")
    p_reset.add_argument("--namespace", default="default", help="Trail namespace")
    p_reset.add_argument("--channel", default=None, help="Optional channel filter")
    p_reset.add_argument("--route-key", default=None, help="Optional route key filter")

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """Entrypoint for the stigmergy-mesh CLI."""
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "inspect":
        return _cmd_inspect(args)
    if args.command == "explain":
        return _cmd_explain(args)
    if args.command == "reset":
        return _cmd_reset(args)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
