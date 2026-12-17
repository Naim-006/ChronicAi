import logging
import uuid
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.ai.orchestrator import ChatTurn, ConsultFields, Orchestrator
from app.config import settings
from app.core.auth import CurrentUser, get_current_user, require_admin, service_headers
from app.mcp_client import McpUnauthorized, McpUnavailable
from app.routers.mcp import _http_error
from app.routers.rag import generate_gemini_embedding, get_retriever
from app.services.gemini_chat import GeminiChatError, llm_configured
from app.services.gemini_tools import ToolCallTrace
from app.services.retriever import GuidelineRetriever

logger = logging.getLogger(__name__)
router = APIRouter()

# Longest earlier message passed on; the orchestrator refuses longer ones.
MAX_TURN_LENGTH = 4000


class ChatMessage(BaseModel):
    role: str  # "user" or "assistant"
    content: str


class CopilotConsultRequest(BaseModel):
    query: str
    conversation_id: Optional[str] = None
    recent_history: Optional[List[ChatMessage]] = Field(default_factory=list)


class CopilotSource(BaseModel):
    source_type: str  # "patient_record" or "clinical_guideline"
    title: str
    content_snippet: str
    similarity: float


class CopilotConsultResponse(BaseModel):
    answer: str
    clinical_risk_tier: str  # "low", "moderate", "high", "critical"
    actionable_recommendations: List[str]
    questions_for_doctor: List[str]
    grounded_sources: List[CopilotSource]


class IngestGuidelineRequest(BaseModel):
    source_title: str
    topic: str
    chunk_content: str
    source_url: Optional[str] = None
    chunk_index: Optional[int] = 0
    token_count: Optional[int] = None
    metadata: Optional[Dict[str, Any]] = None


@router.post("/copilot/consult", response_model=CopilotConsultResponse, tags=["Clinical Copilot"])
async def consult_copilot(
    req: CopilotConsultRequest,
    request: Request,
    current_user: CurrentUser = Depends(get_current_user),
    retriever: Optional[GuidelineRetriever] = Depends(get_retriever),
):
    """
    Clinical AI copilot, answered by the AI orchestrator (app/ai/orchestrator.py), which consults
    only the sources a message needs:
    - general conversation: Gemini only;
    - medical knowledge: approved guideline passages (RAG), cited;
    - the patient's own records and uploaded documents: read through the MCP server with the
      patient's own token, by Gemini function calling;
    - both, for questions that compare the patient's data with guidelines.
    `grounded_sources` lists patient records first, then the guideline passages the answer cites.
    """
    if not llm_configured():
        raise HTTPException(status_code=500, detail="No AI model is configured: set GEMINI_API_KEY, or LLM_PROVIDER for Ollama.")
    if not req.query.strip():
        raise HTTPException(status_code=422, detail="The query is empty.")

    history = [
        ChatTurn(role="assistant" if message.role == "assistant" else "user", content=message.content[:MAX_TURN_LENGTH])
        for message in (req.recent_history or [])[-8:]
    ]
    orchestrator = Orchestrator(retriever, getattr(request.app.state, "mcp", None))
    try:
        result = await orchestrator.answer(current_user, req.query, history, output="consult")
    except (McpUnauthorized, McpUnavailable) as exc:
        logger.warning("Consult failed: %s", type(exc).__name__)
        raise _http_error(exc) from None
    except GeminiChatError as exc:
        logger.warning("Consult failed: the AI service gave no usable answer")
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    logger.info(
        "Consult answered: workflow %s, %d record tool calls, %d guideline citations, guidelines %s",
        result.workflow, len(result.patient_records.tool_calls), len(result.citations), result.guideline_status,
    )
    consult = result.consult or ConsultFields()
    return CopilotConsultResponse(
        answer=result.answer,
        clinical_risk_tier=consult.clinical_risk_tier,
        actionable_recommendations=consult.actionable_recommendations,
        questions_for_doctor=consult.questions_for_doctor,
        grounded_sources=_record_sources(result.patient_records.tool_calls)
        + [
            CopilotSource(
                source_type="clinical_guideline",
                title=f"{item.citation}: {item.title}",
                content_snippet=item.snippet[:200] + "...",
                similarity=item.similarity,
            )
            for item in result.citations
        ],
    )


def _record_sources(calls: List[ToolCallTrace]) -> List[CopilotSource]:
    """
    The patient's own records the answer used. Document passages are listed as before; other reads
    are named without their values, which are in the answer where they matter.
    """
    sources: List[CopilotSource] = []
    for call in calls:
        if not call.ok:
            continue
        if call.name == "search_patient_documents":
            for match in (call.data or {}).get("matches", []):
                sources.append(
                    CopilotSource(
                        source_type="patient_record",
                        title=match.get("category") or "Medical Record",
                        content_snippet=str(match.get("text", ""))[:200] + "...",
                        similarity=float(match.get("similarity") or 0),
                    )
                )
        else:
            label = call.name.removeprefix("get_").replace("_", " ")
            sources.append(
                CopilotSource(
                    source_type="patient_record",
                    title=f"Your health records: {label}",
                    content_snippet=f"Read from your records ({call.name}).",
                    similarity=1.0,
                )
            )
    return sources


@router.post("/copilot/guidelines/ingest", tags=["Clinical Copilot"])
async def ingest_clinical_guideline(
    req: IngestGuidelineRequest,
    current_user: CurrentUser = Depends(require_admin),
):
    """
    Ingests official clinical practice guidelines (e.g. ADA Diabetes, ACC/AHA Hypertension)
    into the vector database (medical_knowledge_embeddings). Administrators only: this text
    grounds the answers every patient sees.
    """
    embedding_vector = await generate_gemini_embedding(f"{req.topic}: {req.chunk_content}")

    supabase_headers = service_headers()

    row_data = {
        "id": str(uuid.uuid4()),
        "source_title": req.source_title,
        "source_url": req.source_url,
        "topic": req.topic,
        "chunk_index": req.chunk_index or 0,
        "chunk_content": req.chunk_content,
        "token_count": req.token_count,
        "embedding": embedding_vector,
        "metadata": req.metadata or {},
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.post(
            f"{settings.SUPABASE_URL}/rest/v1/medical_knowledge_embeddings",
            headers=supabase_headers,
            json=row_data,
        )
        if res.status_code not in (200, 201):
            raise HTTPException(status_code=502, detail=f"Database insert error: {res.text}")

    return {"status": "success", "id": row_data["id"], "source_title": req.source_title}
