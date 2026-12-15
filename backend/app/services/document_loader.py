"""Loads the guideline PDFs into page-level text. No chunking, embeddings or storage here."""
import json
import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from pypdf import PageObject, PdfReader

from app.schemas.documents import (
    DocumentLoadResult,
    DocumentPage,
    LoadedDocument,
    SkippedDocument,
)

logger = logging.getLogger(__name__)
# pypdf logs a page-long font notice, as an error, for almost every page of some files.
# Real failures raise, and are logged below.
logging.getLogger("pypdf").setLevel(logging.CRITICAL)

DOCUMENTS_DIR = Path(__file__).resolve().parents[2] / "documents"
MANIFEST_NAME = "manifest.json"

# Some fonts make pypdf return the glyph's name instead of the symbol, so that
# "LDL-C \u2265190" comes out as "LDL-C /greaterequal.old190".
_GLYPHS = {
    "greaterequal": "\u2265",
    "lessequal": "\u2264",
    "greater": ">",
    "less": "<",
    "plusminus": "\u00b1",
    "plus": "+",
}
_GLYPH_NAME = re.compile(r"/(" + "|".join(_GLYPHS) + r")\.[a-z]+")


class DocumentLoadError(Exception):
    """The PDF cannot be used at all."""


class ManifestError(Exception):
    """manifest.json exists but cannot be read, or registers nothing."""


def load_documents(directory: Path = DOCUMENTS_DIR) -> DocumentLoadResult:
    """Load every PDF under `directory`. A bad file is logged and skipped, never fatal."""
    directory = Path(directory)
    if not directory.is_dir():
        raise NotADirectoryError(f"Documents folder not found: {directory}")

    try:
        manifest = read_manifest(directory)
    except ManifestError as exc:
        logger.error("%s Using folder names instead.", exc)
        manifest = {}
    result = DocumentLoadResult()
    for path in discover_pdfs(directory):
        source_path = path.relative_to(directory).as_posix()
        try:
            result.documents.append(load_pdf(path, directory, manifest.get(source_path)))
        except DocumentLoadError as exc:
            logger.warning("Skipped %s: %s", source_path, exc)
            result.skipped.append(SkippedDocument(source_path=source_path, reason=str(exc)))

    logger.info("Loaded %d PDFs, skipped %d", len(result.documents), len(result.skipped))
    return result


def discover_pdfs(directory: Path) -> List[Path]:
    return sorted(p for p in directory.rglob("*") if p.suffix.lower() == ".pdf" and p.is_file())


def load_pdf(path: Path, root: Path, entry: Optional[Dict[str, Any]] = None) -> LoadedDocument:
    """Extract one PDF. `entry` is its manifest record, if it has one."""
    entry = entry or {}
    relative = path.relative_to(root)
    source_path = relative.as_posix()
    # Unregistered files fall back to the name of their top-level folder.
    organization = entry.get("organization") or (
        relative.parts[0] if len(relative.parts) > 1 else "Unknown"
    )

    # pypdf raises many exception types on damaged files, hence the broad handlers.
    try:
        reader = PdfReader(path)
        page_count = len(reader.pages)
    except Exception as exc:
        raise DocumentLoadError(f"cannot read PDF ({type(exc).__name__}: {exc})") from exc

    pages: List[DocumentPage] = []
    empty_pages: List[int] = []
    failed_pages: List[int] = []
    for number in range(1, page_count + 1):
        try:
            text = _clean(_visible_text(reader.pages[number - 1]))
        except Exception as exc:
            logger.warning("Page %d of %s failed: %s: %s", number, source_path, type(exc).__name__, exc)
            failed_pages.append(number)
            continue
        if not text:
            empty_pages.append(number)
            continue
        pages.append(
            DocumentPage(
                text=text,
                page_number=number,
                filename=path.name,
                source_path=source_path,
                organization=organization,
            )
        )

    if not pages:
        raise DocumentLoadError(
            f"no extractable text ({len(empty_pages)} empty and {len(failed_pages)} failed "
            f"of {page_count} pages)"
        )
    if empty_pages:
        logger.warning("No text on %d of %d pages in %s: %s", len(empty_pages), page_count, source_path, empty_pages)

    return LoadedDocument(
        filename=path.name,
        source_path=source_path,
        organization=organization,
        review_status=entry.get("status"),
        page_count=page_count,
        pages=pages,
        empty_pages=empty_pages,
        failed_pages=failed_pages,
        excluded_pages=entry.get("exclude_pdf_pages", []),
    )


def _visible_text(page: PageObject) -> str:
    """
    The page's text without what lies outside its visible area. Some layout programs keep a
    whole multi-page story on every page, which would repeat text under the wrong page number.
    """
    box = page.cropbox
    margin = 2
    visible: List[str] = []
    hidden = False

    def visit(text: str, cm: List[float], tm: List[float], *_: Any) -> None:
        nonlocal hidden
        x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
        y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
        if (
            box.left - margin <= x <= box.right + margin
            and box.bottom - margin <= y <= box.top + margin
        ):
            visible.append(text)
        elif text.strip():
            hidden = True

    full = page.extract_text(visitor_text=visit)
    return "".join(visible) if hidden else full


def _clean(text: str) -> str:
    return _GLYPH_NAME.sub(lambda match: _GLYPHS[match[1]], text).strip()


def read_manifest(directory: Path) -> Dict[str, Dict[str, Any]]:
    """Manifest records by file path. Empty if there is no manifest."""
    path = directory / MANIFEST_NAME
    if not path.is_file():
        return {}
    try:
        return {doc["file"]: doc for doc in json.loads(path.read_text(encoding="utf-8"))["documents"]}
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise ManifestError(f"Unreadable {path} ({type(exc).__name__}: {exc}).") from exc
