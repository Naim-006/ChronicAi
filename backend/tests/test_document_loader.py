"""PDF discovery, page extraction and handling of damaged files."""
import json
import logging

import pymupdf
import pytest
from pypdf import PageObject

from app.services import document_loader
from app.services.document_loader import load_documents


@pytest.fixture(autouse=True)
def capture_logs(caplog):
    caplog.set_level(logging.INFO, logger=document_loader.__name__)


def make_pdf(path, *pages, **save_options):
    """Write a PDF with one page per string; an empty string gives a blank page."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with pymupdf.open() as pdf:
        for text in pages:
            page = pdf.new_page()
            if text:
                page.insert_text((72, 72), text)
        pdf.save(path, **save_options)
    return path


def write_manifest(root, *documents):
    (root / "manifest.json").write_text(json.dumps({"documents": documents}), encoding="utf-8")


def test_valid_pdf_is_returned_page_by_page_with_metadata(tmp_path):
    make_pdf(tmp_path / "WHO" / "guide.pdf", "Target below 140/90", "Review monthly")

    result = load_documents(tmp_path)

    assert result.skipped == []
    [document] = result.documents
    assert (document.filename, document.source_path, document.page_count) == ("guide.pdf", "WHO/guide.pdf", 2)
    assert [page.model_dump() for page in document.pages] == [
        {
            "text": text,
            "page_number": number,
            "filename": "guide.pdf",
            "source_path": "WHO/guide.pdf",
            "organization": "WHO",
        }
        for number, text in ((1, "Target below 140/90"), (2, "Review monthly"))
    ]


def test_discovery_is_recursive_sorted_and_pdf_only(tmp_path):
    make_pdf(tmp_path / "WHO" / "2021" / "deep.pdf", "a")
    make_pdf(tmp_path / "AHA" / "UPPER.PDF", "b")
    make_pdf(tmp_path / "root.pdf", "c")
    (tmp_path / "notes.txt").write_text("not a pdf")
    (tmp_path / "folder.pdf").mkdir()

    documents = load_documents(tmp_path).documents

    assert {d.source_path: d.organization for d in documents} == {
        "AHA/UPPER.PDF": "AHA",
        "WHO/2021/deep.pdf": "WHO",
        "root.pdf": "Unknown",
    }
    assert documents == load_documents(tmp_path).documents


def test_manifest_supplies_organization_and_review_status(tmp_path):
    make_pdf(tmp_path / "ISN" / "ckd.pdf", "a")
    make_pdf(tmp_path / "ISN" / "new.pdf", "b")
    write_manifest(tmp_path, {"file": "ISN/ckd.pdf", "organization": "KDIGO", "status": "needs_symbol_cleanup"})

    registered, unregistered = load_documents(tmp_path).documents

    assert (registered.organization, registered.review_status) == ("KDIGO", "needs_symbol_cleanup")
    assert registered.pages[0].organization == "KDIGO"
    assert (unregistered.organization, unregistered.review_status) == ("ISN", None)


@pytest.mark.parametrize("content", ["{not json", "[]", '{"documents": [{"title": "no file key"}]}'])
def test_broken_manifest_falls_back_to_folder_names(tmp_path, caplog, content):
    make_pdf(tmp_path / "WHO" / "guide.pdf", "a")
    (tmp_path / "manifest.json").write_text(content)

    assert load_documents(tmp_path).documents[0].organization == "WHO"
    assert "Unreadable" in caplog.text


def test_empty_pages_are_recorded_and_page_numbers_do_not_shift(tmp_path, caplog):
    make_pdf(tmp_path / "WHO" / "gaps.pdf", "first", "", "third")

    [document] = load_documents(tmp_path).documents

    assert [page.page_number for page in document.pages] == [1, 3]
    assert document.empty_pages == [2]
    assert "No text on 1 of 3 pages in WHO/gaps.pdf: [2]" in caplog.text


def test_pdf_without_any_text_is_skipped(tmp_path, caplog):
    make_pdf(tmp_path / "WHO" / "scan.pdf", "", "")

    result = load_documents(tmp_path)

    assert result.documents == []
    assert "no extractable text (2 empty and 0 failed of 2 pages)" in result.skipped[0].reason
    assert "Skipped WHO/scan.pdf" in caplog.text


@pytest.mark.parametrize("content", [b"", b"this is not a pdf", b"%PDF-1.7\ngarbage\n%%EOF"])
def test_corrupted_pdf_is_skipped_and_the_rest_still_load(tmp_path, caplog, content):
    (tmp_path / "bad.pdf").write_bytes(content)
    make_pdf(tmp_path / "good.pdf", "still here")

    result = load_documents(tmp_path)

    assert [d.filename for d in result.documents] == ["good.pdf"]
    assert [s.source_path for s in result.skipped] == ["bad.pdf"]
    assert "cannot read PDF" in result.skipped[0].reason
    assert "Skipped bad.pdf" in caplog.text


def test_password_protected_pdf_is_skipped(tmp_path):
    make_pdf(
        tmp_path / "locked.pdf", "secret",
        encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw="owner", user_pw="user",
    )

    result = load_documents(tmp_path)

    assert result.documents == []
    assert "cannot read PDF" in result.skipped[0].reason


def test_one_failing_page_does_not_lose_the_document(tmp_path, caplog, monkeypatch):
    make_pdf(tmp_path / "WHO" / "guide.pdf", "first", "broken", "third")
    extract_text = PageObject.extract_text

    def flaky(self, *args, **kwargs):
        text = extract_text(self, *args, **kwargs)
        if "broken" in text:
            raise ValueError("bad content stream")
        return text

    monkeypatch.setattr(PageObject, "extract_text", flaky)

    [document] = load_documents(tmp_path).documents

    assert [page.page_number for page in document.pages] == [1, 3]
    assert document.failed_pages == [2]
    assert "Page 2 of WHO/guide.pdf failed: ValueError: bad content stream" in caplog.text


def test_glyph_names_become_clinical_symbols(tmp_path, monkeypatch):
    make_pdf(tmp_path / "guide.pdf", "x")
    raw = "LDL-C /greaterequal.old190 or /less.oldtab70, visits/plus.tab, and/or less"
    monkeypatch.setattr(PageObject, "extract_text", lambda self, **_: raw)

    [document] = load_documents(tmp_path).documents

    assert document.pages[0].text == "LDL-C \u2265190 or <70, visits+, and/or less"


def test_text_outside_the_visible_page_is_ignored(tmp_path):
    with pymupdf.open() as pdf:
        for visible, overflow in (("Page one.", "Page two."), ("Page two.", "Page one.")):
            page = pdf.new_page()
            page.insert_text((72, 72), visible)
            page.insert_text((72, page.rect.height + 100), overflow)
        pdf.save(tmp_path / "story.pdf")

    [document] = load_documents(tmp_path).documents

    assert [page.text for page in document.pages] == ["Page one.", "Page two."]


def test_missing_folder_is_an_error_not_an_empty_result(tmp_path):
    with pytest.raises(NotADirectoryError):
        load_documents(tmp_path / "missing")
