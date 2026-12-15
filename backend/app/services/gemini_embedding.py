"""
Embeddings for patients' own documents (document_embeddings) and for the queries that search them.
Guideline embeddings use app.services.embeddings instead; the two kinds of vector are not mixed.
"""
from typing import List

import httpx
from fastapi import HTTPException

from app.config import settings


async def generate_gemini_embedding(text: str) -> List[float]:
    """
    Generates a vector embedding with the configured Gemini embedding model (GEMINI_EMBEDDING_MODEL,
    EMBEDDING_DIMENSIONS).
    """
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="GEMINI_API_KEY is not configured.",
        )

    # The key goes in a header: URLs end up in logs.
    url = f"https://generativelanguage.googleapis.com/v1/models/{settings.GEMINI_EMBEDDING_MODEL}:embedContent"
    payload = {
        "model": f"models/{settings.GEMINI_EMBEDDING_MODEL}",
        "content": {"parts": [{"text": text[:2048]}]},
        "outputDimensionality": settings.EMBEDDING_DIMENSIONS,
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.post(url, json=payload, headers={"x-goog-api-key": api_key})
        if res.status_code != 200:
            raise HTTPException(
                status_code=502,
                detail=f"Gemini Embedding API returned error ({res.status_code}): {res.text}",
            )
        data = res.json()
        values = data.get("embedding", {}).get("values", [])
        if len(values) != settings.EMBEDDING_DIMENSIONS:
            raise HTTPException(
                status_code=500,
                detail=f"Expected {settings.EMBEDDING_DIMENSIONS} dimensions, received {len(values)}.",
            )
        return values
