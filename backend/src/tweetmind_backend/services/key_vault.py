import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone

from tweetmind_backend.core.encryption import key_encryptor
from tweetmind_backend.infra.supabase_store import supabase_store
from tweetmind_backend.schemas.keys import KeyMeta, ProviderName


@dataclass
class StoredProviderKey:
    encrypted_api_key: str
    key_last4: str
    is_active: bool
    updated_at: datetime


class KeyVaultService:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._store: dict[str, dict[ProviderName, StoredProviderKey]] = {}

    @staticmethod
    def _parse_datetime(value: str | None) -> datetime:
        if not value:
            return datetime.now(timezone.utc)
        normalized = value.replace("Z", "+00:00")
        try:
            return datetime.fromisoformat(normalized)
        except ValueError:
            return datetime.now(timezone.utc)

    async def upsert_key(self, user_id: str, provider: ProviderName, api_key: str) -> KeyMeta:
        now = datetime.now(timezone.utc)
        encrypted = key_encryptor.encrypt(api_key)

        if supabase_store.enabled:
            try:
                row = await supabase_store.upsert_provider_key(
                    user_id=user_id,
                    provider=provider,
                    encrypted_api_key=encrypted,
                    key_last4=api_key[-4:],
                )
                return KeyMeta(
                    provider=provider,
                    key_last4=str(row.get("key_last4", api_key[-4:])),
                    is_active=bool(row.get("is_active", True)),
                    updated_at=self._parse_datetime(row.get("updated_at")),
                )
            except Exception:
                # Fall back to memory when Supabase persistence is unavailable.
                pass

        entry = StoredProviderKey(
            encrypted_api_key=encrypted,
            key_last4=api_key[-4:],
            is_active=True,
            updated_at=now,
        )

        async with self._lock:
            user_keys = self._store.setdefault(user_id, {})
            user_keys[provider] = entry

        return KeyMeta(
            provider=provider,
            key_last4=entry.key_last4,
            is_active=True,
            updated_at=now,
        )

    async def list_keys(self, user_id: str) -> list[KeyMeta]:
        if supabase_store.enabled:
            try:
                rows = await supabase_store.list_provider_keys(user_id=user_id)
                return [
                    KeyMeta(
                        provider=row["provider"],
                        key_last4=str(row.get("key_last4", "")),
                        is_active=bool(row.get("is_active", False)),
                        updated_at=self._parse_datetime(row.get("updated_at")),
                    )
                    for row in rows
                    if isinstance(row, dict) and row.get("provider")
                ]
            except Exception:
                pass

        async with self._lock:
            user_keys = self._store.get(user_id, {})
            result = [
                KeyMeta(
                    provider=provider,
                    key_last4=item.key_last4,
                    is_active=item.is_active,
                    updated_at=item.updated_at,
                )
                for provider, item in user_keys.items()
            ]

        return sorted(result, key=lambda item: item.provider)

    async def delete_key(self, user_id: str, provider: ProviderName) -> bool:
        if supabase_store.enabled:
            try:
                deleted = await supabase_store.revoke_provider_key(user_id=user_id, provider=provider)
                if deleted:
                    return True
            except Exception:
                pass

        async with self._lock:
            user_keys = self._store.get(user_id, {})
            removed = user_keys.pop(provider, None)
            if not user_keys and user_id in self._store:
                self._store.pop(user_id, None)
            return removed is not None

    async def get_provider_key(self, user_id: str, provider: ProviderName) -> str | None:
        if supabase_store.enabled:
            try:
                row = await supabase_store.get_provider_key(user_id=user_id, provider=provider)
                if row and isinstance(row, dict):
                    encrypted_text = row.get("encrypted_api_key")
                    if isinstance(encrypted_text, str) and encrypted_text:
                        return key_encryptor.decrypt(encrypted_text)
            except Exception:
                pass

        async with self._lock:
            user_keys = self._store.get(user_id, {})
            item = user_keys.get(provider)

        if item is None or not item.is_active:
            return None
        return key_encryptor.decrypt(item.encrypted_api_key)


key_vault_service = KeyVaultService()
