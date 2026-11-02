"""High-level StigmergyMesh facade, validation decorators, and receipt confirmation API."""

from __future__ import annotations

import asyncio
import dataclasses
import functools
import inspect
import logging
import os
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any, TypeVar

from stigmergy_mesh.antigen import compute_antigen_hash
from stigmergy_mesh.backends.base import StorageBackend
from stigmergy_mesh.backends.redis_lua import RedisBackend
from stigmergy_mesh.backends.sqlite_wal import SQLiteWALBackend
from stigmergy_mesh.context import get_current_origin
from stigmergy_mesh.policies import (
    AdaptiveStrategyPolicy,
    RouteHealthPolicy,
    SecurityAntigenPolicy,
    TrailPolicy,
)
from stigmergy_mesh.receipts import decode_and_verify_receipt, encode_receipt
from stigmergy_mesh.telemetry import emit_decision_telemetry
from stigmergy_mesh.types import (
    AntigenQuarantinedError,
    DecisionReason,
    DecisionTrace,
    SelectionResult,
)

logger = logging.getLogger("stigmergy_mesh")

F = TypeVar("F", bound=Callable[..., Any])

_DEFAULT_ROUTE_POLICY = RouteHealthPolicy()
_DEFAULT_STRATEGY_POLICY = AdaptiveStrategyPolicy()


