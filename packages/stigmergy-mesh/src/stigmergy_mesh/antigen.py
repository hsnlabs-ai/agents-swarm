"""Deterministic structural antigen canonicalization and hashing."""

from __future__ import annotations

import hashlib
import re

ANTIGEN_SCHEMA_VERSION = "antigen_v1"

_UUID_RE = re.compile(
    r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"
)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PATH_OR_URL_RE = re.compile(
    r"(?:https?://[^\s'\"<>]+|(?:/[A-Za-z0-9._-]+)*\b/[A-Za-z0-9._-]*\d[A-Za-z0-9._/-]*)"
)
_QUOTED_STR_RE = re.compile(r"""(?:"[^"]*"|'[^']*')""")
_NUM_HEX_RE = re.compile(r"\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?|[0-9a-fA-F]{16,})\b")
_WHITESPACE_RE = re.compile(r"\s+")


def canonicalize_text_structure(raw: str) -> str:
    """Strip PII, literals, UUIDs, emails, paths with digits, and numbers from error text."""
    text = _UUID_RE.sub("<UUID>", raw)
    text = _EMAIL_RE.sub("<EMAIL>", text)
    text = _PATH_OR_URL_RE.sub("<PATH>", text)
    text = _QUOTED_STR_RE.sub("<STR>", text)
    text = _NUM_HEX_RE.sub("<NUM>", text)
    text = _WHITESPACE_RE.sub(" ", text).strip()
    return text[:256]


def compute_antigen_hash(
    tool_name: str,
    error_type: str,
    raw_message: str,
    status_code: int | None = None,
) -> tuple[str, str]:
    """Compute a versioned structural antigen hash and redacted pattern preview."""
    canonical_msg = canonicalize_text_structure(raw_message)
    code_val = status_code if status_code is not None else 0
    signature = (
        f"{ANTIGEN_SCHEMA_VERSION}|{tool_name}|{error_type}|{code_val}|{canonical_msg}"
    )
    digest = hashlib.sha256(signature.encode("utf-8")).hexdigest()
    antigen_key = f"{ANTIGEN_SCHEMA_VERSION}:{digest[:24]}"
    return antigen_key, canonical_msg


class AntigenCanonicalizer:
    """Stateless helper for canonicalizing and hashing runtime exceptions."""

    @staticmethod
    def canonicalize(raw: str) -> str:
        """Canonicalize a raw error or security violation message."""
        return canonicalize_text_structure(raw)

    @staticmethod
    def hash_exception(
        tool_name: str,
        exc: BaseException,
        status_code: int | None = None,
    ) -> tuple[str, str]:
        """Compute structural `(antigen_key, canonical_preview)` for an exception."""
        return compute_antigen_hash(
            tool_name=tool_name,
            error_type=type(exc).__name__,
            raw_message=str(exc),
            status_code=status_code,
        )
