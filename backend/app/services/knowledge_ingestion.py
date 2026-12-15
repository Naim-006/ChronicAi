"""Keeps the guideline collection in step with the documents folder: load, chunk, embed, store."""
import hashlib
import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import settings
from app.schemas.documents import DocumentStats, DocumentVersion, EmbeddedChunk, IngestReport, TextChunk
from app.services.document_loader import (
    DOCUMENTS_DIR,
    DocumentLoadError,
    ManifestError,
    discover_pdfs,
    load_pdf,
    read_manifest,
)
from app.services.embeddings import (
    EmbeddingConfigError,
    EmbeddingError,
    EmbeddingRateLimitError,
    GeminiEmbedder,
)
from app.services.knowledge_store import KnowledgeStore
from app.services.text_chunker import chunk_document

logger = logging.getLogger(__name__)

# Raise this after changing how text is extracted or split, so that every document is redone.
# Chunks whose text stays the same are not embedded again.
PIPELINE_VERSION = 1


async def ingest_documents(
    store: KnowledgeStore,
    directory: Path = DOCUMENTS_DIR,
    embedder: Optional[GeminiEmbedder] = None,
    prune: bool = False,
) -> IngestReport:
    """
    Index every PDF the manifest marks 'ready', and drop those it no longer does.

    A document is replaced only once all its new chunks are embedded, so a failure leaves the
    previous version searchable. `prune` also drops approved documents whose file is gone; by
    default they are only reported, because the PDFs are not in Git and the folder may be incomplete.

    One document failing does not stop the others. Once Gemini refuses the key or the quota is
    used up, the rest are still read and counted, but reported as failed instead of embedded.
    """
    directory = Path(directory)
    if not directory.is_dir():
        raise NotADirectoryError(f"Documents folder not found: {directory}")
    # Without a manifest nothing is approved, and everything indexed would be dropped.
    manifest = read_manifest(directory)
    if not manifest:
        raise ManifestError(f"No documents are registered in {directory / 'manifest.json'}.")

    stored = store.documents()
    paths = {path.relative_to(directory).as_posix(): path for path in discover_pdfs(directory)}
    report = IngestReport(pdfs_found=len(paths))
    indexed: Dict[str, str] = {}  # file hash -> source path
    stopped: Optional[EmbeddingError] = None
    own_embedder: Optional[GeminiEmbedder] = None

    def approved(source_path: str) -> bool:
        return manifest.get(source_path, {}).get("status") == "ready"

    def drop(source_path: str) -> None:
        if source_path in stored:
            store.remove(source_path)
            report.removed.append(source_path)
            logger.warning("Removed %s from the index", source_path)

    try:
        # Indexed files first: of two identical files, the one already stored stays.
        for source_path in sorted(paths, key=lambda item: (item not in stored, item)):
            if not approved(source_path):
                report.not_ready.append(source_path)
                drop(source_path)
                continue

            path, entry = paths[source_path], manifest[source_path]
            try:
                document_hash = hashlib.sha256(path.read_bytes()).hexdigest()
                if document_hash in indexed:
                    logger.warning("Skipped %s: same file as %s", source_path, indexed[document_hash])
                    report.duplicates.append(source_path)
                    drop(source_path)
                    continue

                signature = _signature(document_hash, entry)
                previous = stored.get(source_path)
                if previous and previous.complete and previous.signature == signature:
                    count = previous.chunk_count
                    report.stats.append(
                        DocumentStats(
                            source_path=source_path, pages=previous.page_count, chunks=count, reused=count
                        )
                    )
                    report.unchanged.append(source_path)
                    indexed[document_hash] = source_path
                    continue

                if entry.get("sha256") not in (None, document_hash):
                    logger.warning(
                        "%s has changed since it was registered. Check its exclude_pdf_pages and "
                        "update its sha256 in the manifest.",
                        source_path,
                    )
                document = load_pdf(path, directory, entry)
                chunks = chunk_document(document)
                if not chunks:
                    raise DocumentLoadError("no usable text")
                version = DocumentVersion(
                    document_hash=document_hash,
                    signature=signature,
                    page_count=document.page_count,
                    chunk_count=len(chunks),
                )

                vectors = store.embeddings_by_text(source_path, document_hash)
                new = [chunk for chunk in chunks if chunk.text not in vectors]
                stats = DocumentStats(
                    source_path=source_path,
                    pages=document.page_count,
                    chunks=len(chunks),
                    reused=len(chunks) - len(new),
                )
                report.stats.append(stats)
                if new:
                    if stopped:
                        raise EmbeddingError(f"Not attempted, embedding had already stopped: {stopped}")
                    if embedder is None:
                        embedder = own_embedder = GeminiEmbedder()
                    await _embed(new, embedder, store, version, vectors, stats)
                store.publish(
                    [
                        EmbeddedChunk(
                            chunk=chunk,
                            embedding=vectors[chunk.text],
                            embedding_model=settings.GEMINI_EMBEDDING_MODEL,
                        )
                        for chunk in chunks
                    ],
                    version,
                )
            except Exception as exc:
                # Whatever went wrong, the other documents can still be handled.
                expected = isinstance(exc, (DocumentLoadError, EmbeddingError, OSError))
                logger.error("Could not index %s: %s", source_path, exc, exc_info=not expected)
                report.failed[source_path] = str(exc) or type(exc).__name__
                # A bad key or a used-up quota would fail every other request too.
                if isinstance(exc, (EmbeddingConfigError, EmbeddingRateLimitError)):
                    stopped = exc
                continue

            indexed[document_hash] = source_path
            (report.updated if previous else report.added).append(source_path)
            logger.info("Indexed %s: %d chunks, %d newly embedded", source_path, stats.chunks, stats.embedded)

        for source_path in sorted(set(stored) - set(paths)):
            # A moved or renamed file is indexed under its new path by now.
            if prune or not approved(source_path) or stored[source_path].document_hash in indexed:
                drop(source_path)
            else:
                logger.warning("%s is still indexed, but its file is gone", source_path)
                report.missing.append(source_path)
        return report
    finally:
        if own_embedder:
            await own_embedder.close()


async def _embed(
    chunks: List[TextChunk],
    embedder: GeminiEmbedder,
    store: KnowledgeStore,
    version: DocumentVersion,
    vectors: Dict[str, List[float]],
    stats: DocumentStats,
) -> None:
    """Embed `chunks` into `vectors`, saving as it goes so that an interrupted run can continue."""
    pending: List[EmbeddedChunk] = []
    try:
        async for item in embedder.embed_chunks(chunks):
            vectors[item.chunk.text] = item.embedding
            pending.append(item)
            if len(pending) >= settings.EMBEDDING_BATCH_SIZE:
                batch, pending = pending, []
                store.stage(batch, version)
                stats.embedded += len(batch)
    finally:
        if pending:
            store.stage(pending, version)
            stats.embedded += len(pending)


def _signature(document_hash: str, entry: Dict[str, Any]) -> str:
    """Changes whenever the stored chunks of a document would."""
    inputs = [
        PIPELINE_VERSION,
        document_hash,
        entry.get("organization"),
        entry.get("exclude_pdf_pages", []),
        settings.RAG_CHUNK_SIZE,
        settings.RAG_CHUNK_OVERLAP,
    ]
    return hashlib.sha256(json.dumps(inputs).encode("utf-8")).hexdigest()
