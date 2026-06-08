from fastapi import APIRouter, Depends, HTTPException, Query, status

from tweetmind_backend.core.auth import AuthUser, get_current_user
from tweetmind_backend.core.rate_limit import enforce_rate_limit
from tweetmind_backend.schemas.history import HistoryClearResponse, HistoryListResponse
from tweetmind_backend.services.history_service import history_service

router = APIRouter(prefix="/history")


@router.get("", response_model=HistoryListResponse, dependencies=[Depends(enforce_rate_limit)])
async def list_history(
    limit: int = Query(default=100, ge=1, le=200),
    current_user: AuthUser = Depends(get_current_user),
) -> HistoryListResponse:
    try:
        items = await history_service.list_entries(user_id=current_user.user_id, limit=limit)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="History database is unavailable.",
        ) from exc
    return HistoryListResponse(items=items)


@router.delete("", response_model=HistoryClearResponse, dependencies=[Depends(enforce_rate_limit)])
async def clear_history(current_user: AuthUser = Depends(get_current_user)) -> HistoryClearResponse:
    try:
        deleted_count = await history_service.clear_entries(user_id=current_user.user_id)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="History database is unavailable.",
        ) from exc
    return HistoryClearResponse(cleared=True, deleted_count=deleted_count)
