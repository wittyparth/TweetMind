from fastapi import APIRouter, Depends

from models.schemas import AuthVerifyResponse, UserContext
from services.auth import get_current_user

router = APIRouter(prefix='/auth', tags=['auth'])


@router.get('/verify', response_model=AuthVerifyResponse)
def verify_jwt(user: UserContext = Depends(get_current_user)) -> AuthVerifyResponse:
    return AuthVerifyResponse(user_id=user.user_id, is_pro=user.is_pro)
