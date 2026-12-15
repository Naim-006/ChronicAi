"""
ChromaDB storage for clinical guideline chunks.

This collection is shared by every user and has no access rules, so it must never hold
patient data. It accepts only guideline chunks and stores a fixed set of fields.
Patient records stay in Supabase, behind row level security.

Calls block; from async code that serves requests, use asyncio.to_thread.
"""
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Union

import chromadb
from chromadb.config import Settings as ChromaSettings

from app.config import settings
from app.schemas.documents import (
    DocumentVersion,
    EmbeddedChunk,
    RetrievedChunk,
    StoredDocument,
    TextChunk,
)

COLLECTION_NAME = "chronicai_medical_knowledge"
BACKEND_DIR = Path(__file__).resolve().parents[2]

# The search is approximate. With Chroma's default of 100 it missed the best match in 3% of
# trials with simulated vectors; at 1000 it missed none, for about a millisecond more.
_SEARCH_EFFORT = 1000

# Everything in a TextChunk except its id and text, which Chroma stores separately.
_CHUNK_FIELDS = (
    "filename", "source_path", "organization", "page_number", "page_end", "chunk_index", "token_count",
)


class KnowledgeStoreError(Exception):
    """The stored collection does not fit the current settings."""


class KnowledgeStore:
    def __init__(self, path: Union[str, Path, None] = None):
        # Joining keeps an absolute path as it is.
        self.path = BACKEND_DIR / (settings.CHROMA_PATH if path is None else path)
        self._client = chromadb.PersistentClient(
            path=str(self.path), settings=ChromaSettings(anonymized_telemetry=False)
        )
        expected = {
            "embedding_model": settings.GEMINI_EMBEDDING_MODEL,
            "embedding_dimensions": settings.EMBEDDING_DIMENSIONS,
        }
        # No embedding function: vectors always come from Gemini, never from Chroma's own model.
        self._collection = self._client.get_or_create_collection(
            COLLECTION_NAME,
            embedding_function=None,
            configuration={"hnsw": {"space": "cosine", "ef_search": _SEARCH_EFFORT}},
            metadata=expected,
        )
        # An existing collection keeps the metadata it was created with.
        if self._collection.metadata != expected:
            found = self._collection.metadata
            self.close()
            raise KnowledgeStoreError(
                f"{self.path} was built with {found}, but the settings say {expected}. Their vectors "
                "cannot be compared. Point CHROMA_PATH at a new folder and ingest again."
            )

    def __enter__(self) -> "KnowledgeStore":
        return self

    def __exit__(self, *_: Any) -> None:
        self.close()

    def close(self) -> None:
        self._client.close()

    def search(
        self, query_embedding: List[float], limit: int = 5, organization: Optional[str] = None
    ) -> List[RetrievedChunk]:
        """The chunks closest to a vector from GeminiEmbedder.embed_query, best first."""
        where: Dict[str, Any] = {"active": True}
        if organization:
            where = {"$and": [where, {"organization": organization}]}
        found = self._collection.query(
            query_embeddings=[query_embedding],
            n_results=limit,
            where=where,
            include=["documents", "metadatas", "distances"],
        )
        return [
            RetrievedChunk(chunk=_to_chunk(chunk_id, text, metadata), similarity=1 - distance)
            for chunk_id, text, metadata, distance in zip(
                found["ids"][0], found["documents"][0], found["metadatas"][0], found["distances"][0]
            )
        ]

    def is_empty(self) -> bool:
        return not self._collection.get(where={"active": True}, limit=1, include=[])["ids"]

    def searchable_count(self) -> int:
        return len(self._collection.get(where={"active": True}, include=[])["ids"])

    def documents(self) -> Dict[str, StoredDocument]:
        """What is stored, by source path."""
        records = defaultdict(list)
        for metadata in self._collection.get(include=["metadatas"])["metadatas"]:
            records[metadata["source_path"]].append(metadata)
        return {
            source_path: StoredDocument(
                **{field: found[0][field] for field in DocumentVersion.model_fields},
                complete=len(found) == found[0]["chunk_count"]
                and all(m["active"] and m["signature"] == found[0]["signature"] for m in found),
            )
            for source_path, found in records.items()
        }

    def embeddings_by_text(self, source_path: str, document_hash: str) -> Dict[str, List[float]]:
        """Vectors already paid for: those of this document, or of the same file under another path."""
        found = self._collection.get(
            where={"$or": [{"source_path": source_path}, {"document_hash": document_hash}]},
            include=["documents", "embeddings"],
        )
        return {text: vector.tolist() for text, vector in zip(found["documents"], found["embeddings"])}

    def stage(self, items: Sequence[EmbeddedChunk], version: DocumentVersion) -> None:
        """Save new chunks without making them searchable yet."""
        self._upsert(items, version, active=False)

    def publish(self, items: Sequence[EmbeddedChunk], version: DocumentVersion) -> None:
        """
        Make `items` the complete, searchable content of their document. The old chunks go last,
        so an interruption leaves too much rather than too little, and the next run repairs it.
        """
        if not items:
            raise ValueError("Nothing to publish. Use remove() to delete a document.")
        self._upsert(items, version, active=True)
        stored = self._collection.get(where={"source_path": items[0].chunk.source_path}, include=[])["ids"]
        self._delete(set(stored) - {item.chunk.chunk_id for item in items})

    def remove(self, source_path: str) -> None:
        self._delete(self._collection.get(where={"source_path": source_path}, include=[])["ids"])

    def _upsert(self, items: Sequence[EmbeddedChunk], version: DocumentVersion, active: bool) -> None:
        for batch in self._batches(items):
            self._collection.upsert(
                ids=[item.chunk.chunk_id for item in batch],
                documents=[item.chunk.text for item in batch],
                embeddings=[item.embedding for item in batch],
                metadatas=[
                    {
                        **item.chunk.model_dump(include=set(_CHUNK_FIELDS)),
                        **version.model_dump(),
                        "active": active,
                    }
                    for item in batch
                ],
            )

    def _delete(self, ids: Any) -> None:
        for batch in self._batches(sorted(ids)):
            self._collection.delete(ids=batch)

    def _batches(self, items: Sequence[Any]) -> List[Any]:
        size = self._client.get_max_batch_size()
        return [items[start : start + size] for start in range(0, len(items), size)]


def _to_chunk(chunk_id: str, text: str, metadata: Dict[str, Any]) -> TextChunk:
    return TextChunk(chunk_id=chunk_id, text=text, **{field: metadata[field] for field in _CHUNK_FIELDS})
