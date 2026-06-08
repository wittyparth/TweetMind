from uuid import uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from core.config import settings
from models.schemas import GenerateRequest, GenerateResponse, KeyMode, UserContext
from services.auth import get_current_user
from services.llm_router import generate_variants

router = APIRouter(prefix='/ai', tags=['ai'])


@router.post('/generate', response_model=GenerateResponse)
def generate(
    payload: GenerateRequest,
    request: Request,
    user: UserContext = Depends(get_current_user),
    x_idempotency_key: str | None = Header(default=None),
) -> GenerateResponse:
    if not x_idempotency_key:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Missing X-Idempotency-Key header')

    cached = request.app.state.supabase.get_cached_generation(user.user_id, x_idempotency_key)
    if cached:
        return cached

    remaining: int | None = None
    if not user.is_pro:
        usage = request.app.state.supabase.get_daily_usage(user.user_id)
        if usage >= settings.free_daily_limit:
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail='Daily limit reached')
        usage = request.app.state.supabase.increment_daily_usage(user.user_id)
        remaining = max(settings.free_daily_limit - usage, 0)

    provider = payload.provider or 'managed'
    model = payload.model or 'managed-default'
    if payload.key_mode == KeyMode.MANAGED:
        provider = 'managed'
        model = 'managed-default'

    response = GenerateResponse(
        request_id=str(uuid4()),
        mode=payload.mode,
        variants=generate_variants(payload),
        remaining=remaining,
        key_mode=payload.key_mode,
        provider=provider,
        model=model,
    )

    request.app.state.supabase.cache_generation(user.user_id, x_idempotency_key, response)
    return response
