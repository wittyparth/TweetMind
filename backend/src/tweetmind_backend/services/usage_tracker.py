from collections import defaultdict
from datetime import date

from tweetmind_backend.core.config import settings
from tweetmind_backend.infra.redis_client import redis_manager
from tweetmind_backend.schemas.usage import UsageTodayResponse


class UsageTrackerService:
    def __init__(self) -> None:
        self._memory_counts: dict[tuple[str, date], tuple[int, int, int]] = defaultdict(
            lambda: (0, 0, 0)
        )

    def _memory_usage_key(self, user_id: str, usage_date: date) -> tuple[str, date]:
        return (user_id, usage_date)

    async def get_today_usage(self, user_id: str) -> UsageTodayResponse:
        today = date.today()
        generation_count, tokens_in, tokens_out = await self._get_usage_row(user_id=user_id, day=today)
        remaining = max(0, settings.daily_generation_limit - generation_count)
        return UsageTodayResponse(
            date=today,
            generation_count=generation_count,
            remaining_generation_count=remaining,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            limit=settings.daily_generation_limit,
        )

    async def record_generation(self, user_id: str, tokens_in: int, tokens_out: int) -> UsageTodayResponse:
        today = date.today()
        redis = redis_manager.get_client()

        if redis is None:
            key = self._memory_usage_key(user_id, today)
            gen_count, in_tokens, out_tokens = self._memory_counts[key]
            self._memory_counts[key] = (gen_count + 1, in_tokens + tokens_in, out_tokens + tokens_out)
        else:
            redis_key = f"usage:{user_id}:{today.isoformat()}"
            try:
                pipeline = redis.pipeline()
                pipeline.hincrby(redis_key, "generation_count", 1)
                pipeline.hincrby(redis_key, "tokens_in", int(tokens_in))
                pipeline.hincrby(redis_key, "tokens_out", int(tokens_out))
                pipeline.expire(redis_key, 60 * 60 * 24 * 7)
                await pipeline.execute()
            except Exception:
                key = self._memory_usage_key(user_id, today)
                gen_count, in_tokens, out_tokens = self._memory_counts[key]
                self._memory_counts[key] = (gen_count + 1, in_tokens + tokens_in, out_tokens + tokens_out)

        return await self.get_today_usage(user_id)

    async def _get_usage_row(self, user_id: str, day: date) -> tuple[int, int, int]:
        redis = redis_manager.get_client()
        if redis is None:
            return self._memory_counts[self._memory_usage_key(user_id, day)]

        redis_key = f"usage:{user_id}:{day.isoformat()}"
        try:
            raw_data = await redis.hgetall(redis_key)
        except Exception:
            return self._memory_counts[self._memory_usage_key(user_id, day)]

        if not raw_data:
            return (0, 0, 0)

        generation_count = int(raw_data.get("generation_count", 0))
        tokens_in = int(raw_data.get("tokens_in", 0))
        tokens_out = int(raw_data.get("tokens_out", 0))
        return generation_count, tokens_in, tokens_out


usage_tracker_service = UsageTrackerService()