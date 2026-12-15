"""Chunk sizes, overlap, boundaries, metadata and ids."""
import json
import logging

import pymupdf
import pytest

from app.config import settings
from app.schemas.documents import DocumentPage, LoadedDocument
from app.services import text_chunker
from app.services.document_loader import load_documents
from app.services.text_chunker import chunk_document, chunk_documents, estimate_tokens


def prose(sentences, tag="alpha"):
    """Sentences that are all different, wrapped over lines as PDF text is."""
    return "\n".join(
        f"Sentence {number} about {tag} explains how patients should be\nreviewed by the clinic every month."
        for number in range(sentences)
    )


def make_document(*pages, source_path="WHO/guide.pdf", status="ready", excluded=()):
    """Pages are strings, numbered from 1. An empty string is a page the loader left out."""
    common = {
        "filename": source_path.split("/")[-1],
        "source_path": source_path,
        "organization": "World Health Organization",
    }
    return LoadedDocument(
        **common,
        review_status=status,
        page_count=len(pages),
        pages=[DocumentPage(text=text, page_number=n, **common) for n, text in enumerate(pages, 1) if text],
        excluded_pages=list(excluded),
    )


def overlap_between(first, second):
    """The longest text that ends one chunk and starts the next."""
    for length in range(min(len(first), len(second)), 0, -1):
        if first.endswith(second[:length]):
            return second[:length]
    return ""


def test_default_chunks_are_about_600_tokens_with_about_100_overlap():
    chunks = chunk_document(make_document(*(prose(40, f"page{n}") for n in range(6))))

    assert len(chunks) > 5
    assert all(420 <= chunk.token_count <= 600 for chunk in chunks[:-1])
    assert 0 < chunks[-1].token_count <= 600
    for first, second in zip(chunks, chunks[1:]):
        assert 70 <= estimate_tokens(overlap_between(first.text, second.text)) <= 130


@pytest.mark.parametrize("size, overlap", [(50, 10), (200, 0), (300, 150), (1000, 200)])
def test_size_and_overlap_are_configurable(size, overlap):
    chunks = chunk_document(make_document(prose(120)), size, overlap)

    assert all(size * 0.65 <= chunk.token_count <= size for chunk in chunks[:-1])
    for first, second in zip(chunks, chunks[1:]):
        shared = estimate_tokens(overlap_between(first.text, second.text))
        assert overlap * 0.6 <= shared <= overlap * 1.4


def test_settings_supply_the_defaults(monkeypatch):
    document = make_document(prose(60))
    monkeypatch.setattr(settings, "RAG_CHUNK_SIZE", 120)
    monkeypatch.setattr(settings, "RAG_CHUNK_OVERLAP", 20)

    assert chunk_document(document) == chunk_document(document, 120, 20)


@pytest.mark.parametrize("size, overlap", [(0, 0), (-5, 0), (100, -1), (100, 51), (100, 100)])
def test_invalid_sizes_are_rejected(size, overlap):
    with pytest.raises(ValueError):
        chunk_document(make_document("text"), size, overlap)


def test_no_text_is_lost():
    document = make_document(prose(50, "one"), prose(50, "two"))
    text = "\n".join(page.text for page in document.pages)

    position = 0
    for chunk in chunk_document(document, 150, 30):
        start = text.index(chunk.text)
        assert not text[position:start].strip()
        position = start + len(chunk.text)
    assert position == len(text)


def test_text_without_any_boundary_is_still_split():
    chunks = chunk_document(make_document("x" * 5000), 100, 20)

    assert len(chunks) > 5
    assert all(chunk.token_count <= 100 for chunk in chunks)


def test_digits_and_symbols_count_as_whole_tokens():
    assert estimate_tokens("") == 0
    assert estimate_tokens("blood pressure target") == 5
    assert estimate_tokens("\u2265130/80") == 7


def test_chunks_end_at_sentences():
    chunks = chunk_document(make_document(prose(100)), 200, 40)

    assert all(chunk.text.endswith(".") and chunk.text.startswith("Sentence") for chunk in chunks)


@pytest.mark.parametrize("heading", ["3.2 Choice of medicine", "Blood glucose management protocol"])
def test_chunk_breaks_before_a_heading_and_keeps_it_with_its_text(heading):
    before, after = prose(20, "before"), prose(20, "after")
    size = int(estimate_tokens(before) * 1.2)

    first, second, *_ = chunk_document(make_document(f"{before}\n{heading}\n{after}"), size, 0)

    assert first.text == before
    assert second.text.startswith(f"{heading}\nSentence 0 about after")


