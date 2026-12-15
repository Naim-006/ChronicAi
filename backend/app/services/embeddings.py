"""
Gemini embeddings for guideline chunks and for the queries that search them. No storage here.

    async with GeminiEmbedder() as embedder:
        async for item in embedder.embed_chunks(chunks):
            ...
        vector = await embedder.embed_query("When should metformin be stopped?")

Creating an embedder takes a second or so (TLS setup). In the API, keep one open for the
lifetime of the app instead of making one per request.
"""
import asyncio
import logging
import math
import random
import re
from dataclasses import dataclass
from typing import Any, AsyncIterator, Dict, List, Optional, Sequence

import httpx
from google import genai
from google.genai import errors, types

from app.config import settings
from app.schemas.documents import EmbeddedChunk, TextChunk

logger = logging.getLogger(__name__)

# The model this module is written for. Its successor, gemini-embedding-2, takes the task
# as a text prefix instead of a task type and produces vectors that cannot be mixed with these.
SUPPORTED_MODEL = "gemini-embedding-001"
# Gemini silently ignores text beyond this, which would make it unsearchable.
MAX_INPUT_TOKENS = 2048
MAX_BATCH_SIZE = 100

_TRANSIENT_STATUS = {408, 429, 500, 502, 503, 504}


class EmbeddingError(Exception):
    """Embeddings could not be generated."""


class EmbeddingConfigError(EmbeddingError):
    """The key, model or settings are wrong. Retrying cannot help."""


class EmbeddingRateLimitError(EmbeddingError):
    """The account's quota is used up for now."""


@dataclass(frozen=True)
class RetryPolicy:
    attempts: int
    max_delay: float  # seconds; a longer wait requested by Gemini is treated as a failure


# Indexing can wait for a per-minute quota to refill. Someone waiting for an answer cannot.
DOCUMENT_RETRIES = RetryPolicy(attempts=6, max_delay=90)
QUERY_RETRIES = RetryPolicy(attempts=3, max_delay=5)


