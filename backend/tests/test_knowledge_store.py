"""ChromaDB storage and ingestion of guidelines. Real Chroma in a temporary folder, fake embeddings."""
import asyncio
import hashlib
import json
import math
import os
import subprocess
import sys

import pymupdf
import pytest

from app.config import settings
from app.schemas.documents import EmbeddedChunk
from app.services import knowledge_ingestion, knowledge_store
from app.services.document_loader import ManifestError
from app.services.embeddings import EmbeddingError, EmbeddingRateLimitError
from app.services.knowledge_ingestion import ingest_documents
from app.services.knowledge_store import COLLECTION_NAME, KnowledgeStore, KnowledgeStoreError

DIMENSIONS = 8
WHO = "WHO/bp.pdf"
AHA = "AHA/home.pdf"


def embed(text):
    """A unit vector that depends only on the text."""
    values = [byte - 127.5 for byte in hashlib.sha256(text.encode()).digest()[:DIMENSIONS]]
    length = math.hypot(*values)
    return [value / length for value in values]


class FakeEmbedder:
    def __init__(self, fail_after=None):
        self.texts = []
        self.fail_after = fail_after

    async def embed_chunks(self, chunks):
        for chunk in chunks:
            if self.fail_after is not None and len(self.texts) >= self.fail_after:
                raise EmbeddingRateLimitError("quota used up")
            self.texts.append(chunk.text)
            yield EmbeddedChunk(chunk=chunk, embedding=embed(chunk.text), embedding_model="gemini-embedding-001")


@pytest.fixture(autouse=True)
def configured(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "EMBEDDING_DIMENSIONS", DIMENSIONS)
    monkeypatch.setattr(settings, "GEMINI_EMBEDDING_MODEL", "gemini-embedding-001")
    monkeypatch.setattr(settings, "EMBEDDING_BATCH_SIZE", 1)
    monkeypatch.setattr(settings, "RAG_CHUNK_SIZE", 600)
    monkeypatch.setattr(settings, "RAG_CHUNK_OVERLAP", 100)
    monkeypatch.setattr(settings, "CHROMA_PATH", str(tmp_path / "chroma"))
    # An accidental real embedder must fail instead of calling Gemini.
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")


@pytest.fixture
def store():
    with KnowledgeStore() as opened:
        yield opened


class Library:
    """A documents folder with a manifest. Pages are kept apart by blank ones: one chunk per page."""

    def __init__(self, root):
        self.root = root
        self.entries = {}

    def write(self, source_path, *pages, **entry):
        path = self.root / source_path
        path.parent.mkdir(parents=True, exist_ok=True)
        with pymupdf.open() as pdf:
            for text in pages:
                pdf.new_page().insert_text((72, 72), text)
                pdf.new_page()
            pdf.save(path, no_new_id=True)
        self.register(source_path, **entry)

    def register(self, source_path, **entry):
        previous = self.entries.get(source_path, {"file": source_path, "status": "ready", "organization": "WHO"})
        self.entries[source_path] = {**previous, **entry}
        self.save()

    def move(self, old, new):
        (self.root / new).parent.mkdir(parents=True, exist_ok=True)
        (self.root / old).rename(self.root / new)
        # The old entry stays, as it would if someone only added the new one.
        self.register(new)

    def save(self):
        (self.root / "manifest.json").write_text(json.dumps({"documents": list(self.entries.values())}))


@pytest.fixture
def library(tmp_path):
    (tmp_path / "documents").mkdir()
    return Library(tmp_path / "documents")


def ingest(store, library, embedder=None, **options):
    embedder = embedder or FakeEmbedder()
    report = asyncio.run(ingest_documents(store, library.root, embedder, **options))
    return report, embedder.texts


def searchable(store):
    return sorted(item.chunk.text for item in store.search(embed("anything"), limit=100))


# --- Insertion and retrieval ---

def test_insertion_and_retrieval_with_metadata(store, library):
    library.write(WHO, "Start treatment at 140/90.", "Review monthly.", organization="World Health Organization")

    report, texts = ingest(store, library)

    assert (report.added, report.chunks_embedded) == ([WHO], 2)
    assert texts == ["Start treatment at 140/90.", "Review monthly."]
    best, other = store.search(embed("Review monthly."))
    assert best.similarity == pytest.approx(1, abs=1e-5)
    assert best.similarity > other.similarity
    assert best.chunk.model_dump(exclude={"chunk_id", "token_count"}) == {
        "text": "Review monthly.",
        "chunk_index": 1,
        "page_number": 3,
        "page_end": 3,
        "filename": "bp.pdf",
        "source_path": WHO,
        "organization": "World Health Organization",
    }


