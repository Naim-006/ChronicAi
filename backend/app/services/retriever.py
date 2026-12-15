"""
Finds the guideline passages that answer a medical question.

    async with open_retriever() as retriever:
        found = await retriever.retrieve("When should metformin be stopped?")

Opening takes a second or so. In the API, open one for the lifetime of the app.

Only the shared guideline collection is searched, so no result can contain patient data. A
question may mention someone's health, so it is never logged or repeated in an error. It is
sent to Gemini to be embedded: leave names and other identifiers out of it.
"""
import asyncio
import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator, Optional

from app.config import settings
from app.schemas.documents import RetrievalResult
from app.services.embeddings import MAX_INPUT_TOKENS, EmbeddingError, GeminiEmbedder
from app.services.knowledge_store import KnowledgeStore
from app.services.text_chunker import estimate_tokens

logger = logging.getLogger(__name__)

MAX_TOP_K = 20


class RetrievalError(Exception):
    """The search could not be done. The message is safe to show; the cause is in __cause__."""


class GuidelineRetriever:
    def __init__(self, store: KnowledgeStore, embedder: GeminiEmbedder):
        self._store = store
        self._embedder = embedder

    async def retrieve(
        self,
        question: str,
        top_k: Optional[int] = None,
        min_similarity: Optional[float] = None,
        organization: Optional[str] = None,
    ) -> RetrievalResult:
        """
        The chunks most similar to `question`, best first, without those below `min_similarity`.

        Raises ValueError for unusable arguments and RetrievalError if Gemini or the database
        fails. A failure is never reported as "no match".
        """
        top_k = settings.RAG_TOP_K if top_k is None else top_k
        min_similarity = settings.RAG_MIN_SIMILARITY if min_similarity is None else min_similarity
        if not question.strip():
            raise ValueError("The question is empty.")
        if estimate_tokens(question) > MAX_INPUT_TOKENS:
            raise ValueError("The question is too long.")
        if not 1 <= top_k <= MAX_TOP_K:
            raise ValueError(f"top_k must be between 1 and {MAX_TOP_K}.")
        if not -1 <= min_similarity <= 1:
            raise ValueError("min_similarity must be between -1 and 1.")

        try:
            if await asyncio.to_thread(self._store.is_empty):
                logger.error("The guideline index is empty. Run scripts/ingest_guidelines.py.")
                return RetrievalResult(status="empty_index")
            vector = await self._embedder.embed_query(question)
            found = await asyncio.to_thread(self._store.search, vector, top_k, organization)
        except EmbeddingError as exc:
            logger.error("Could not embed a question: %s", exc)
            raise RetrievalError("Guideline search is temporarily unavailable.") from exc
        except Exception as exc:
            # Chroma raises many exception types.
            logger.exception("Guideline database search failed")
            raise RetrievalError("Guideline search is temporarily unavailable.") from exc

        results = [item for item in found if item.similarity >= min_similarity]
        logger.info("Retrieved %d of %d candidate chunks", len(results), len(found))
        return RetrievalResult(status="ok" if results else "no_match", results=results)


@asynccontextmanager
async def open_retriever() -> AsyncIterator[GuidelineRetriever]:
    """A retriever on the configured database and Gemini account, closed afterwards."""
    async with GeminiEmbedder() as embedder:
        with KnowledgeStore() as store:
            yield GuidelineRetriever(store, embedder)
