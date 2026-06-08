import logging

from fastapi import APIRouter, Depends, HTTPException, status

from tweetmind_backend.core.auth import AuthUser, get_current_user
from tweetmind_backend.core.rate_limit import enforce_rate_limit
from tweetmind_backend.schemas.generation import GenerationRequest, GenerationResponse
from tweetmind_backend.services.generation_service import generation_service
from tweetmind_backend.services.history_service import history_service
from tweetmind_backend.services.key_vault import key_vault_service
from tweetmind_backend.services.usage_tracker import usage_tracker_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/generate")


async def _guard_and_generate(
    mode: str,
    payload: GenerationRequest,
    current_user: AuthUser,
) -> GenerationResponse:
    provider_key = await key_vault_service.get_provider_key(
        user_id=current_user.user_id,
        provider=payload.provider,
    )
    if not provider_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No active {payload.provider} provider key found. Store it in Settings first.",
        )

    usage = await usage_tracker_service.get_today_usage(current_user.user_id)
    if usage.remaining_generation_count <= 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Daily generation limit reached.",
        )

    try:
        response = await generation_service.generate(
            mode=mode,
            request=payload,
            provider_api_key=provider_key,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc) or "Generation failed.",
        ) from exc

    await usage_tracker_service.record_generation(
        user_id=current_user.user_id,
        tokens_in=response.meta.tokens_in,
        tokens_out=response.meta.tokens_out,
    )

    try:
        await history_service.add_generation_entry(
            user_id=current_user.user_id,
            mode=mode,
            request=payload,
            response=response,
        )
    except Exception as exc:
        logger.warning("History database write failed. Generation not persisted.", exc_info=exc)

    return response


@router.post("/tweet", response_model=GenerationResponse, dependencies=[Depends(enforce_rate_limit)])
async def generate_tweet(
    payload: GenerationRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> GenerationResponse:
    return await _guard_and_generate(mode="tweet", payload=payload, current_user=current_user)


@router.post("/reply", response_model=GenerationResponse, dependencies=[Depends(enforce_rate_limit)])
async def generate_reply(
    payload: GenerationRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> GenerationResponse:
    return await _guard_and_generate(mode="reply", payload=payload, current_user=current_user)


@router.post("/quote", response_model=GenerationResponse, dependencies=[Depends(enforce_rate_limit)])
async def generate_quote(
    payload: GenerationRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> GenerationResponse:
    return await _guard_and_generate(mode="quote", payload=payload, current_user=current_user)