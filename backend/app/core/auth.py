import time
from typing import Any, Dict, Optional

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from pydantic import BaseModel, Field

from app.config import settings

security = HTTPBearer(auto_error=True)

ASYMMETRIC_ALGORITHMS = {"ES256": "EC", "RS256": "RSA"}
JWKS_TTL_SECONDS = 600
JWKS_MIN_REFRESH_SECONDS = 30

_jwks: Dict[str, Dict[str, Any]] = {}
_jwks_fetched_at: Optional[float] = None


class CurrentUser(BaseModel):
    id: str
    email: Optional[str] = None
    role: Optional[str] = None
    # Forwarded to Supabase so Row Level Security applies as this user
    access_token: str = Field(default="", repr=False, exclude=True)


def _unauthorized(detail: str = "Invalid or expired token.") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _issuer() -> str:
    return f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1"


async def _get_signing_key(kid: str) -> Optional[Dict[str, Any]]:
    """Returns the project's public key for `kid`, refreshing on expiry or key rotation."""
    global _jwks, _jwks_fetched_at
    age = None if _jwks_fetched_at is None else time.monotonic() - _jwks_fetched_at
    stale = age is None or age > JWKS_TTL_SECONDS
    # An unknown kid may be a rotated key, but must not trigger a fetch per request
    if stale or (kid not in _jwks and age > JWKS_MIN_REFRESH_SECONDS):
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(f"{_issuer()}/.well-known/jwks.json")
                res.raise_for_status()
                _jwks = {k["kid"]: k for k in res.json().get("keys", []) if k.get("kid")}
                _jwks_fetched_at = time.monotonic()
        except (httpx.HTTPError, ValueError):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Could not load token signing keys.",
            )
    return _jwks.get(kid)


async def verify_access_token(token: str) -> CurrentUser:
    """Verifies a Supabase access token. There is no unverified fallback."""
    if not settings.SUPABASE_URL:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is not configured.",
        )

    try:
        header = jwt.get_unverified_header(token)
        algorithm = header.get("alg")

        # The key type is tied to the algorithm, so a public key can never be used as an HMAC secret
        if algorithm == "HS256" and settings.SUPABASE_JWT_SECRET:
            key: Any = settings.SUPABASE_JWT_SECRET
        elif algorithm in ASYMMETRIC_ALGORITHMS and header.get("kid"):
            key = await _get_signing_key(header["kid"])
            if not key or key.get("kty") != ASYMMETRIC_ALGORITHMS[algorithm]:
                raise _unauthorized()
        else:
            raise _unauthorized()

        payload = jwt.decode(
            token,
            key,
            algorithms=[algorithm],
            audience="authenticated",
            issuer=_issuer(),
            options={"require_exp": True, "require_sub": True, "require_aud": True, "require_iss": True},
        )
    except JWTError:
        raise _unauthorized()

    if not payload.get("sub"):
        raise _unauthorized()

    return CurrentUser(
        id=payload["sub"],
        email=payload.get("email"),
        role=payload.get("role", "authenticated"),
        access_token=token,
    )


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> CurrentUser:
    return await verify_access_token(credentials.credentials)


async def require_admin(current_user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    """Allows only emails listed in ADMIN_EMAILS. With none listed, nobody is an admin."""
    admins = {e.strip().lower() for e in settings.ADMIN_EMAILS.split(",") if e.strip()}
    if (current_user.email or "").strip().lower() not in admins:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator access required.")
    return current_user


def user_headers(current_user: CurrentUser) -> Dict[str, str]:
    """Supabase REST headers that act as the signed-in user, so RLS and auth.uid() apply."""
    return {
        "apikey": settings.SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {current_user.access_token}",
        "Content-Type": "application/json",
    }


def service_headers() -> Dict[str, str]:
    """Supabase REST headers that bypass RLS. Only for admin-only operations."""
    if not settings.SUPABASE_SERVICE_ROLE_KEY:
        raise HTTPException(status_code=500, detail="SUPABASE_SERVICE_ROLE_KEY is not configured.")
    return {
        "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
    }