def test_metadata_is_preserved_with_the_page_range():
    chunks = chunk_document(make_document(prose(6, "one"), prose(6, "two"), prose(60, "three")), 400, 50)

    for index, chunk in enumerate(chunks):
        assert chunk.chunk_index == index
        assert (chunk.filename, chunk.source_path) == ("guide.pdf", "WHO/guide.pdf")
        assert chunk.organization == "World Health Organization"
        for number, tag in ((1, "about one"), (2, "about two"), (3, "about three")):
            assert (tag in chunk.text) == (chunk.page_number <= number <= chunk.page_end)
    assert (chunks[0].page_number, chunks[0].page_end) == (1, 3)
    assert (chunks[-1].page_number, chunks[-1].page_end) == (3, 3)


def test_text_is_not_joined_across_missing_or_excluded_pages():
    document = make_document("First page.", "", "Third page.", "9 9 8 7 chart", "Fifth page.", excluded=[4])

    assert [(c.text, c.page_number, c.page_end) for c in chunk_document(document)] == [
        ("First page.", 1, 1),
        ("Third page.", 3, 3),
        ("Fifth page.", 5, 5),
    ]


def test_ids_are_unique_and_stable():
    repeated = make_document("Same text.", "", "Same text.", "", prose(40))
    chunks = chunk_document(repeated, 100, 20)
    ids = [chunk.chunk_id for chunk in chunks]

    assert len(set(ids)) == len(ids)
    assert ids == [chunk.chunk_id for chunk in chunk_document(repeated, 100, 20)]
    # Pinned: if this changes, everything already indexed would be duplicated.
    assert ids[0] == "e956e80e-38f7-57d9-bee7-cbae1e64f4cd"


def test_same_text_in_another_file_gets_another_id():
    [first], [second] = (chunk_document(make_document("Same text.", source_path=p)) for p in ("a/x.pdf", "b/x.pdf"))

    assert first.chunk_id != second.chunk_id


def test_editing_one_page_keeps_the_ids_of_the_others():
    before = chunk_document(make_document("Old intro.", "", prose(40)), 100, 20)
    after = chunk_document(make_document("New intro.", "", prose(40)), 100, 20)

    assert before[0].chunk_id != after[0].chunk_id
    assert [c.chunk_id for c in before[1:]] == [c.chunk_id for c in after[1:]]


@pytest.mark.parametrize("pages", [(), ("",), ("  \n \n ",), ("-----\n. . .",)])
def test_documents_without_usable_text_give_no_chunks(pages, caplog):
    with caplog.at_level(logging.WARNING, logger=text_chunker.__name__):
        assert chunk_document(make_document(*pages)) == []
    assert "No chunks produced from WHO/guide.pdf" in caplog.text


def test_no_documents_give_no_chunks():
    assert chunk_documents([]) == []


@pytest.mark.parametrize("status", ["excluded", "needs_manual_transcription", None])
def test_only_ready_documents_are_chunked(status, caplog):
    documents = [make_document("Held back.", status=status), make_document("Good.", source_path="AHA/ok.pdf")]

    with caplog.at_level(logging.WARNING, logger=text_chunker.__name__):
        assert [chunk.text for chunk in chunk_documents(documents)] == ["Good."]
    assert f"Not chunking WHO/guide.pdf: manifest status is {status or 'missing'}" in caplog.text
    assert len(chunk_documents(documents, include_unreviewed=True)) == 2


def test_works_with_the_document_loader(tmp_path):
    (tmp_path / "ISN").mkdir()
    with pymupdf.open() as pdf:
        for text in ("Check eGFR yearly.", "9 9 8 7", "Refer if eGFR is below 30."):
            pdf.new_page().insert_text((72, 72), text)
        pdf.save(tmp_path / "ISN" / "ckd.pdf")
    entry = {"file": "ISN/ckd.pdf", "organization": "KDIGO", "status": "ready", "exclude_pdf_pages": [2]}
    (tmp_path / "manifest.json").write_text(json.dumps({"documents": [entry]}), encoding="utf-8")

    chunks = chunk_documents(load_documents(tmp_path).documents)

    assert [(c.text, c.page_number, c.filename, c.organization) for c in chunks] == [
        ("Check eGFR yearly.", 1, "ckd.pdf", "KDIGO"),
        ("Refer if eGFR is below 30.", 3, "ckd.pdf", "KDIGO"),
    ]
