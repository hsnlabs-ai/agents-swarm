"""Encryption utility for protecting IdentityTriad secrets at rest in Honeycomb."""

import base64
import binascii
import contextlib
import hashlib

from cryptography.fernet import Fernet


class IdentityVault:
    """Encrypts and decrypts Signal auth blobs and sticky proxy credentials using Fernet."""

    def __init__(self, raw_key: str) -> None:
        if not raw_key or not raw_key.strip():
            raise ValueError("HIVE_MASTER_KEY must not be empty.")
        self._fernet = Fernet(self._derive_fernet_key(raw_key.strip()))

    @staticmethod
    def _derive_fernet_key(raw_key: str) -> bytes:
        with contextlib.suppress(binascii.Error, ValueError):
            decoded = base64.urlsafe_b64decode(raw_key.encode("utf-8"))
            if len(decoded) == 32:
                return base64.urlsafe_b64encode(decoded)
        digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
        return base64.urlsafe_b64encode(digest)

    def encrypt_str(self, plaintext: str) -> str:
        """Encrypt plaintext string into a URL-safe base64 Fernet token."""
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt_str(self, token: str) -> str:
        """Decrypt a URL-safe base64 Fernet token back into plaintext string."""
        return self._fernet.decrypt(token.encode("utf-8")).decode("utf-8")
