"""Who is calling an MCP tool, and what happens around every call."""
import logging
import time
from contextlib import asynccontextmanager
from typing import AsyncIterator, Optional

import httpx
from fastapi import HTTPException
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken, TokenVerifier
from mcp.server.mcpserver.exceptions import ToolError
from starlette.responses import JSONResponse

from app.config import settings
from app.core.auth import CurrentUser, verify_access_token
from app.services.health_data import HealthDataError, is_user_id, record_access, supabase_client

logger = logging.getLogger(__name__)


class SignInUnavailable(Exception):
    """The token could not be checked, which is not the same as a bad token."""


class SignInUnavailableResponse:
    """
    Answers 503 when sign-in cannot be checked. Without it the request ends in a 500 with a
    traceback, and nothing tells the client that trying again later can work.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        started = False

        async def tracking_send(message):
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, receive, tracking_send)
        except SignInUnavailable:
            if started or scope["type"] != "http":
                raise
            await JSONResponse(
                {"error": "temporarily_unavailable", "error_description": "Sign-in could not be checked. Try again."},
                status_code=503,
                headers={"Retry-After": "30"},
            )(scope, receive, send)


class SupabaseTokenVerifier(TokenVerifier):
    """
    Accepts a Supabase access token only if it is genuine and its session is still open.

    The signature alone would keep a token working for up to an hour after the patient signed
    out, changed their password, or was deleted or banned. Supabase knows, so it is asked each time.
    """

    async def verify_token(self, token: str) -> Optional[AccessToken]:
        try:
            user = await verify_access_token(token)
        except HTTPException as exc:
            if exc.status_code == 401:
                return None
            raise SignInUnavailable() from None
        if not is_user_id(user.id) or not await _session_is_open(token, user.id):
            return None
        return AccessToken(token=token, client_id="supabase", scopes=[], subject=user.id)


async def _session_is_open(token: str, user_id: str) -> bool:
    headers = {"apikey": settings.SUPABASE_ANON_KEY, "Authorization": f"Bearer {token}"}
    try:
        async with supabase_client() as client:
            response = await client.get(f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user", headers=headers)
        if response.status_code in (401, 403, 404):
            return False
        if response.is_success:
            return response.json().get("id") == user_id
    except (httpx.HTTPError, ValueError) as exc:
        logger.error("Could not confirm a session with Supabase: %s", type(exc).__name__)
    else:
        logger.error("Could not confirm a session with Supabase: status %d", response.status_code)
    raise SignInUnavailable()


@asynccontextmanager
async def patient_access(tool: str, resource_type: str) -> AsyncIterator[CurrentUser]:
    """
    The signed-in patient, for the body of a tool. Their identity comes only from the verified
    token of this request, never from an argument. Logs the call without health data or ids.
    """
    token = get_access_token()
    if token is None or not token.subject:
        raise ToolError("Please sign in to continue.")
    user = CurrentUser(id=token.subject, access_token=token.token)

    started = time.perf_counter()
    try:
        yield user
    except HealthDataError as exc:
        raise ToolError(f"{exc} This does not mean that there is no data.") from exc
    except Exception as exc:
        # Such as a row in an unexpected format. The details can contain health data.
        logger.error("%s failed: %s", tool, type(exc).__name__)
        raise ToolError("The health records could not be read. This does not mean that there is no data.") from None
    await record_access(user, resource_type, tool)
    logger.info("%s succeeded in %.2f s", tool, time.perf_counter() - started)
