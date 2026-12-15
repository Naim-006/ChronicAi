"""Confirm with two small real requests that GEMINI_API_KEY can generate embeddings."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.schemas.documents import TextChunk
from app.services.embeddings import EmbeddingError, GeminiEmbedder

QUERY = "What is the first medicine for type 2 diabetes?"
TEXTS = [
    "Metformin is the recommended initial treatment for most adults with type 2 diabetes.",
    "Wash fruit and vegetables under running water before preparing food.",
]


async def check() -> None:
    chunks = [
        TextChunk(
            chunk_id=str(index), chunk_index=index, text=text, token_count=20, page_number=1, page_end=1,
            filename="check", source_path="check", organization="check",
        )
        for index, text in enumerate(TEXTS)
    ]
    async with GeminiEmbedder() as embedder:
        documents = [item.embedding async for item in embedder.embed_chunks(chunks)]
        query = await embedder.embed_query(QUERY)
        print(f"[OK] {embedder.model} works with this key, {len(query)} dimensions")

    related, unrelated = (sum(a * b for a, b in zip(query, vector)) for vector in documents)
    print(f"     similarity to the related text {related:.2f}, to the unrelated text {unrelated:.2f}")
    if related <= unrelated:
        sys.exit("[!] The related text should score higher. Do not index with this setup.")


if __name__ == "__main__":
    try:
        asyncio.run(check())
    except EmbeddingError as exc:
        sys.exit(f"[!] {exc}")
