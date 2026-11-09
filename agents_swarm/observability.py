"""Langfuse Observability Integration for Agents Swarm.

Provides a decoupled, fail-open observability layer for recording agent
reasoning traces, tool executions, and exact LLM token consumption in self-hosted
Langfuse (via docker-compose.langfuse.yml on :3030).
"""

from __future__ import annotations

import contextlib
import hashlib
import logging
import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any

import httpx

from agents_swarm.config import HiveSettings

logger = logging.getLogger("agents_swarm.observability")


def _utc_iso() -> str:
    return datetime.now(UTC).isoformat()


class SwarmObservability:
    """Manages Langfuse telemetry client with non-blocking fail-open semantics."""

    def __init__(self, settings: HiveSettings | None = None) -> None:
        self.settings = settings or HiveSettings()
        self._client: Any = None
        self._enabled = bool(self.settings.langfuse_enabled)
        self._host = (self.settings.langfuse_host or "http://localhost:3030").rstrip("/")
        self._public_url = (
            self.settings.langfuse_public_url.rstrip("/")
            if self.settings.langfuse_public_url
            else self._host
        )
        self._project_id = (
            getattr(self.settings, "langfuse_project_id", "agents-swarm") or "agents-swarm"
        ).strip()
        self._executor: ThreadPoolExecutor | None = None

        if self._enabled:
            self._init_client()

    def _init_client(self) -> None:
        try:
            from langfuse import Langfuse

            self._client = Langfuse(
                public_key=self.settings.langfuse_public_key,
                secret_key=self.settings.langfuse_secret_key,
                host=self._host,
            )
            self._executor = ThreadPoolExecutor(
                max_workers=2, thread_name_prefix="langfuse-ingest"
            )
            logger.info(
                "Langfuse observability initialized at %s (public_url=%s, project=%s)",
                self._host,
                self._public_url,
                self._project_id,
            )
        except Exception as exc:
            logger.warning(
                "Failed to initialize Langfuse client; failing open to no-op mode: %s",
                exc,
            )
            self._client = None
            self._enabled = False

    @property
    def is_enabled(self) -> bool:
        return self._enabled and self._client is not None

    def _is_mock_client(self) -> bool:
        return type(self._client).__module__.startswith("unittest.mock")

    def _enqueue_ingestion_events(self, events: list[dict[str, Any]]) -> None:
        """Fire-and-forget batch ingestion to /api/public/ingestion (Langfuse v2/v3 compatible)."""
        if not self.is_enabled or not events or self._is_mock_client():
            return
        if self._executor is None:
            return
        pub_key = self.settings.langfuse_public_key
        sec_key = self.settings.langfuse_secret_key
        if not pub_key or not sec_key:
            return

        url = f"{self._host}/api/public/ingestion"

        def _send() -> None:
            try:
                with httpx.Client(timeout=2.5) as client:
                    client.post(
                        url,
                        auth=(pub_key, sec_key),
                        json={"batch": events},
                    )
            except Exception as exc:
                logger.debug("Langfuse background ingestion skipped: %s", exc)

        try:
            self._executor.submit(_send)
        except Exception:
            pass

    def generate_trace_id(self, seed: str | None = None) -> str:
        """Generate a valid W3C 32-character hex trace ID."""
        if seed:
            try:
                from langfuse import Langfuse

                if hasattr(Langfuse, "create_trace_id"):
                    return str(Langfuse.create_trace_id(seed=seed))
            except Exception:
                pass
            return hashlib.md5(seed.encode("utf-8")).hexdigest()
        return uuid.uuid4().hex

    def build_trace_url(self, trace_id: str | None) -> str | None:
        """Return the browser URL to view the trace in Langfuse UI."""
        if not trace_id:
            return None
        return f"{self._public_url}/project/{self._project_id}/traces/{trace_id}"

    def get_langchain_callback(
        self,
        tags: list[str] | None = None,
    ) -> Any | None:
        """Return a LangchainCallbackHandler if Langfuse is enabled, else None."""
        if not self.is_enabled:
            return None
        try:
            from langfuse.langchain import CallbackHandler

            handler = CallbackHandler(
                public_key=self.settings.langfuse_public_key,
                secret_key=self.settings.langfuse_secret_key,
                host=self._host,
                tags=tags,
            )
            return handler
        except Exception as exc:
            logger.debug("Failed to instantiate Langfuse CallbackHandler: %s", exc)
            return None

    @contextlib.contextmanager
    def start_turn_trace(
        self,
        trace_id: str,
        name: str = "scout_turn",
        scout_id: str = "",
        garden_id: str = "",
        mission_id: str = "",
        turn_index: int = 1,
        input_data: Any = None,
        metadata: dict[str, Any] | None = None,
        tags: list[str] | None = None,
    ) -> Generator[Any, None, None]:
        """Wrap a turn execution in a root observation/trace."""
        if not self.is_enabled:
            yield None
            return

        meta = {
            "scout_id": scout_id,
            "garden_id": garden_id,
            "mission_id": mission_id,
            "turn_index": turn_index,
            **(metadata or {}),
        }
        now_iso = _utc_iso()
        self._enqueue_ingestion_events(
            [
                {
                    "id": str(uuid.uuid4()),
                    "timestamp": now_iso,
                    "type": "trace-create",
                    "body": {
                        "id": trace_id,
                        "timestamp": now_iso,
                        "name": name,
                        "userId": scout_id or "scout",
                        "sessionId": mission_id or garden_id or "default",
                        "public": True,
                        "input": input_data,
                        "metadata": meta,
                        "tags": tags or ["agents-swarm", garden_id or "sandbox"],
                    },
                }
            ]
        )

        trace_ctx = None
        try:
            from langfuse.types import TraceContext

            trace_ctx = TraceContext(trace_id=trace_id)
        except Exception:
            pass

        try:
            kwargs: dict[str, Any] = {
                "name": name,
                "as_type": "span",
                "input": input_data,
                "metadata": meta,
            }
            if trace_ctx is not None:
                kwargs["trace_context"] = trace_ctx

            span_cm = self._client.start_as_current_observation(**kwargs)
            span = span_cm.__enter__()
            try:
                yield span
            finally:
                span_cm.__exit__(None, None, None)
        except Exception as exc:
            logger.debug("Langfuse turn trace observation error: %s", exc)
            yield None

    def record_generation(
        self,
        name: str,
        model: str,
        input_messages: Any,
        output_text: str,
        usage_details: dict[str, int] | None = None,
        metadata: dict[str, Any] | None = None,
        trace_id: str | None = None,
    ) -> None:
        """Record an LLM chat completion generation with usage details."""
        if not self.is_enabled:
            return

        now_iso = _utc_iso()
        effective_tid = trace_id or self.generate_trace_id()
        usage_payload = None
        if usage_details:
            usage_payload = {
                "input": int(usage_details.get("input", 0)),
                "output": int(usage_details.get("output", 0)),
                "total": int(usage_details.get("total", 0)),
                "unit": "TOKENS",
            }
        self._enqueue_ingestion_events(
            [
                {
                    "id": str(uuid.uuid4()),
                    "timestamp": now_iso,
                    "type": "trace-create",
                    "body": {
                        "id": effective_tid,
                        "timestamp": now_iso,
                        "name": name,
                        "userId": str((metadata or {}).get("scout_id") or "scout"),
                        "sessionId": str(
                            (metadata or {}).get("garden_target_id")
                            or (metadata or {}).get("mission_id")
                            or "sandbox"
                        ),
                        "public": True,
                        "input": input_messages,
                        "output": output_text,
                        "metadata": metadata or {},
                        "tags": ["agents-swarm", name],
                    },
                },
                {
                    "id": str(uuid.uuid4()),
                    "timestamp": now_iso,
                    "type": "generation-create",
                    "body": {
                        "id": str(uuid.uuid4()),
                        "traceId": effective_tid,
                        "name": name,
                        "startTime": now_iso,
                        "endTime": now_iso,
                        "model": model,
                        "input": input_messages,
                        "output": output_text,
                        "usage": usage_payload,
                        "metadata": metadata or {},
                    },
                },
            ]
        )

        try:
            kwargs: dict[str, Any] = {
                "name": name,
                "as_type": "generation",
                "model": model,
                "input": input_messages,
                "output": output_text,
                "metadata": metadata or {},
            }
            if usage_details:
                kwargs["usage_details"] = usage_details

            if trace_id:
                try:
                    from langfuse.types import TraceContext

                    kwargs["trace_context"] = TraceContext(trace_id=trace_id)
                except Exception:
                    pass

            with self._client.start_as_current_observation(**kwargs):
                pass
        except Exception as exc:
            logger.debug("Failed to record Langfuse generation: %s", exc)

    def record_tool_span(
        self,
        name: str,
        input_data: Any,
        output_data: Any,
        metadata: dict[str, Any] | None = None,
        trace_id: str | None = None,
    ) -> None:
        """Record a tool invocation span."""
        if not self.is_enabled:
            return

        now_iso = _utc_iso()
        if trace_id:
            self._enqueue_ingestion_events(
                [
                    {
                        "id": str(uuid.uuid4()),
                        "timestamp": now_iso,
                        "type": "span-create",
                        "body": {
                            "id": str(uuid.uuid4()),
                            "traceId": trace_id,
                            "name": name,
                            "startTime": now_iso,
                            "endTime": now_iso,
                            "input": input_data,
                            "output": output_data,
                            "metadata": metadata or {},
                        },
                    }
                ]
            )

        try:
            kwargs: dict[str, Any] = {
                "name": name,
                "as_type": "tool",
                "input": input_data,
                "output": output_data,
                "metadata": metadata or {},
            }
            if trace_id:
                try:
                    from langfuse.types import TraceContext

                    kwargs["trace_context"] = TraceContext(trace_id=trace_id)
                except Exception:
                    pass

            with self._client.start_as_current_observation(**kwargs):
                pass
        except Exception as exc:
            logger.debug("Failed to record Langfuse tool span: %s", exc)

    def flush(self) -> None:
        """Flush any pending observability events asynchronously."""
        if not self.is_enabled:
            return
        try:
            if hasattr(self._client, "flush"):
                self._client.flush()
        except Exception as exc:
            logger.debug("Langfuse flush error: %s", exc)

    def shutdown(self) -> None:
        """Shutdown the Langfuse client and background processors."""
        if not self.is_enabled:
            return
        try:
            if self._executor is not None:
                self._executor.shutdown(wait=False)
            if hasattr(self._client, "shutdown"):
                self._client.shutdown()
            elif hasattr(self._client, "flush"):
                self._client.flush()
        except Exception as exc:
            logger.debug("Langfuse shutdown error: %s", exc)


_global_observability: SwarmObservability | None = None


def get_observability(settings: HiveSettings | None = None) -> SwarmObservability:
    """Return the global SwarmObservability singleton."""
    global _global_observability
    if _global_observability is None or settings is not None:
        _global_observability = SwarmObservability(settings=settings)
    return _global_observability
