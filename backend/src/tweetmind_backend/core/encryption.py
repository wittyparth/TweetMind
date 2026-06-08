import base64
import hashlib

from cryptography.fernet import Fernet

from tweetmind_backend.core.config import settings


class KeyEncryptor:
    def __init__(self) -> None:
        self._fernet = Fernet(self._resolve_fernet_key())

    def _resolve_fernet_key(self) -> bytes:
        if not settings.encryption_key:
            return Fernet.generate_key()

        raw_value = settings.encryption_key.strip().encode("utf-8")
        try:
            decoded = base64.urlsafe_b64decode(raw_value)
            if len(decoded) == 32:
                return raw_value
        except Exception:
            pass

        digest = hashlib.sha256(raw_value).digest()
        return base64.urlsafe_b64encode(digest)

    def encrypt(self, raw_text: str) -> str:
        return self._fernet.encrypt(raw_text.encode("utf-8")).decode("utf-8")

    def decrypt(self, encrypted_text: str) -> str:
        return self._fernet.decrypt(encrypted_text.encode("utf-8")).decode("utf-8")

    @staticmethod
    def mask_key(raw_text: str) -> str:
        if len(raw_text) <= 4:
            return "****"
        return f"{'*' * max(0, len(raw_text) - 4)}{raw_text[-4:]}"


key_encryptor = KeyEncryptor()