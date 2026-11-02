"""Session origin identity propagation via contextvars."""

from __future__ import annotations

from contextvars import ContextVar, Token
from types import TracebackType

_ORIGIN_VAR: ContextVar[str] = ContextVar(
    "stigmergy_origin_id", default="anonymous_origin"
)


def get_current_origin() -> str:
    """Return the active caller origin_id bound to the current execution context."""
    return _ORIGIN_VAR.get()


def set_current_origin(origin_id: str) -> Token[str]:
    """Bind origin_id to the current execution context and return the reset token."""
    if not origin_id or not origin_id.strip():
        raise ValueError("origin_id must be a non-empty string")
    return _ORIGIN_VAR.set(origin_id.strip())


class origin_context:
    """Dual synchronous and asynchronous context manager for binding caller origin_id."""

    def __init__(self, origin_id: str) -> None:
        if not origin_id or not origin_id.strip():
            raise ValueError("origin_id must be a non-empty string")
        self._origin_id = origin_id.strip()
        self._token: Token[str] | None = None

    def __enter__(self) -> str:
        self._token = _ORIGIN_VAR.set(self._origin_id)
        return self._origin_id

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: TracebackType | None,
    ) -> None:
        if self._token is not None:
            _ORIGIN_VAR.reset(self._token)
            self._token = None

    async def __aenter__(self) -> str:
        return self.__enter__()

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: TracebackType | None,
    ) -> None:
        self.__exit__(exc_type, exc_val, exc_tb)
