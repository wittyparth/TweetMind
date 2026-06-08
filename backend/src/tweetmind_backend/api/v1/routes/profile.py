import logging

from fastapi import APIRouter, Depends, HTTPException, status

from tweetmind_backend.core.auth import AuthUser, get_current_user
from tweetmind_backend.core.rate_limit import enforce_rate_limit
from tweetmind_backend.schemas.keys import ProviderName
from tweetmind_backend.schemas.profile import (
    ManualProfileUpdateRequest,
    ProfileAnalyzeRequest,
    ProfileResponse,
)
from tweetmind_backend.services.history_service import history_service
from tweetmind_backend.services.key_vault import key_vault_service
from tweetmind_backend.services.profile_service import profile_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/profile")

DEFAULT_PROFILE_MODEL_BY_PROVIDER: dict[ProviderName, str] = {
    "anthropic": "claude-sonnet-4-5",
    "openai": "gpt-4o-mini",
    "gemini": "gemini-2.0-flash",
    "groq": "llama-3.3-70b-versatile",
    "openrouter": "openai/gpt-4o-mini",
}


def _resolve_provider(provider_value: str) -> ProviderName:
    normalized = provider_value.strip().lower()
    allowed: set[ProviderName] = {"anthropic", "openai", "gemini", "groq", "openrouter"}
    if normalized not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid provider. Use one of: anthropic, openai, gemini, groq, openrouter.",
        )
    return normalized


@router.get("", response_model=ProfileResponse, dependencies=[Depends(enforce_rate_limit)])
async def get_profile(current_user: AuthUser = Depends(get_current_user)) -> ProfileResponse:
    return await profile_service.get_profile(current_user.user_id)


@router.put("/manual", response_model=ProfileResponse, dependencies=[Depends(enforce_rate_limit)])
async def update_manual_profile(
    payload: ManualProfileUpdateRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> ProfileResponse:
    return await profile_service.update_manual_profile(current_user.user_id, payload)


@router.post("/analyze", response_model=ProfileResponse, dependencies=[Depends(enforce_rate_limit)])
async def analyze_profile(
    payload: ProfileAnalyzeRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> ProfileResponse:
    if payload.provider:
        provider = _resolve_provider(payload.provider)
    else:
        available_keys = await key_vault_service.list_keys(current_user.user_id)
        active_provider = next((item.provider for item in available_keys if item.is_active), None)
        if active_provider is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No active provider key found. Store a key in Settings first.",
            )
        provider = active_provider

    model = payload.model or DEFAULT_PROFILE_MODEL_BY_PROVIDER[provider]

    provider_key = await key_vault_service.get_provider_key(
        user_id=current_user.user_id,
        provider=provider,
    )
    if not provider_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No active {provider} provider key found. Store it in Settings first.",
        )

    analysis_response = await profile_service.analyze_profile(
        user_id=current_user.user_id,
        request=payload,
        provider=provider,
        model=model,
        provider_api_key=provider_key,
    )

    try:
        await history_service.add_analysis_entry(
            user_id=current_user.user_id,
            request=payload,
            response=analysis_response,
            provider=provider,
            model=model,
        )
    except Exception as exc:
        logger.warning("History database write failed. Analysis was not persisted.", exc_info=exc)

    try:
        from tweetmind_backend.infra.supabase_store import supabase_store
        name = analysis_response.profile.name or payload.name or "Unknown Creator"
        tags = []
        if getattr(analysis_response.profile, "topics", None):
            tags = analysis_response.profile.topics[:3]
        
        await supabase_store.create_persona(
            user_id=current_user.user_id,
            name=f"{name}",
            description=f"Auto-extracted profile for {name}",
            avatar_emoji="🤖",
            source_type="extracted",
            profile_json=analysis_response.profile.model_dump(mode="json"),
            tags=tags,
            is_default=False,
        )
    except Exception as exc:
        logger.warning("Failed to auto-create persona from analysis.", exc_info=exc)

    return analysis_response