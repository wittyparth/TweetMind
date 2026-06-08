from fastapi import APIRouter, Depends, HTTPException, status

from tweetmind_backend.core.auth import get_current_user, AuthUser
from tweetmind_backend.infra.supabase_store import supabase_store
from tweetmind_backend.schemas.persona import PersonaCreate, PersonaOut, PersonaUpdate

router = APIRouter(prefix="/personas")


@router.post("", response_model=PersonaOut, status_code=status.HTTP_201_CREATED)
async def create_persona(
    body: PersonaCreate,
    current_user: AuthUser = Depends(get_current_user),
) -> dict:
    if not supabase_store.enabled:
        raise HTTPException(status_code=503, detail="Supabase store not enabled")

    # Serialize the strong typed profile to a raw dict for JSONB storage
    profile_json = body.profile.model_dump(mode="json")
    
    return await supabase_store.create_persona(
        user_id=current_user.user_id,
        name=body.name,
        description=body.description,
        avatar_emoji=body.avatar_emoji,
        source_type=body.source_type,
        profile_json=profile_json,
        tags=body.tags,
        is_default=body.is_default,
    )


@router.get("", response_model=list[PersonaOut])
async def list_personas(
    current_user: AuthUser = Depends(get_current_user),
) -> list[dict]:
    if not supabase_store.enabled:
        raise HTTPException(status_code=503, detail="Supabase store not enabled")
    return await supabase_store.list_personas(user_id=current_user.user_id)


@router.get("/{persona_id}", response_model=PersonaOut)
async def get_persona(
    persona_id: str,
    current_user: AuthUser = Depends(get_current_user),
) -> dict:
    if not supabase_store.enabled:
        raise HTTPException(status_code=503, detail="Supabase store not enabled")

    row = await supabase_store.get_persona(user_id=current_user.user_id, persona_id=persona_id)
    if not row:
        raise HTTPException(status_code=404, detail="Persona not found")
    return row


@router.patch("/{persona_id}", response_model=PersonaOut)
async def update_persona(
    persona_id: str,
    body: PersonaUpdate,
    current_user: AuthUser = Depends(get_current_user),
) -> dict:
    if not supabase_store.enabled:
        raise HTTPException(status_code=503, detail="Supabase store not enabled")

    # Only include fields that were explicitly set
    updates = {}
    if body.name is not None:
        updates["name"] = body.name
    if body.description is not None:
        updates["description"] = body.description
    if body.avatar_emoji is not None:
        updates["avatar_emoji"] = body.avatar_emoji
    if body.source_type is not None:
        updates["source_type"] = body.source_type
    if body.tags is not None:
        updates["tags"] = body.tags
    if body.is_default is not None:
        updates["is_default"] = body.is_default
    if body.profile is not None:
        updates["profile_json"] = body.profile.model_dump(mode="json")

    if not updates:
        # Nothing to update, return current
        return await get_persona(persona_id=persona_id, current_user=current_user)

    row = await supabase_store.update_persona(
        user_id=current_user.user_id,
        persona_id=persona_id,
        updates=updates,
    )
    if not row:
        raise HTTPException(status_code=404, detail="Persona not found or update failed")
    return row


@router.delete("/{persona_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_persona(
    persona_id: str,
    current_user: AuthUser = Depends(get_current_user),
) -> None:
    if not supabase_store.enabled:
        raise HTTPException(status_code=503, detail="Supabase store not enabled")

    ok = await supabase_store.delete_persona(user_id=current_user.user_id, persona_id=persona_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Persona not found")
