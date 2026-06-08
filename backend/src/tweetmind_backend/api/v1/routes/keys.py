from fastapi import APIRouter, Depends

from tweetmind_backend.core.auth import AuthUser, get_current_user
from tweetmind_backend.core.rate_limit import enforce_rate_limit
from tweetmind_backend.schemas.keys import (
    KeyDeleteResponse,
    KeyListResponse,
    KeyStoreRequest,
    KeyStoreResponse,
    ProviderName,
)
from tweetmind_backend.services.key_vault import key_vault_service

router = APIRouter(prefix="/keys")


@router.post("", response_model=KeyStoreResponse, dependencies=[Depends(enforce_rate_limit)])
async def store_provider_key(
    payload: KeyStoreRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> KeyStoreResponse:
    meta = await key_vault_service.upsert_key(
        user_id=current_user.user_id,
        provider=payload.provider,
        api_key=payload.api_key,
    )
    return KeyStoreResponse(
        provider=meta.provider,
        key_last4=meta.key_last4,
        is_active=meta.is_active,
        message="Provider key stored securely.",
    )


@router.get("", response_model=KeyListResponse, dependencies=[Depends(enforce_rate_limit)])
async def list_provider_keys(
    current_user: AuthUser = Depends(get_current_user),
) -> KeyListResponse:
    keys = await key_vault_service.list_keys(current_user.user_id)
    return KeyListResponse(keys=keys)


@router.delete("/{provider}", response_model=KeyDeleteResponse, dependencies=[Depends(enforce_rate_limit)])
async def delete_provider_key(
    provider: ProviderName,
    current_user: AuthUser = Depends(get_current_user),
) -> KeyDeleteResponse:
    deleted = await key_vault_service.delete_key(user_id=current_user.user_id, provider=provider)
    return KeyDeleteResponse(
        provider=provider,
        deleted=deleted,
        message="Provider key deleted." if deleted else "No provider key found.",
    )