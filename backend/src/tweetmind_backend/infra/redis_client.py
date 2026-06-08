from redis.asyncio import Redis
from redis.asyncio import from_url

from tweetmind_backend.core.config import settings


class RedisManager:
    def __init__(self) -> None:
        self._client: Redis | None = None

    async def connect(self) -> None:
        try:
            self._client = from_url(settings.redis_url, decode_responses=True)
            await self._client.ping()
        except Exception:
            self._client = None

    async def disconnect(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def get_client(self) -> Redis | None:
        return self._client


redis_manager = RedisManager()