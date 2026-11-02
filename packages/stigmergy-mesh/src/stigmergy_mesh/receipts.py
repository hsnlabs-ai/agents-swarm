"""Stateless HMAC-SHA256 TrailReceipt encoding and verification."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time

from stigmergy_mesh.types import TrailReceipt


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    padding = "=" * ((4 - (len(text) % 4)) % 4)
    return base64.urlsafe_b64decode((text + padding).encode("ascii"))


def encode_receipt(
    secret_key: bytes,
    *,
    namespace: str,
    channel: str,
    route_key: str,
    origin_id: str,
    issued_at: float,
    schema_version: int = 1,
) -> str:
    """Encode and HMAC-sign a stateless TrailReceipt token."""
    payload = {
        "v": schema_version,
        "ns": namespace,
        "ch": channel,
        "k": route_key,
        "o": origin_id,
        "t": round(float(issued_at), 3),
    }
    payload_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode(
        "utf-8"
    )
    payload_b64 = _b64url_encode(payload_bytes)
    sig_bytes = hmac.new(
        secret_key, payload_b64.encode("ascii"), hashlib.sha256
    ).digest()
    sig_b64 = _b64url_encode(sig_bytes)
    return f"{payload_b64}.{sig_b64}"


def decode_and_verify_receipt(
    secret_key: bytes,
    token: str,
    *,
    max_age_seconds: float = 86400.0,
    now: float | None = None,
) -> TrailReceipt:
    """Verify HMAC signature, schema version, and expiration of a TrailReceipt token."""
    if not token or "." not in token:
        raise ValueError("Invalid receipt token format")
    parts = token.split(".")
    if len(parts) != 2:
        raise ValueError("Invalid receipt token structure")

    payload_b64, sig_b64 = parts
    expected_sig = _b64url_encode(
        hmac.new(secret_key, payload_b64.encode("ascii"), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(expected_sig, sig_b64):
        raise ValueError("Receipt HMAC signature verification failed")

    try:
        raw_json = _b64url_decode(payload_b64).decode("utf-8")
        data = json.loads(raw_json)
    except Exception as exc:
        raise ValueError("Malformed receipt payload") from exc

    if not isinstance(data, dict) or data.get("v") != 1:
        raise ValueError(f"Unsupported receipt schema version: {data.get('v')!r}")

    issued_at = float(data["t"])
    curr_now = time.time() if now is None else now
    if curr_now - issued_at > max_age_seconds:
        raise ValueError("Receipt token has expired")

    return TrailReceipt(
        namespace=str(data["ns"]),
        channel=str(data["ch"]),
        route_key=str(data["k"]),
        origin_id=str(data["o"]),
        issued_at=issued_at,
        schema_version=int(data["v"]),
        token=token,
    )
