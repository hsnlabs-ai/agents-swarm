"""In-process tactical reflex event bus (<10ms latency) complementing SQLite WAL stigmergy."""

import asyncio
import contextlib
import time
from collections.abc import Callable, Coroutine
from datetime import UTC, datetime
from typing import Any

ReflexSubscriber = Callable[[dict[str, Any]], Coroutine[Any, Any, None]]


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


class SwarmReflexBus:
    """Zero-broker asyncio tactical reflex bus for sub-10ms hazard and saturation signals."""

    HAZARD_TOPICS = frozenset(
        {
            "GUARDRAIL_HAZARD_DETECTED",
            "ROUTE_SATURATED",
            "SCOUT_HEAT_HIGH",
            "TARGET_THROTTLE_SIGNAL",
        }
    )
    TASK_TOPICS = frozenset(
        {
            "TASK_DELEGATED",
            "TASK_CLAIMED",
            "TASK_COMPLETED",
        }
    )
    SUPPORTED_TOPICS = HAZARD_TOPICS | TASK_TOPICS

    def __init__(self, max_history: int = 200) -> None:
        self._callbacks: list[ReflexSubscriber] = []
        self._queues: list[tuple[asyncio.Queue[dict[str, Any]], bool]] = []
        self._max_history = max_history
        self.recent_events: list[dict[str, Any]] = []

    def subscribe(self, callback: ReflexSubscriber) -> None:
        """Register an async callback subscriber."""
        if callback not in self._callbacks:
            self._callbacks.append(callback)

    def unsubscribe(self, callback: ReflexSubscriber) -> None:
        """Remove an async callback subscriber."""
        if callback in self._callbacks:
            self._callbacks.remove(callback)

    def create_queue(
        self, maxsize: int = 128, include_task_events: bool = False
    ) -> asyncio.Queue[dict[str, Any]]:
        """Create and register an asyncio.Queue for pull-based tactical consumption."""
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=maxsize)
        self._queues.append((q, include_task_events))
        return q

    async def publish(
        self, event_type: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Broadcast a tactical reflex event to all active queues and callbacks in <10ms."""
        t0 = time.perf_counter()
        event: dict[str, Any] = {
            "type": event_type,
            "timestamp": _utc_now_iso(),
            "monotonic_ns": time.perf_counter_ns(),
            "payload": payload,
        }
        self.recent_events.append(event)
        if len(self.recent_events) > self._max_history:
            self.recent_events = self.recent_events[-self._max_history :]

        is_task_topic = event_type in self.TASK_TOPICS
        for q, include_tasks in list(self._queues):
            if is_task_topic and not include_tasks:
                continue
            if q.full():
                with contextlib.suppress(asyncio.QueueEmpty):
                    q.get_nowait()
            with contextlib.suppress(asyncio.QueueFull):
                q.put_nowait(event)

        for cb in list(self._callbacks):
            with contextlib.suppress(RuntimeError, OSError, ValueError):
                await cb(event)

        event["dispatch_latency_ms"] = round((time.perf_counter() - t0) * 1000.0, 4)
        return event
