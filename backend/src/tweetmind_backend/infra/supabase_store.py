from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import httpx

from tweetmind_backend.core.config import settings


class SupabaseStore:
    def __init__(self) -> None:
        self._rest_url = settings.resolved_supabase_rest_url
        self._service_key = settings.supabase_service_role_key
        self._timeout = settings.supabase_request_timeout_seconds

    @property
    def enabled(self) -> bool:
        return bool(self._rest_url and self._service_key)

    def _headers(self, *, include_json: bool = False, prefer: str | None = None) -> dict[str, str]:
        if not self._service_key:
            return {}
        headers = {
            "apikey": self._service_key,
            "Authorization": f"Bearer {self._service_key}",
        }
        if include_json:
            headers["Content-Type"] = "application/json"
        if prefer:
            headers["Prefer"] = prefer
        return headers

    async def _request(
        self,
        *,
        method: str,
        table: str,
        params: dict[str, str] | None = None,
        payload: list[dict[str, Any]] | dict[str, Any] | None = None,
        prefer: str | None = None,
    ) -> Any:
        if not self.enabled or not self._rest_url:
            raise RuntimeError("Supabase store is not configured.")

        url = f"{self._rest_url}/{table}"
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.request(
                method=method,
                url=url,
                params=params,
                json=payload,
                headers=self._headers(include_json=payload is not None, prefer=prefer),
            )

        if response.status_code >= 400:
            try:
                detail = response.json()
            except Exception:
                detail = response.text
            raise RuntimeError(f"Supabase {table} request failed ({response.status_code}): {detail}")

        if not response.text:
            return None

        try:
            return response.json()
        except Exception:
            return None

    async def upsert_provider_key(
        self,
        *,
        user_id: str,
        provider: str,
        encrypted_api_key: str,
        key_last4: str,
    ) -> dict[str, Any]:
        now_iso = datetime.now(timezone.utc).isoformat()
        payload = {
            "user_id": user_id,
            "provider": provider,
            "encrypted_api_key": encrypted_api_key,
            "key_last4": key_last4,
            "is_active": True,
            "updated_at": now_iso,
            "revoked_at": None,
        }
        rows = await self._request(
            method="POST",
            table="user_provider_keys",
            params={"on_conflict": "user_id,provider", "select": "provider,key_last4,is_active,updated_at"},
            payload=[payload],
            prefer="resolution=merge-duplicates,return=representation",
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return {
            "provider": provider,
            "key_last4": key_last4,
            "is_active": True,
            "updated_at": now_iso,
        }

    async def list_provider_keys(self, *, user_id: str) -> list[dict[str, Any]]:
        rows = await self._request(
            method="GET",
            table="user_provider_keys",
            params={
                "select": "provider,key_last4,is_active,updated_at",
                "user_id": f"eq.{user_id}",
                "order": "provider.asc",
            },
        )
        return rows if isinstance(rows, list) else []

    async def get_provider_key(self, *, user_id: str, provider: str) -> dict[str, Any] | None:
        rows = await self._request(
            method="GET",
            table="user_provider_keys",
            params={
                "select": "encrypted_api_key,key_last4,is_active,updated_at",
                "user_id": f"eq.{user_id}",
                "provider": f"eq.{provider}",
                "is_active": "eq.true",
                "limit": "1",
            },
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def revoke_provider_key(self, *, user_id: str, provider: str) -> bool:
        now_iso = datetime.now(timezone.utc).isoformat()
        rows = await self._request(
            method="PATCH",
            table="user_provider_keys",
            params={
                "user_id": f"eq.{user_id}",
                "provider": f"eq.{provider}",
                "is_active": "eq.true",
                "select": "provider",
            },
            payload={"is_active": False, "revoked_at": now_iso, "updated_at": now_iso},
            prefer="return=representation",
        )
        return bool(isinstance(rows, list) and rows)

    async def get_voice_profile(self, *, user_id: str) -> dict[str, Any] | None:
        rows = await self._request(
            method="GET",
            table="voice_profiles",
            params={
                "select": "profile_json,source_tweet_count,updated_at",
                "user_id": f"eq.{user_id}",
                "limit": "1",
            },
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def upsert_voice_profile(
        self,
        *,
        user_id: str,
        profile_json: dict[str, Any],
        source_tweet_count: int,
    ) -> dict[str, Any]:
        now_iso = datetime.now(timezone.utc).isoformat()
        payload = {
            "user_id": user_id,
            "profile_json": profile_json,
            "source_tweet_count": source_tweet_count,
            "version": 1,
            "updated_at": now_iso,
        }
        rows = await self._request(
            method="POST",
            table="voice_profiles",
            params={"on_conflict": "user_id", "select": "profile_json,source_tweet_count,updated_at"},
            payload=[payload],
            prefer="resolution=merge-duplicates,return=representation",
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return {
            "profile_json": profile_json,
            "source_tweet_count": source_tweet_count,
            "updated_at": now_iso,
        }

    async def create_history_entry(self, *, user_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        row = {"user_id": user_id, **payload}
        rows = await self._request(
            method="POST",
            table="generation_history",
            params={
                "select": (
                    "id,item_type,variants_json,original_tweet,prompt,tone,profile_json,"
                    "source_tweet_count,metadata_json,created_at"
                )
            },
            payload=[row],
            prefer="return=representation",
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return row

    async def list_history_entries(self, *, user_id: str, limit: int = 100) -> list[dict[str, Any]]:
        clamped_limit = max(1, min(limit, 200))
        rows = await self._request(
            method="GET",
            table="generation_history",
            params={
                "select": (
                    "id,item_type,variants_json,original_tweet,prompt,tone,profile_json,"
                    "source_tweet_count,metadata_json,created_at"
                ),
                "user_id": f"eq.{user_id}",
                "order": "created_at.desc",
                "limit": str(clamped_limit),
            },
        )
        return rows if isinstance(rows, list) else []

    async def clear_history_entries(self, *, user_id: str) -> int:
        rows = await self._request(
            method="DELETE",
            table="generation_history",
            params={"user_id": f"eq.{user_id}", "select": "id"},
            prefer="return=representation",
        )
        return len(rows) if isinstance(rows, list) else 0

    # ── Personas ──────────────────────────────────────────────────────────────

    async def create_persona(
        self,
        *,
        user_id: str,
        name: str,
        description: str,
        avatar_emoji: str,
        source_type: str,
        profile_json: dict[str, Any],
        tags: list[str],
        is_default: bool = False,
    ) -> dict[str, Any]:
        import uuid as _uuid
        now_iso = datetime.now(timezone.utc).isoformat()
        persona_id = str(_uuid.uuid4())
        payload = {
            "id": persona_id,
            "user_id": user_id,
            "name": name,
            "description": description,
            "avatar_emoji": avatar_emoji,
            "source_type": source_type,
            "profile_json": profile_json,
            "tags": tags,
            "is_default": is_default,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        rows = await self._request(
            method="POST",
            table="user_personas",
            params={"select": "id,name,description,avatar_emoji,source_type,profile_json,tags,is_default,created_at"},
            payload=[payload],
            prefer="return=representation",
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return payload

    async def list_personas(self, *, user_id: str) -> list[dict[str, Any]]:
        rows = await self._request(
            method="GET",
            table="user_personas",
            params={
                "select": "id,name,description,avatar_emoji,source_type,profile_json,tags,is_default,created_at",
                "user_id": f"eq.{user_id}",
                "order": "created_at.desc",
            },
        )
        return rows if isinstance(rows, list) else []

    async def get_persona(self, *, user_id: str, persona_id: str) -> dict[str, Any] | None:
        rows = await self._request(
            method="GET",
            table="user_personas",
            params={
                "select": "id,name,description,avatar_emoji,source_type,profile_json,tags,is_default,created_at",
                "user_id": f"eq.{user_id}",
                "id": f"eq.{persona_id}",
                "limit": "1",
            },
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def update_persona(
        self,
        *,
        user_id: str,
        persona_id: str,
        updates: dict[str, Any],
    ) -> dict[str, Any] | None:
        now_iso = datetime.now(timezone.utc).isoformat()
        rows = await self._request(
            method="PATCH",
            table="user_personas",
            params={
                "user_id": f"eq.{user_id}",
                "id": f"eq.{persona_id}",
                "select": "id,name,description,avatar_emoji,source_type,profile_json,tags,is_default,created_at",
            },
            payload={**updates, "updated_at": now_iso},
            prefer="return=representation",
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def delete_persona(self, *, user_id: str, persona_id: str) -> bool:
        rows = await self._request(
            method="DELETE",
            table="user_personas",
            params={
                "user_id": f"eq.{user_id}",
                "id": f"eq.{persona_id}",
                "select": "id",
            },
            prefer="return=representation",
        )
        return bool(isinstance(rows, list) and rows)


supabase_store = SupabaseStore()

