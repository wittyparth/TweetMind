from __future__ import annotations

import json
from datetime import datetime, timezone
from uuid import uuid4

from tweetmind_backend.infra.supabase_store import supabase_store
from tweetmind_backend.schemas.generation import GenerationRequest, GenerationResponse
from tweetmind_backend.schemas.history import HistoryItem, HistoryVariant
from tweetmind_backend.schemas.profile import ProfileAnalyzeRequest, ProfileResponse, VoiceProfile


class HistoryService:
    @staticmethod
    def _ensure_db_enabled() -> None:
        if not supabase_store.enabled:
            raise RuntimeError("History persistence requires Supabase service-role configuration.")

    @staticmethod
    def _parse_datetime(value: str | None) -> datetime:
        if not value:
            return datetime.now(timezone.utc)
        normalized = value.replace("Z", "+00:00")
        try:
            return datetime.fromisoformat(normalized)
        except ValueError:
            return datetime.now(timezone.utc)

    @staticmethod
    def _coerce_json(value: object) -> object:
        if isinstance(value, str):
            try:
                return json.loads(value)
            except Exception:
                return None
        return value

    def _to_history_item(self, row: dict) -> HistoryItem:
        item_type = str(row.get("item_type") or "tweet")
        if item_type not in {"tweet", "reply", "quote", "analysis"}:
            item_type = "tweet"

        variants_raw = self._coerce_json(row.get("variants_json"))
        profile_raw = self._coerce_json(row.get("profile_json"))
        metadata_raw = self._coerce_json(row.get("metadata_json"))

        variants: list[HistoryVariant] = []
        if isinstance(variants_raw, list):
            for entry in variants_raw:
                if not isinstance(entry, dict):
                    continue
                text = str(entry.get("text") or "").strip()
                if not text:
                    continue
                variants.append(
                    HistoryVariant(
                        text=text,
                        angle=str(entry.get("angle") or ""),
                        char_count=max(1, int(entry.get("char_count") or len(text))),
                    )
                )

        profile: VoiceProfile | None = None
        if isinstance(profile_raw, dict):
            try:
                profile = VoiceProfile.model_validate(profile_raw)
            except Exception:
                profile = None

        source_tweet_count = row.get("source_tweet_count")
        source_count: int | None = None
        if source_tweet_count is not None:
            try:
                source_count = max(0, int(source_tweet_count))
            except Exception:
                source_count = None

        return HistoryItem(
            id=str(row.get("id") or uuid4()),
            type=item_type,
            variants=variants,
            original_tweet=str(row.get("original_tweet")) if row.get("original_tweet") is not None else None,
            prompt=str(row.get("prompt")) if row.get("prompt") is not None else None,
            tone=str(row.get("tone")) if row.get("tone") is not None else None,
            profile=profile,
            source_tweet_count=source_count,
            metadata=metadata_raw if isinstance(metadata_raw, dict) else {},
            created_at=self._parse_datetime(row.get("created_at")),
        )

    async def add_generation_entry(
        self,
        *,
        user_id: str,
        mode: str,
        request: GenerationRequest,
        response: GenerationResponse,
    ) -> None:
        self._ensure_db_enabled()
        variants_json = [
            {
                "text": variant.text,
                "angle": variant.angle,
                "char_count": variant.char_count,
            }
            for variant in response.variants
        ]

        payload = {
            "id": str(uuid4()),
            "item_type": mode,
            "variants_json": variants_json,
            "original_tweet": None,
            "prompt": request.custom_prompt or request.raw_input,
            "tone": None,
            "profile_json": None,
            "source_tweet_count": None,
            "metadata_json": {
                "provider": response.meta.provider,
                "model": response.meta.model,
                "tokens_in": response.meta.tokens_in,
                "tokens_out": response.meta.tokens_out,
            },
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        if mode in {"reply", "quote"}:
            payload["original_tweet"] = request.raw_input

        await supabase_store.create_history_entry(user_id=user_id, payload=payload)

    async def add_analysis_entry(
        self,
        *,
        user_id: str,
        request: ProfileAnalyzeRequest,
        response: ProfileResponse,
        provider: str,
        model: str,
    ) -> None:
        self._ensure_db_enabled()
        summary = f"Analyzed voice profile from {response.source_tweet_count} tweets."
        payload = {
            "id": str(uuid4()),
            "item_type": "analysis",
            "variants_json": [
                {
                    "text": summary,
                    "angle": "profile-analysis",
                    "char_count": len(summary),
                }
            ],
            "original_tweet": None,
            "prompt": request.custom_prompt,
            "tone": None,
            "profile_json": response.profile.model_dump(),
            "source_tweet_count": response.source_tweet_count,
            "metadata_json": {
                "provider": provider,
                "model": model,
                "analysis_tweet_count": request.analysis_tweet_count,
            },
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        await supabase_store.create_history_entry(user_id=user_id, payload=payload)

    async def list_entries(self, *, user_id: str, limit: int = 100) -> list[HistoryItem]:
        self._ensure_db_enabled()
        clamped_limit = max(1, min(limit, 200))

        rows = await supabase_store.list_history_entries(user_id=user_id, limit=clamped_limit)
        return [self._to_history_item(row) for row in rows if isinstance(row, dict)]

    async def clear_entries(self, *, user_id: str) -> int:
        self._ensure_db_enabled()
        return await supabase_store.clear_history_entries(user_id=user_id)


history_service = HistoryService()
