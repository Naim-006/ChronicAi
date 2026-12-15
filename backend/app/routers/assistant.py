"""
The patient's health assistant: Gemini answers, reading the patient's records only through the MCP
server. The MCP session is opened with the signed-in patient's own token before Gemini is asked
anything, so the model cannot choose whose records are read.
"""
from typing import List, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.config import settings
from app.core.auth import CurrentUser, get_current_user
from app.mcp_client import McpGateway, McpUnauthorized, McpUnavailable
from app.routers.mcp import _http_error, get_mcp_gateway
from app.services.gemini_chat import GeminiChatError
from app.services.gemini_tools import ToolAnswer, answer_with_tools

router = APIRouter(prefix="/assistant", tags=["Health assistant"])

MAX_HISTORY = 8


class AssistantMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=4000)


class AssistantRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    history: List[AssistantMessage] = Field(default_factory=list, description="Earlier turns, oldest first. Only the last 8 are used.")


@router.post("/ask", response_model=ToolAnswer)
async def ask(
    body: AssistantRequest,
    user: CurrentUser = Depends(get_current_user),
    gateway: McpGateway = Depends(get_mcp_gateway),
) -> ToolAnswer:
    """
    Answers a question about the signed-in patient's health records. Gemini calls the MCP server's
    read-only tools as it needs them; `tool_calls` lists them, without the data they returned.
    """
    if not settings.GEMINI_API_KEY:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The AI service is not configured.")
    question = body.question.strip()
    if not question:
        raise HTTPException(422, "The question is empty.")
    history = [
        {"role": "model" if message.role == "assistant" else "user", "parts": [{"text": message.content}]}
        for message in body.history[-MAX_HISTORY:]
        if message.content.strip()
    ]
    try:
        # The patient is fixed here, from the verified token, and never from anything Gemini sends.
        async with gateway.session(user.access_token) as mcp:
            return await answer_with_tools(mcp, question, history)
    except (McpUnauthorized, McpUnavailable) as exc:
        raise _http_error(exc) from None
    except GeminiChatError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from None
