import time
from collections import defaultdict

from fastapi import Depends, HTTPException, Request, status

from tweetmind_backend.core.auth import AuthUser, get_current_user
from tweetmind_backend.core.config import settings
from tweetmind_backend.infra.redis_client import redis_manager

_memory_counters: dict[str, tuple[int, float]] = defaultdict(lambda: (0, 0.0))


def _increment_memory_counter(key: str, ttl_seconds: int) -> int:
    now = time.monotonic()
    count, expires_at = _memory_counters.get(key, (0, 0.0))

    if now >= expires_at:
        count = 0
        expires_at = now + ttl_seconds

    count += 1
    _memory_counters[key] = (count, expires_at)
    return count


async def _increment_counter(key: str, ttl_seconds: int) -> int:
    redis = redis_manager.get_client()
    if redis is None:
        return _increment_memory_counter(key, ttl_seconds)

    try:
        pipeline = redis.pipeline()
        pipeline.incr(key)
        pipeline.expire(key, ttl_seconds)
        count, _ = await pipeline.execute()
        return int(count)
    except Exception:
        return _increment_memory_counter(key, ttl_seconds)


async def enforce_rate_limit(
    request: Request,
    current_user: AuthUser = Depends(get_current_user),
) -> None:
    slot = int(time.time() // 60)
    ip = request.client.host if request.client else "unknown"

    user_count = await _increment_counter(
        f"rl:user:{current_user.user_id}:{slot}",
        ttl_seconds=70,
    )
    if user_count > settings.rate_limit_per_minute_user:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="User rate limit exceeded.",
        )

    ip_count = await _increment_counter(
        f"rl:ip:{ip}:{slot}",
        ttl_seconds=70,
    )
    if ip_count > settings.rate_limit_per_minute_ip:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="IP rate limit exceeded.",
        )