from fastapi import APIRouter, Depends

from tweetmind_backend.core.auth import AuthUser, get_current_user
from tweetmind_backend.core.rate_limit import enforce_rate_limit
from tweetmind_backend.schemas.usage import UsageTodayResponse
from tweetmind_backend.services.usage_tracker import usage_tracker_service

router = APIRouter(prefix="/usage")


@router.get("/today", response_model=UsageTodayResponse, dependencies=[Depends(enforce_rate_limit)])
async def get_usage_today(current_user: AuthUser = Depends(get_current_user)) -> UsageTodayResponse:
    return await usage_tracker_service.get_today_usage(current_user.user_id)