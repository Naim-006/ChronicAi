"""
One chat endpoint for everything: the orchestrator decides per message whether to consult clinical
guidelines, the patient's records through MCP, both, or neither. Older endpoints keep working.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.ai.orchestrator import MAX_HISTORY, ChatTurn, OrchestratedAnswer, Orchestrator
from app.config import settings
from app.core.auth import CurrentUser, get_current_user
from app.mcp_client import McpGateway, McpUnauthorized, McpUnavailable
from app.routers.mcp import _http_error
from app.routers.rag import get_retriever
from app.services.gemini_chat import GeminiChatError
from app.services.retriever import GuidelineRetriever

router = APIRouter(prefix="/ai", tags=["AI orchestrator"])


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    history: List[ChatTurn] = Field(default_factory=list, description=f"Earlier turns, oldest first. Only the last {MAX_HISTORY} are used.")


def get_gateway(request: Request) -> Optional[McpGateway]:
    """None when MCP is not set up: patient questions then fail with 503, the others still work."""
    return getattr(request.app.state, "mcp", None)


@router.post("/chat", response_model=OrchestratedAnswer)
async def chat(
    body: ChatRequest,
    user: CurrentUser = Depends(get_current_user),
    retriever: Optional[GuidelineRetriever] = Depends(get_retriever),
    gateway: Optional[McpGateway] = Depends(get_gateway),
) -> OrchestratedAnswer:
    """
    Answers a message with the sources it needs. `workflow` says which were used; `citations` are
    guideline documents and `patient_records` the MCP tools called, kept apart.
    """
    if not settings.GEMINI_API_KEY:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The AI service is not configured.")
    if not body.question.strip():
        raise HTTPException(422, "The question is empty.")
    try:
        return await Orchestrator(retriever, gateway).answer(user, body.question, body.history)
    except (McpUnauthorized, McpUnavailable) as exc:
        raise _http_error(exc) from None
    except GeminiChatError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from None
