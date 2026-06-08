import asyncio
import json
import time
from typing import Any

import httpx
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError, PyJWTError
from jwt.algorithms import get_default_algorithms
from pydantic import BaseModel, Field

from tweetmind_backend.core.config import settings

security = HTTPBearer(auto_error=False)
_jwks_lock = asyncio.Lock()
_jwks_cache: dict[str, Any] | None = None
_jwks_cache_expires_at: float = 0.0
_ALLOWED_JWT_ALGORITHMS = {"RS256", "ES256"}


class AuthUser(BaseModel):
    user_id: str
    email: str | None = None
    role: str | None = None
    claims: dict[str, Any] = Field(default_factory=dict)


async def _fetch_jwks() -> dict[str, Any]:
    jwks_url = settings.resolved_supabase_jwks_url
    if not jwks_url:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase configuration is missing.",
        )

    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(jwks_url)
        response.raise_for_status()
        payload = response.json()

    keys = payload.get("keys")
    if not isinstance(keys, list):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase JWKS payload is invalid.",
        )
    return payload


async def _get_jwks() -> dict[str, Any]:
    global _jwks_cache
    global _jwks_cache_expires_at

    now = time.monotonic()
    if _jwks_cache is not None and now < _jwks_cache_expires_at:
        return _jwks_cache

    async with _jwks_lock:
        now = time.monotonic()
        if _jwks_cache is not None and now < _jwks_cache_expires_at:
            return _jwks_cache

        _jwks_cache = await _fetch_jwks()
        _jwks_cache_expires_at = now + float(settings.jwks_cache_ttl_seconds)
        return _jwks_cache


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
) -> AuthUser:
    if settings.dev_auth_bypass:
        return AuthUser(
            user_id="00000000-0000-0000-0000-000000000001",
            email="dev@tweetmind.local",
            role="developer",
            claims={"sub": "00000000-0000-0000-0000-000000000001", "role": "developer"},
        )

    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer token.",
        )

    token = credentials.credentials
    try:
        unverified_header = jwt.get_unverified_header(token)
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid auth token header.",
        ) from exc

    kid = unverified_header.get("kid")
    if not kid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Auth token missing key id.",
        )

    token_algorithm = str(unverified_header.get("alg") or "").upper()
    if token_algorithm not in _ALLOWED_JWT_ALGORITHMS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unsupported auth token algorithm.",
        )

    jwks = await _get_jwks()
    key_data = next((key for key in jwks["keys"] if key.get("kid") == kid), None)
    if key_data is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No signing key found for token.",
        )

    try:
        algorithm_impl = get_default_algorithms().get(token_algorithm)
        if algorithm_impl is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unsupported auth token algorithm.",
            )

        public_key = algorithm_impl.from_jwk(json.dumps(key_data))
        payload = jwt.decode(
            token,
            public_key,
            algorithms=[token_algorithm],
            audience=settings.supabase_jwt_audience,
            issuer=settings.resolved_supabase_issuer,
            options={"verify_aud": bool(settings.supabase_jwt_audience)},
        )
    except (PyJWTError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token verification failed.",
        ) from exc

    user_id = payload.get("sub")
    if not isinstance(user_id, str) or not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token payload missing subject.",
        )

    return AuthUser(
        user_id=user_id,
        email=payload.get("email"),
        role=payload.get("role"),
        claims=payload,
    )