class StigmergyMesh:
    """Shared inter-session pheromone memory facade for agent swarms."""

    def __init__(
        self,
        backend: StorageBackend | str | Path = ":memory:",
        *,
        namespace: str = "default",
        secret_key: str | bytes | None = None,
        fail_open: bool = True,
    ) -> None:
        if isinstance(backend, (str, Path)):
            b_str = str(backend)
            if b_str.startswith(("redis://", "rediss://")):
                self.backend: StorageBackend = RedisBackend(b_str)
            else:
                self.backend = SQLiteWALBackend(b_str)
        else:
            self.backend = backend

        self.namespace = namespace
        self.fail_open = fail_open
        self.fail_open_count = 0

        if secret_key is None:
            raw_secret = os.environ.get(
                "STIGMERGY_SECRET_KEY", "stigmergy-default-dev-secret"
            )
            self._secret_key = raw_secret.encode("utf-8")
        elif isinstance(secret_key, str):
            self._secret_key = secret_key.encode("utf-8")
        else:
            self._secret_key = secret_key

    def _resolve_origin(self, origin_id: str | None) -> str:
        return origin_id if origin_id is not None else get_current_origin()

    def _make_fail_open_trace(
        self, route_key: str, policy: TrailPolicy
    ) -> DecisionTrace:
        now = time.time()
        return DecisionTrace(
            namespace=self.namespace,
            channel=policy.channel,
            route_key=route_key,
            eval_timestamp=now,
            elapsed_seconds=0.0,
            decayed_attract=policy.initial_attract,
            decayed_alarm=0.0,
            decayed_footprint=0.0,
            active_unique_origins=0,
            hill_quorum_factor=0.0,
            composite_score=policy.initial_attract,
            reason=DecisionReason.FAIL_OPEN_DEFAULT,
        )

    def select(
        self,
        candidates: Sequence[str],
        *,
        policy: TrailPolicy = _DEFAULT_ROUTE_POLICY,
        origin_id: str | None = None,
        deterministic_seed: float | None = None,
    ) -> SelectionResult:
        """Select a candidate route using pheromone scores, claiming a foraging footprint."""
        if not candidates:
            raise ValueError("candidates must be non-empty")
        resolved_origin = self._resolve_origin(origin_id)
        try:
            selected_key, win_trace, all_traces = self.backend.acquire_candidate(
                self.namespace,
                candidates,
                policy,
                resolved_origin,
                deterministic_seed=deterministic_seed,
            )
            emit_decision_telemetry(win_trace, "select")
            token = encode_receipt(
                self._secret_key,
                namespace=self.namespace,
                channel=policy.channel,
                route_key=selected_key,
                origin_id=resolved_origin,
                issued_at=win_trace.eval_timestamp,
            )
            return SelectionResult(
                selected_key=selected_key,
                score=win_trace.composite_score,
                trace=win_trace,
                candidate_traces=all_traces,
                receipt_token=token,
            )
        except Exception as exc:
            if not self.fail_open:
                raise
            self.fail_open_count += 1
            logger.warning(
                "StigmergyMesh fail-open on select (namespace=%s): %s",
                self.namespace,
                exc,
            )
            fallback_key = candidates[0]
            fb_trace = self._make_fail_open_trace(fallback_key, policy)
            token = encode_receipt(
                self._secret_key,
                namespace=self.namespace,
                channel=policy.channel,
                route_key=fallback_key,
                origin_id=resolved_origin,
                issued_at=fb_trace.eval_timestamp,
            )
            return SelectionResult(
                selected_key=fallback_key,
                score=fb_trace.composite_score,
                trace=fb_trace,
                candidate_traces=(fb_trace,),
                receipt_token=token,
            )

    async def aselect(
        self,
        candidates: Sequence[str],
        *,
        policy: TrailPolicy = _DEFAULT_ROUTE_POLICY,
        origin_id: str | None = None,
        deterministic_seed: float | None = None,
    ) -> SelectionResult:
        """Asynchronously select a candidate route via asyncio.to_thread."""
        resolved_origin = self._resolve_origin(origin_id)
        return await asyncio.to_thread(
            self.select,
            candidates,
            policy=policy,
            origin_id=resolved_origin,
            deterministic_seed=deterministic_seed,
        )

    def _pre_trail(
        self, route_key: str, policy: TrailPolicy, origin_id: str
    ) -> DecisionTrace | None:
        try:
            _, trace, _ = self.backend.acquire_candidate(
                self.namespace, [route_key], policy, origin_id
            )
            emit_decision_telemetry(trace, "trail.acquire")
        except Exception as exc:
            if not self.fail_open:
                raise
            self.fail_open_count += 1
            logger.warning("StigmergyMesh fail-open on trail pre-check: %s", exc)
            return None

        if trace.reason == DecisionReason.ANTIGEN_QUARANTINED:
            raise AntigenQuarantinedError(
                f"Route {route_key} is quarantined", trace
            )
        return trace

    def _post_trail_success(
        self,
        route_key: str,
        policy: TrailPolicy,
        origin_id: str,
        result: Any,
        validator: Callable[[Any], float] | None,
    ) -> None:
        score = float(validator(result)) if validator is not None else 1.0
        try:
            trace = self.backend.record_outcome(
                self.namespace,
                route_key,
                policy,
                outcome_score=score,
                origin_id=origin_id,
            )
            if trace is not None:
                emit_decision_telemetry(trace, "trail.outcome")
        except Exception as exc:
            if not self.fail_open:
                raise
            self.fail_open_count += 1
            logger.warning("StigmergyMesh fail-open on trail success record: %s", exc)

    def _post_trail_exception(
        self,
        route_key: str,
        policy: TrailPolicy,
        origin_id: str,
        exc: BaseException,
        record_antigens: bool,
    ) -> None:
        try:
            trace = self.backend.record_outcome(
                self.namespace,
                route_key,
                policy,
                outcome_score=-1.0,
                origin_id=origin_id,
            )
            if trace is not None:
                emit_decision_telemetry(trace, "trail.exception")
            if record_antigens:
                antigen_key, preview = compute_antigen_hash(
                    route_key, type(exc).__name__, str(exc)
                )
                self.backend.record_outcome(
                    self.namespace,
                    antigen_key,
                    SecurityAntigenPolicy(),
                    outcome_score=-1.0,
                    origin_id=origin_id,
                    pattern_preview=preview,
                )
        except Exception as store_exc:
            if not self.fail_open:
                raise
            self.fail_open_count += 1
            logger.warning(
                "StigmergyMesh fail-open on trail exception record: %s", store_exc
            )

    def trail(
        self,
        route_key: str,
        *,
        policy: TrailPolicy = _DEFAULT_ROUTE_POLICY,
        validator: Callable[[Any], float] | None = None,
        record_antigens: bool = True,
    ) -> Callable[[F], F]:
        """Decorator wrapping sync or async functions as environmental validation oracles."""

        def decorator(func: F) -> F:
            if inspect.iscoroutinefunction(func):

                @functools.wraps(func)
                async def async_wrapper(*args: Any, **kwargs: Any) -> Any:
                    origin_id = get_current_origin()
                    await asyncio.to_thread(
                        self._pre_trail, route_key, policy, origin_id
                    )
                    try:
                        result = await func(*args, **kwargs)
                    except BaseException as exc:
                        await asyncio.to_thread(
                            self._post_trail_exception,
                            route_key,
                            policy,
                            origin_id,
                            exc,
                            record_antigens,
                        )
                        raise
                    await asyncio.to_thread(
                        self._post_trail_success,
                        route_key,
                        policy,
                        origin_id,
                        result,
                        validator,
                    )
                    return result

                return async_wrapper  # type: ignore[return-value]

            @functools.wraps(func)
            def sync_wrapper(*args: Any, **kwargs: Any) -> Any:
                origin_id = get_current_origin()
                self._pre_trail(route_key, policy, origin_id)
                try:
                    result = func(*args, **kwargs)
                except BaseException as exc:
                    self._post_trail_exception(
                        route_key, policy, origin_id, exc, record_antigens
                    )
                    raise
                self._post_trail_success(
                    route_key, policy, origin_id, result, validator
                )
                return result

            return sync_wrapper  # type: ignore[return-value]

        return decorator

    def confirm_outcome(
        self,
        receipt_token: str,
        *,
        score: float,
        policy: TrailPolicy = _DEFAULT_STRATEGY_POLICY,
        event_id: str | None = None,
    ) -> DecisionTrace | None:
        """Verify an HMAC TrailReceipt and apply delayed reinforcement or inhibition."""
        receipt = decode_and_verify_receipt(self._secret_key, receipt_token)
        effective_policy = (
            dataclasses.replace(policy, channel=receipt.channel)
            if policy.channel != receipt.channel
            else policy
        )
        try:
            trace = self.backend.record_outcome(
                receipt.namespace,
                receipt.route_key,
                effective_policy,
                outcome_score=score,
                origin_id=receipt.origin_id,
                event_id=event_id,
            )
            if trace is not None:
                emit_decision_telemetry(trace, "confirm_outcome")
            return trace
        except Exception as exc:
            if not self.fail_open:
                raise
            self.fail_open_count += 1
            logger.warning("StigmergyMesh fail-open on confirm_outcome: %s", exc)
            return None

    async def aconfirm_outcome(
        self,
        receipt_token: str,
        *,
        score: float,
        policy: TrailPolicy = _DEFAULT_STRATEGY_POLICY,
        event_id: str | None = None,
    ) -> DecisionTrace | None:
        """Asynchronously verify an HMAC TrailReceipt and apply delayed reinforcement."""
        return await asyncio.to_thread(
            self.confirm_outcome,
            receipt_token,
            score=score,
            policy=policy,
            event_id=event_id,
        )

    def close(self) -> None:
        """Close the underlying storage backend."""
        self.backend.close()