def test_ids_texts_embeddings_and_metadata_are_stored_in_the_named_collection(store, library):
    library.write(WHO, "Start treatment.")
    ingest(store, library)

    assert COLLECTION_NAME == "chronicai_medical_knowledge"
    record = store._client.get_collection(COLLECTION_NAME, embedding_function=None).get(
        include=["documents", "embeddings", "metadatas"]
    )
    assert record["ids"] == [store.search(embed("x"))[0].chunk.chunk_id]
    assert record["documents"] == ["Start treatment."]
    assert record["embeddings"][0].tolist() == pytest.approx(embed("Start treatment."))
    # The complete list of fields: nothing here can identify a patient.
    assert set(record["metadatas"][0]) == {
        "filename", "source_path", "organization", "page_number", "page_end", "chunk_index", "token_count",
        "document_hash", "signature", "page_count", "chunk_count", "active",
    }


def test_search_limit_and_organization_filter(store, library):
    library.write(WHO, "One.", "Two.", "Three.")
    library.write(AHA, "Four.", organization="AHA")
    ingest(store, library)

    assert len(store.search(embed("x"), limit=2)) == 2
    assert [item.chunk.text for item in store.search(embed("x"), organization="AHA")] == ["Four."]


def test_empty_store_returns_nothing(store):
    assert store.search(embed("x")) == []
    assert store.documents() == {}


# --- Persistence ---

def test_data_survives_reopening(library):
    library.write(WHO, "Start treatment.")
    with KnowledgeStore() as first:
        ingest(first, library)
    with KnowledgeStore() as second:
        assert searchable(second) == ["Start treatment."]
        report, texts = ingest(second, library)
    assert (report.unchanged, texts) == ([WHO], [])


def test_data_survives_a_restart_of_the_process(library):
    library.write(WHO, "Start treatment.")
    with KnowledgeStore() as store:
        ingest(store, library)

    code = (
        "import json, sys\n"
        "from app.services.knowledge_store import KnowledgeStore\n"
        "with KnowledgeStore() as store:\n"
        "    [item] = store.search(json.loads(sys.argv[1]))\n"
        "    print(item.chunk.text, item.chunk.page_number, item.chunk.organization)\n"
    )
    # Also shows that the path is taken from the environment.
    env = {**os.environ, "CHROMA_PATH": settings.CHROMA_PATH, "EMBEDDING_DIMENSIONS": str(DIMENSIONS)}
    result = subprocess.run(
        [sys.executable, "-c", code, json.dumps(embed("x"))],
        cwd=knowledge_store.BACKEND_DIR, env=env, capture_output=True, text=True, timeout=120,
    )
    assert result.stdout.strip() == "Start treatment. 1 WHO", result.stderr


def test_relative_path_starts_at_the_backend_folder(monkeypatch, tmp_path):
    monkeypatch.setattr(knowledge_store, "BACKEND_DIR", tmp_path)
    monkeypatch.setattr(settings, "CHROMA_PATH", "data/guidelines")
    with KnowledgeStore() as store:
        assert store.path == tmp_path / "data" / "guidelines"
    assert (tmp_path / "data" / "guidelines" / "chroma.sqlite3").is_file()


@pytest.mark.parametrize("name, value", [("GEMINI_EMBEDDING_MODEL", "other-model"), ("EMBEDDING_DIMENSIONS", 16)])
def test_collection_of_another_model_is_refused(monkeypatch, name, value):
    KnowledgeStore().close()
    monkeypatch.setattr(settings, name, value)
    with pytest.raises(KnowledgeStoreError, match="cannot be compared"):
        KnowledgeStore()


# --- Duplicates ---

def test_unchanged_documents_are_skipped_without_reading_them(store, library, monkeypatch):
    library.write(WHO, "Start treatment.")
    ingest(store, library)
    monkeypatch.setattr(knowledge_ingestion, "load_pdf", lambda *_: pytest.fail("should not be extracted"))

    report, texts = ingest(store, library)

    assert (report.unchanged, report.added, texts) == ([WHO], [], [])
    assert searchable(store) == ["Start treatment."]


