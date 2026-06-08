from collections import defaultdict
from datetime import UTC, datetime

from models.schemas import GenerateResponse, UserContext


class InMemorySupabaseService:
    def __init__(self) -> None:
        self._token_map: dict[str, UserContext] = {
            'free-user-token': UserContext(user_id='user_free', is_pro=False),
            'pro-user-token': UserContext(user_id='user_pro', is_pro=True),
        }
        self._usage: dict[tuple[str, str], int] = defaultdict(int)
        self._idempotency_cache: dict[tuple[str, str], GenerateResponse] = {}

    def verify_token(self, token: str) -> UserContext | None:
        return self._token_map.get(token)

    def set_user_plan(self, user_id: str, is_pro: bool) -> None:
        for token, context in self._token_map.items():
            if context.user_id == user_id:
                self._token_map[token] = UserContext(user_id=user_id, is_pro=is_pro)
                return

        generated_token = f'user-token-{user_id}'
        self._token_map[generated_token] = UserContext(user_id=user_id, is_pro=is_pro)

    def get_daily_usage(self, user_id: str) -> int:
        return self._usage[(user_id, self._day_key())]

    def increment_daily_usage(self, user_id: str) -> int:
        key = (user_id, self._day_key())
        self._usage[key] += 1
        return self._usage[key]

    def get_cached_generation(self, user_id: str, idempotency_key: str) -> GenerateResponse | None:
        return self._idempotency_cache.get((user_id, idempotency_key))

    def cache_generation(self, user_id: str, idempotency_key: str, response: GenerateResponse) -> None:
        self._idempotency_cache[(user_id, idempotency_key)] = response

    @staticmethod
    def _day_key() -> str:
        return datetime.now(tz=UTC).strftime('%Y-%m-%d')
