from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field


class DocumentPage(BaseModel):
    """One page of text, with everything needed to cite it."""

    text: str
    page_number: int = Field(..., ge=1, description="1-based position in the PDF, not the number printed on the page")
    filename: str
    source_path: str = Field(..., description="Path relative to the documents folder, with forward slashes")
    organization: str


class LoadedDocument(BaseModel):
    filename: str
    source_path: str
    organization: str
    review_status: Optional[str] = Field(
        None, description="Status from manifest.json. Only 'ready' is safe to index as is; None means unregistered"
    )
    page_count: int
    pages: List[DocumentPage] = Field(..., description="Pages that contain text")
    empty_pages: List[int] = Field(default_factory=list)
    failed_pages: List[int] = Field(default_factory=list)
    excluded_pages: List[int] = Field(
        default_factory=list, description="Pages the manifest says not to index, such as charts"
    )


class SkippedDocument(BaseModel):
    source_path: str
    reason: str


class DocumentLoadResult(BaseModel):
    documents: List[LoadedDocument] = Field(default_factory=list)
    skipped: List[SkippedDocument] = Field(default_factory=list)


class TextChunk(BaseModel):
    chunk_id: str = Field(..., description="UUID derived from the file path and text, so unchanged text keeps its id")
    chunk_index: int = Field(..., ge=0, description="Position within the document")
    text: str
    token_count: int = Field(..., description="Estimated tokens")
    page_number: int = Field(..., ge=1, description="PDF page the chunk starts on")
    page_end: int = Field(..., ge=1, description="PDF page the chunk ends on")
    filename: str
    source_path: str
    organization: str


class EmbeddedChunk(BaseModel):
    chunk: TextChunk
    embedding: List[float] = Field(..., description="Unit-length vector")
    embedding_model: str = Field(..., description="Vectors from different models cannot be compared")


class RetrievedChunk(BaseModel):
    chunk: TextChunk
    similarity: float = Field(..., description="Cosine similarity to the query, 1 is identical")


class RetrievalResult(BaseModel):
    status: Literal["ok", "no_match", "empty_index"] = Field(
        ...,
        description="'no_match': the guidelines do not cover the question. "
        "'empty_index': nothing is indexed, so nothing can be concluded",
    )
    results: List[RetrievedChunk] = Field(default_factory=list, description="Best match first")


class DocumentVersion(BaseModel):
    """Identifies what was indexed for a document, to tell whether it has changed."""

    document_hash: str = Field(..., description="SHA-256 of the PDF file")
    signature: str = Field(..., description="Hash of the file plus every setting that shapes its chunks")
    page_count: int
    chunk_count: int


class StoredDocument(DocumentVersion):
    complete: bool = Field(..., description="False if an earlier run stopped halfway")


class DocumentStats(BaseModel):
    """What one approved document contributed to an ingestion run."""

    source_path: str
    pages: int
    chunks: int
    embedded: int = Field(0, description="New embeddings received from Gemini and saved")
    reused: int = Field(0, description="Chunks whose embedding was already stored")

    @property
    def not_embedded(self) -> int:
        return self.chunks - self.embedded - self.reused


class IngestReport(BaseModel):
    """File paths by outcome, plus counts for every approved document that could be read."""

    pdfs_found: int = 0
    stats: List[DocumentStats] = Field(default_factory=list)
    added: List[str] = Field(default_factory=list)
    updated: List[str] = Field(default_factory=list)
    unchanged: List[str] = Field(default_factory=list)
    not_ready: List[str] = Field(default_factory=list)
    duplicates: List[str] = Field(default_factory=list)
    removed: List[str] = Field(default_factory=list)
    missing: List[str] = Field(default_factory=list, description="Still indexed, but no longer in the folder")
    failed: Dict[str, str] = Field(default_factory=dict, description="Reason by path. The previous version is kept")

    @property
    def pages(self) -> int:
        return sum(item.pages for item in self.stats)

    @property
    def chunks(self) -> int:
        return sum(item.chunks for item in self.stats)

    @property
    def chunks_embedded(self) -> int:
        return sum(item.embedded for item in self.stats)

    @property
    def chunks_reused(self) -> int:
        return sum(item.reused for item in self.stats)

    @property
    def chunks_not_embedded(self) -> int:
        return sum(item.not_embedded for item in self.stats)