def test_the_same_file_twice_is_stored_once(store, library):
    library.write(WHO, "Start treatment.")
    ingest(store, library)
    # Sorts before the stored one, which must still win.
    library.write(AHA, "placeholder")
    (library.root / AHA).write_bytes((library.root / WHO).read_bytes())

    report, texts = ingest(store, library)

    assert (report.unchanged, report.duplicates, texts) == ([WHO], [AHA], [])
    assert list(store.documents()) == [WHO]


# --- Updates ---

def test_changed_document_is_updated_and_only_new_text_is_embedded(store, library):
    library.write(WHO, "Kept page.", "Old advice.")
    ingest(store, library)
    library.write(WHO, "Kept page.", "New advice.", "Extra page.")

    report, texts = ingest(store, library)

    assert (report.updated, report.chunks_embedded, report.chunks_reused) == ([WHO], 2, 1)
    assert texts == ["New advice.", "Extra page."]
    assert searchable(store) == ["Extra page.", "Kept page.", "New advice."]
    assert store.documents()[WHO].complete


def test_updating_one_document_leaves_the_others(store, library):
    library.write(WHO, "Old.")
    library.write(AHA, "Other.")
    ingest(store, library)
    library.write(WHO, "New.")

    report, _ = ingest(store, library)

    assert (report.updated, report.unchanged) == ([WHO], [AHA])
    assert searchable(store) == ["New.", "Other."]


def test_manifest_and_chunking_changes_are_applied_without_new_embeddings(store, library, monkeypatch):
    library.write(WHO, "Text.", "9 8 7 chart")
    ingest(store, library)

    library.register(WHO, organization="World Health Organization", exclude_pdf_pages=[3])
    report, texts = ingest(store, library)
    assert (report.updated, texts, searchable(store)) == ([WHO], [], ["Text."])
    assert store.search(embed("x"))[0].chunk.organization == "World Health Organization"

    monkeypatch.setattr(settings, "RAG_CHUNK_SIZE", 300)
    report, texts = ingest(store, library)
    assert (report.updated, texts) == ([WHO], [])


def test_failed_update_keeps_the_old_version_and_resumes(store, library):
    library.write(WHO, "Old one.", "Old two.")
    ingest(store, library)
    library.write(WHO, "New one.", "New two.", "New three.")

    report, _ = ingest(store, library, FakeEmbedder(fail_after=2))
    assert (report.failed, report.updated) == ({WHO: "quota used up"}, [])
    assert searchable(store) == ["Old one.", "Old two."]

    report, texts = ingest(store, library)
    assert (report.updated, texts) == ([WHO], ["New three."])
    assert searchable(store) == ["New one.", "New three.", "New two."]


def test_interruption_while_publishing_is_repaired(store, library, monkeypatch):
    library.write(WHO, "Old.")
    ingest(store, library)
    library.write(WHO, "New.")

    def interrupted(_ids):
        raise KeyboardInterrupt

    with monkeypatch.context() as patch:
        patch.setattr(store, "_delete", interrupted)
        with pytest.raises(KeyboardInterrupt):
            ingest(store, library)
    assert not store.documents()[WHO].complete

    report, texts = ingest(store, library)

    assert (report.updated, texts, searchable(store)) == ([WHO], [], ["New."])


def test_corrupted_replacement_keeps_the_old_version(store, library):
    library.write(WHO, "Good.")
    library.write(AHA, "Other.")
    ingest(store, library)
    (library.root / WHO).write_bytes(b"broken")

    report, _ = ingest(store, library)

    assert "cannot read PDF" in report.failed[WHO]
    assert report.unchanged == [AHA]
    assert searchable(store) == ["Good.", "Other."]


def test_change_after_registration_is_reported(store, library, caplog):
    library.write(WHO, "Text.", sha256="0" * 64)
    ingest(store, library)
    assert "has changed since it was registered" in caplog.text


# --- What may be in the index ---

def test_only_ready_documents_are_indexed_and_withdrawn_ones_are_removed(store, library):
    library.write(WHO, "Approved.")
    library.write(AHA, "Not approved.", status="needs_permission")
    report, _ = ingest(store, library)
    assert (report.not_ready, searchable(store)) == ([AHA], ["Approved."])

    library.register(WHO, status="excluded")
    report, _ = ingest(store, library)
    assert (report.removed, searchable(store)) == ([WHO], [])


