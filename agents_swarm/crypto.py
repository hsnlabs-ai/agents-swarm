"""Encryption utility for protecting IdentityTriad secrets at rest in Honeycomb."""

import base64
import binascii
import contextlib
import functools
import hashlib
import os

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

_AES_GCM_PREFIX = "aes256gcm1."
_PBKDF2_ITERATIONS = 100_000
_SALT_BYTES = 16
_NONCE_BYTES = 12


@functools.lru_cache(maxsize=256)
def _derive_aes256_key(raw_key: str, salt: bytes) -> bytes:
    """Derive a 256-bit AES key using PBKDF2-HMAC-SHA256 with 100,000 iterations."""
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=_PBKDF2_ITERATIONS,
    )
    return kdf.derive(raw_key.encode("utf-8"))


class IdentityVault:
    """Encrypts and decrypts Signal auth blobs and sticky proxy credentials using AES-256-GCM (with legacy Fernet fallback)."""

    def __init__(self, raw_key: str) -> None:
        if not raw_key or not raw_key.strip():
            raise ValueError("HIVE_MASTER_KEY must not be empty.")
        self._raw_key = raw_key.strip()
        self._fernet = Fernet(self._derive_fernet_key(self._raw_key))

    @staticmethod
    def _derive_fernet_key(raw_key: str) -> bytes:
        with contextlib.suppress(binascii.Error, ValueError):
            decoded = base64.urlsafe_b64decode(raw_key.encode("utf-8"))
            if len(decoded) == 32:
                return base64.urlsafe_b64encode(decoded)
        digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
        return base64.urlsafe_b64encode(digest)

    def encrypt_str(self, plaintext: str) -> str:
        """Encrypt plaintext string into an authenticated AES-256-GCM URL-safe token."""
        salt = os.urandom(_SALT_BYTES)
        nonce = os.urandom(_NONCE_BYTES)
        key = _derive_aes256_key(self._raw_key, salt)
        ciphertext = AESGCM(key).encrypt(nonce, plaintext.encode("utf-8"), None)
        payload = salt + nonce + ciphertext
        encoded = base64.urlsafe_b64encode(payload).decode("ascii")
        return f"{_AES_GCM_PREFIX}{encoded}"

    def decrypt_str(self, token: str) -> str:
        """Decrypt an AES-256-GCM token or legacy Fernet token back into plaintext string."""
        if token.startswith(_AES_GCM_PREFIX):
            b64_part = token[len(_AES_GCM_PREFIX) :]
            raw = base64.urlsafe_b64decode(b64_part.encode("ascii"))
            if len(raw) < _SALT_BYTES + _NONCE_BYTES + 16:
                raise ValueError("Invalid AES-256-GCM token payload length.")
            salt = raw[:_SALT_BYTES]
            nonce = raw[_SALT_BYTES : _SALT_BYTES + _NONCE_BYTES]
            ciphertext = raw[_SALT_BYTES + _NONCE_BYTES :]
            key = _derive_aes256_key(self._raw_key, salt)
            plaintext = AESGCM(key).decrypt(nonce, ciphertext, None)
            return plaintext.decode("utf-8")
        return self._fernet.decrypt(token.encode("utf-8")).decode("utf-8")
