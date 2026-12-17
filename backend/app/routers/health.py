from fastapi import APIRouter
from app.config import settings
from app.services import ollama_chat

router = APIRouter()


@router.get("/health", tags=["System"])
async def health_check():
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "embedding_dimensions": settings.EMBEDDING_DIMENSIONS,
        "llm": {
            "provider": settings.LLM_PROVIDER,
            "gemini_configured": bool(settings.GEMINI_API_KEY),
            # Only checked when it is used. The status says whether the local model can answer.
            "ollama": await ollama_chat.status() if settings.LLM_PROVIDER != "gemini" else None,
        },
    }