def test_missing_file_is_kept_until_pruned(store, library):
    library.write(WHO, "Text.")
    ingest(store, library)
    (library.root / WHO).unlink()

    report, _ = ingest(store, library)
    assert (report.missing, searchable(store)) == ([WHO], ["Text."])

    report, _ = ingest(store, library, prune=True)
    assert (report.removed, searchable(store)) == ([WHO], [])


def test_withdrawn_document_is_removed_even_if_its_file_is_gone(store, library):
    library.write(WHO, "Text.")
    ingest(store, library)
    (library.root / WHO).unlink()
    library.register(WHO, status="excluded")

    report, _ = ingest(store, library)

    assert (report.removed, searchable(store)) == ([WHO], [])


def test_renamed_file_moves_without_new_embeddings(store, library):
    library.write(WHO, "Text.")
    ingest(store, library)
    library.move(WHO, "WHO/2021/bp.pdf")

    report, texts = ingest(store, library)

    assert (report.added, report.removed, texts) == (["WHO/2021/bp.pdf"], [WHO], [])
    assert [item.chunk.source_path for item in store.search(embed("x"))] == ["WHO/2021/bp.pdf"]


@pytest.mark.parametrize("content", [None, "{broken", '{"documents": []}'])
def test_missing_or_broken_manifest_never_empties_the_index(store, library, content):
    library.write(WHO, "Text.")
    ingest(store, library)
    manifest = library.root / "manifest.json"
    if content is None:
        manifest.unlink()
    else:
        manifest.write_text(content)

    with pytest.raises(ManifestError):
        ingest(store, library)
    assert searchable(store) == ["Text."]


# --- The whole pipeline: failures and the report ---

def test_report_counts_pdfs_pages_chunks_and_embeddings(store, library):
    library.write(WHO, "One.", "Two.")
    library.write(AHA, "Three.")
    library.write("X/draft.pdf", "Draft.", status="needs_permission")

    for embedded, reused in ((3, 0), (0, 3)):
        report, _ = ingest(store, library)
        # A blank page follows every page. The unapproved file is found but not counted further.
        assert (report.pdfs_found, report.pages, report.chunks) == (3, 6, 3)
        assert (report.chunks_embedded, report.chunks_reused, report.chunks_not_embedded) == (embedded, reused, 0)
        assert store.searchable_count() == 3


def test_after_the_quota_runs_out_the_rest_is_counted_but_not_attempted(store, library):
    library.write(AHA, "One.", "Two.", "Three.")
    library.write(WHO, "Four.", "Five.")
    embedder = FakeEmbedder(fail_after=1)

    report, texts = ingest(store, library, embedder)

    assert texts == ["One."]
    assert report.failed[AHA] == "quota used up"
    assert "Not attempted" in report.failed[WHO]
    assert (report.chunks, report.chunks_embedded, report.chunks_not_embedded) == (5, 1, 4)
    assert store.searchable_count() == 0

    report, texts = ingest(store, library)
    assert texts == ["Two.", "Three.", "Four.", "Five."]
    assert (report.failed, store.searchable_count()) == ({}, 5)


@pytest.mark.parametrize("error", [EmbeddingError("text refused"), RuntimeError("disk trouble")])
def test_one_failing_document_does_not_stop_the_others(store, library, error):
    library.write(AHA, "Poison.")
    library.write(WHO, "Fine.")

    class Picky(FakeEmbedder):
        async def embed_chunks(self, chunks):
            if chunks[0].text == "Poison.":
                raise error
            async for item in super().embed_chunks(chunks):
                yield item

    report, _ = ingest(store, library, Picky())

    assert (report.failed, report.added) == ({AHA: str(error)}, [WHO])
    assert searchable(store) == ["Fine."]


def test_a_missing_key_keeps_everything_already_indexed(store, library):
    library.write(WHO, "Old.")
    ingest(store, library)
    library.write(WHO, "New.")

    # No embedder is passed, so the real one is created and finds no key.
    report = asyncio.run(ingest_documents(store, library.root))

    assert report.failed == {WHO: "GEMINI_API_KEY is not configured."}
    assert searchable(store) == ["Old."]
