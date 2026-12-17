import asyncio
import logging
from contextlib import AsyncExitStack, asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.mcp_client import McpGateway
from app.routers import ai, assistant, health, ocr, rag, copilot, scheduler, mcp
from app.services import ollama_chat
from app.services.retriever import open_retriever

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Opens the guideline search once. Without it the API still runs, and chat says so in its answers."""
    async with AsyncExitStack() as resources:
        app.state.retriever = None
        try:
            app.state.retriever = await resources.enter_async_context(open_retriever())
        except Exception as exc:
            logger.error("Guideline search is off: %s", exc)
        # Holds no connection: each request opens its own, with that patient's token.
        app.state.mcp = McpGateway(settings.MCP_SERVER_URL)
        # Loads the local model in the background, so the first question does not wait for it.
        warm_up = asyncio.create_task(ollama_chat.warm_up()) if settings.LLM_PROVIDER != "gemini" else None
        try:
            yield
        finally:
            if warm_up is not None:
                warm_up.cancel()
            app.state.mcp.close()


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Production-grade AI medical document processing, clinical entity extraction, vector retrieval (RAG), and reasoning engine for ChronicAI.",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Set up CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers under /api/v1
app.include_router(health.router, prefix=settings.API_V1_STR)
app.include_router(ocr.router, prefix=settings.API_V1_STR)
app.include_router(rag.router, prefix=settings.API_V1_STR)
app.include_router(copilot.router, prefix=settings.API_V1_STR)
app.include_router(scheduler.router, prefix=settings.API_V1_STR)
app.include_router(mcp.router, prefix=settings.API_V1_STR)
app.include_router(assistant.router, prefix=settings.API_V1_STR)
app.include_router(ai.router, prefix=settings.API_V1_STR)


@app.get("/", tags=["Root"])
def root():
    return {
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "docs_url": "/docs",
        "health_check": f"{settings.API_V1_STR}/health",
        "status": "operational",
    }
