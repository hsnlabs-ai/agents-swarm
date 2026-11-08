"""Langfuse Observability Integration for Agents Swarm.

Provides a decoupled, fail-open observability layer for recording agent
reasoning traces, tool executions, and exact LLM token consumption in self-hosted
Langfuse (via docker-compose.langfuse.yml on :3000).
"""

from __future__ import annotations

import contextlib
import logging
import uuid
from typing import Any, Generator

from agents_swarm.config import HiveSettings

logger = logging.getLogger("agents_swarm.observability")


class SwarmObservability:
    """Manages Langfuse telemetry client with fail-open semantics."""

    def __init__(self, settings: HiveSettings | None = None) -> None:
        self.settings = settings or HiveSettings()
        self._client: Any = None
        self._enabled = bool(self.settings.langfuse_enabled)
        self._public_url = (
            self.settings.langfuse_public_url.rstrip("/")
            if self.settings.langfuse_public_url
            else self.settings.langfuse_host.rstrip("/")
        )

        if self._enabled:
            self._init_client()

    def _init_client(self) -> None:
        try:
            from langfuse import Langfuse

            self._client = Langfuse(
                public_key=self.settings.langfuse_public_key,
                secret_key=self.settings.langfuse_secret_key,
                host=self.settings.langfuse_host,
            )
            logger.info(
                "Langfuse observability initialized at %s (public_url=%s)",
                self.settings.langfuse_host,
                self._public_url,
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

    def generate_trace_id(self, seed: str | None = None) -> str:
        """Generate a valid W3C 32-character hex trace ID."""
        if seed:
            try:
                from langfuse import Langfuse

                if hasattr(Langfuse, "create_trace_id"):
                    return str(Langfuse.create_trace_id(seed=seed))
            except Exception:
                pass
            import hashlib

            return hashlib.md5(seed.encode("utf-8")).hexdigest()
        return uuid.uuid4().hex

    def build_trace_url(self, trace_id: str | None) -> str | None:
        """Return the browser URL to view the trace in Langfuse UI."""
        if not trace_id:
            return None
        return f"{self._public_url}/trace/{trace_id}"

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
                host=self.settings.langfuse_host,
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