class GeminiEmbedder:
    def __init__(
        self,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        dimensions: Optional[int] = None,
        batch_size: Optional[int] = None,
        transport: Optional[httpx.AsyncBaseTransport] = None,
    ):
        """Everything defaults to the settings. `transport` lets tests replace the network."""
        api_key = settings.GEMINI_API_KEY if api_key is None else api_key
        self.model = settings.GEMINI_EMBEDDING_MODEL if model is None else model
        self.dimensions = settings.EMBEDDING_DIMENSIONS if dimensions is None else dimensions
        self.batch_size = settings.EMBEDDING_BATCH_SIZE if batch_size is None else batch_size
        if not api_key:
            raise EmbeddingConfigError("GEMINI_API_KEY is not configured.")
        if self.model != SUPPORTED_MODEL:
            raise EmbeddingConfigError(f"Embedding model {self.model} is not supported, use {SUPPORTED_MODEL}.")
        if not 1 <= self.batch_size <= MAX_BATCH_SIZE:
            raise EmbeddingConfigError(f"EMBEDDING_BATCH_SIZE must be between 1 and {MAX_BATCH_SIZE}.")

        self._http = httpx.AsyncClient(transport=transport, timeout=60.0)
        # The SDK does not retry unless asked to; _request does, because it honours Gemini's own delay.
        self._client = genai.Client(
            api_key=api_key,
            vertexai=False,
            http_options=types.HttpOptions(httpx_async_client=self._http),
        )

    async def __aenter__(self) -> "GeminiEmbedder":
        return self

    async def __aexit__(self, *_: Any) -> None:
        await self.close()

    async def close(self) -> None:
        await self._http.aclose()

    async def embed_query(self, text: str) -> List[float]:
        """Vector for a search query. Compare it only with vectors from `embed_chunks`."""
        if not text.strip():
            raise ValueError("Cannot embed an empty query.")
        [vector] = await self._request([text], "RETRIEVAL_QUERY", QUERY_RETRIES)
        return vector

    async def embed_chunks(self, chunks: Sequence[TextChunk]) -> AsyncIterator[EmbeddedChunk]:
        """
        Yield each chunk with its vector, in order. Results arrive batch by batch so that the
        caller can save them: if a later batch fails, the earlier ones are not lost.
        """
        for chunk in chunks:
            if not chunk.text.strip():
                raise ValueError(f"Chunk {chunk.chunk_id} of {chunk.source_path} is empty.")
            if chunk.token_count > MAX_INPUT_TOKENS:
                raise ValueError(
                    f"Chunk {chunk.chunk_id} of {chunk.source_path} has about {chunk.token_count} tokens, "
                    f"but {self.model} reads {MAX_INPUT_TOKENS}. Lower RAG_CHUNK_SIZE."
                )
        for start in range(0, len(chunks), self.batch_size):
            batch = chunks[start : start + self.batch_size]
            vectors = await self._request([chunk.text for chunk in batch], "RETRIEVAL_DOCUMENT", DOCUMENT_RETRIES)
            logger.info("Embedded %d of %d chunks", start + len(batch), len(chunks))
            for chunk, vector in zip(batch, vectors):
                yield EmbeddedChunk(chunk=chunk, embedding=vector, embedding_model=self.model)

    async def _request(self, texts: List[str], task_type: str, policy: RetryPolicy) -> List[List[float]]:
        config = types.EmbedContentConfig(task_type=task_type, output_dimensionality=self.dimensions)
        attempt = 1
        while True:
            try:
                response = await self._client.aio.models.embed_content(
                    model=self.model, contents=texts, config=config
                )
                return self._vectors(response, len(texts))
            except errors.APIError as exc:
                failure, requested_delay = _classify(exc, self.model)
                transient = exc.code in _TRANSIENT_STATUS and not _daily_quota_used(exc)
                cause: Exception = exc
            except httpx.TransportError as exc:
                failure = EmbeddingError(f"Could not reach Gemini ({type(exc).__name__}).")
                requested_delay, transient, cause = None, True, exc

            # Exponential backoff with jitter, but never sooner than Gemini asked for.
            delay = min(2**attempt, policy.max_delay) * random.uniform(0.5, 1)
            if requested_delay is not None:
                delay = requested_delay + random.uniform(0, 1)
            if not transient or attempt >= policy.attempts or (requested_delay or 0) > policy.max_delay:
                raise failure from cause
            logger.warning(
                "%s Retrying in %.0f s (attempt %d of %d failed)", failure, delay, attempt, policy.attempts
            )
            await asyncio.sleep(delay)
            attempt += 1

    def _vectors(self, response: types.EmbedContentResponse, expected: int) -> List[List[float]]:
        embeddings = response.embeddings or []
        if len(embeddings) != expected:
            raise EmbeddingError(f"Gemini returned {len(embeddings)} embeddings for {expected} texts.")
        return [self._normalize(embedding.values or []) for embedding in embeddings]

    def _normalize(self, values: List[float]) -> List[float]:
        """Below 3072 dimensions this model does not return unit vectors, so similarity needs this."""
        if len(values) != self.dimensions:
            raise EmbeddingError(f"Gemini returned {len(values)} dimensions, expected {self.dimensions}.")
        length = math.sqrt(sum(value * value for value in values))
        if not math.isfinite(length) or length == 0:
            raise EmbeddingError("Gemini returned an unusable vector.")
        return [value / length for value in values]


def _classify(exc: errors.APIError, model: str) -> "tuple[EmbeddingError, Optional[float]]":
    """Turn an API error into ours, plus the delay in seconds that Gemini asked for, if any."""
    reason = f"({exc.code} {exc.status}: {exc.message})"
    if exc.code == 429:
        period = "Daily" if _daily_quota_used(exc) else "Current"
        return EmbeddingRateLimitError(f"{period} Gemini quota is used up {reason}."), _retry_delay(exc)
    if exc.code in (401, 403) or any(d.get("reason") == "API_KEY_INVALID" for d in _details(exc)):
        return EmbeddingConfigError(f"Gemini rejected GEMINI_API_KEY {reason}."), None
    if exc.code == 404:
        return EmbeddingConfigError(f"{model} is not available to this Gemini account {reason}."), None
    return EmbeddingError(f"Gemini embedding request failed {reason}."), _retry_delay(exc)


def _details(exc: errors.APIError) -> List[Dict[str, Any]]:
    body = exc.details if isinstance(exc.details, dict) else {}
    error = body.get("error")
    details = error.get("details") if isinstance(error, dict) else None
    return [item for item in details if isinstance(item, dict)] if isinstance(details, list) else []


def _retry_delay(exc: errors.APIError) -> Optional[float]:
    for item in _details(exc):
        match = re.fullmatch(r"(\d+(?:\.\d+)?)s", str(item.get("retryDelay", "")))
        if match:
            return float(match[1])
    return None


def _daily_quota_used(exc: errors.APIError) -> bool:
    """A per-day quota does not come back within any sensible retry."""
    return any(
        "PerDay" in str(violation.get("quotaId", ""))
        for item in _details(exc)
        for violation in item.get("violations") or []
        if isinstance(violation, dict)
    )
