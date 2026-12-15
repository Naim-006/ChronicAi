"""
The signed-in patient's MCP tools, through the API. Every call goes through the MCP server with the
patient's own token, so the server decides whose records are read; these routes never name a patient.
"""
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.core.auth import CurrentUser, get_current_user
from app.mcp_client import McpGateway, McpUnauthorized, McpUnavailable
from app.schemas.mcp import McpToolResult, McpToolSpec

router = APIRouter(prefix="/mcp", tags=["MCP"])


class ToolCallRequest(BaseModel):
    arguments: Dict[str, Any] = Field(default_factory=dict)


def get_mcp_gateway(request: Request) -> McpGateway:
    gateway = getattr(request.app.state, "mcp", None)
    if gateway is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The health records service is not configured.")
    return gateway


def _http_error(exc: Exception) -> HTTPException:
    if isinstance(exc, McpUnauthorized):
        return HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc), headers={"WWW-Authenticate": "Bearer"})
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc), headers={"Retry-After": "30"})


@router.get("/tools", response_model=List[McpToolSpec])
async def list_tools(
    user: CurrentUser = Depends(get_current_user), gateway: McpGateway = Depends(get_mcp_gateway)
) -> List[McpToolSpec]:
    """The tools the MCP server offers, as it describes them."""
    try:
        async with gateway.session(user.access_token) as mcp:
            return await mcp.list_tools()
    except (McpUnauthorized, McpUnavailable) as exc:
        raise _http_error(exc) from None


@router.post("/tools/{name}", response_model=McpToolResult)
async def call_tool(
    name: str,
    body: ToolCallRequest,
    user: CurrentUser = Depends(get_current_user),
    gateway: McpGateway = Depends(get_mcp_gateway),
) -> McpToolResult:
    """Runs one read-only tool for the signed-in patient. A tool failure is a result with `ok` false."""
    try:
        async with gateway.session(user.access_token) as mcp:
            return await mcp.call_tool(name, body.arguments)
    except (McpUnauthorized, McpUnavailable) as exc:
        raise _http_error(exc) from None
