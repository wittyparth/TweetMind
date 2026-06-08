from fastapi import APIRouter, Depends

from tweetmind_backend.core.auth import AuthUser, get_current_user
from tweetmind_backend.core.config import settings
from tweetmind_backend.core.rate_limit import enforce_rate_limit
from tweetmind_backend.schemas.auth import MeResponse

router = APIRouter()


@router.get("/me", response_model=MeResponse, dependencies=[Depends(enforce_rate_limit)])
async def get_me(current_user: AuthUser = Depends(get_current_user)) -> MeResponse:
    return MeResponse(
        user_id=current_user.user_id,
        email=current_user.email,
        role=current_user.role,
        environment=settings.environment,
    )