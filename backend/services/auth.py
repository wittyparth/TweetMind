from fastapi import Header, HTTPException, Request, status

from models.schemas import UserContext


def get_current_user(
    request: Request,
    authorization: str | None = Header(default=None),
) -> UserContext:
    if not authorization or not authorization.startswith('Bearer '):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='Missing bearer token')

    token = authorization.removeprefix('Bearer ').strip()
    user = request.app.state.supabase.verify_token(token)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='Invalid token')

    return user
