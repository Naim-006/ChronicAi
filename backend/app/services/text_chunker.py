"""Splits loaded guideline PDFs into overlapping chunks. No embeddings or storage here."""
import logging
import re
import uuid
from bisect import bisect_left, bisect_right
from collections import Counter
from itertools import accumulate
from typing import Iterable, List, Optional, Tuple

from app.config import settings
from app.schemas.documents import DocumentPage, LoadedDocument, TextChunk

logger = logging.getLogger(__name__)

# Changing this changes every chunk id.
_ID_NAMESPACE = uuid.UUID("6f0c7f0e-3f0b-4c57-9d0e-6b1f5f2f7a10")

# A chunk may stop early, but not before this share of its size, to end on a good boundary.
_MIN_FILL = 0.7
# The overlap may be this much longer or shorter, for the same reason.
_OVERLAP_SLACK = 0.25

_NUMBERED_HEADING = re.compile(
    r"(?:\d+(?:\.\d+)*\.?|(?:Chapter|Section|Annex|Appendix|Guideline|Recommendation|Step)\s+\w+\s*[:.]?)\s+[A-Z]"
)
# Capitals, digits and bullets. Symbol fonts put their bullets in the private-use range.
_STARTS_BLOCK = re.compile(r"[A-Z0-9\u2022\u25cf\u25aa\ue000-\uf8ff\u2013*-]")
_SENTENCE_START = re.compile(r"(?<=[.!?])\s+(?=[A-Z])")
_WORD_START = re.compile(r"(?<=\s)(?=\S)")


def chunk_documents(
    documents: Iterable[LoadedDocument],
    chunk_size: Optional[int] = None,
    chunk_overlap: Optional[int] = None,
    include_unreviewed: bool = False,
) -> List[TextChunk]:
    """
    Chunk every document whose manifest status is 'ready'. The others have known text
    or permission problems, so they are logged and left out unless `include_unreviewed`.
    """
    chunks: List[TextChunk] = []
    for document in documents:
        if document.review_status != "ready" and not include_unreviewed:
            logger.warning(
                "Not chunking %s: manifest status is %s", document.source_path, document.review_status or "missing"
            )
            continue
        chunks.extend(chunk_document(document, chunk_size, chunk_overlap))
    return chunks


def chunk_document(
    document: LoadedDocument,
    chunk_size: Optional[int] = None,
    chunk_overlap: Optional[int] = None,
) -> List[TextChunk]:
    """Chunk one document. Sizes are in estimated tokens and default to the settings."""
    size = settings.RAG_CHUNK_SIZE if chunk_size is None else chunk_size
    overlap = settings.RAG_CHUNK_OVERLAP if chunk_overlap is None else chunk_overlap
    if size < 1:
        raise ValueError(f"chunk size must be at least 1, got {size}")
    if not 0 <= overlap <= size / 2:
        raise ValueError(f"chunk overlap must be between 0 and half the chunk size, got {overlap} for size {size}")

    chunks: List[TextChunk] = []
    seen: Counter = Counter()
    for pages in _page_runs(document):
        page_starts = list(accumulate((len(page.text) + 1 for page in pages[:-1]), initial=0))
        text = "\n".join(page.text for page in pages)
        for start, end in _spans(text, size, overlap):
            body = text[start:end]
            # Nothing to retrieve in blanks, rules or stray punctuation.
            if not any(char.isalnum() for char in body):
                continue
            # Identical passages in one file are told apart by how often they occurred before.
            chunk_id = uuid.uuid5(_ID_NAMESPACE, f"{document.source_path}\n{seen[body]}\n{body}")
            seen[body] += 1
            chunks.append(
                TextChunk(
                    chunk_id=str(chunk_id),
                    chunk_index=len(chunks),
                    text=body,
                    token_count=estimate_tokens(body),
                    page_number=pages[bisect_right(page_starts, start) - 1].page_number,
                    page_end=pages[bisect_right(page_starts, end - 1) - 1].page_number,
                    filename=document.filename,
                    source_path=document.source_path,
                    organization=document.organization,
                )
            )
    if not chunks:
        logger.warning("No chunks produced from %s", document.source_path)
    return chunks


def estimate_tokens(text: str) -> int:
    """
    Estimate without calling Gemini: five letters or spaces per token, and one token for
    each digit, symbol or non-Latin letter. English prose comes to about 4 characters per token.
    """
    return -(-sum(map(_cost, text)) // 5)


def _cost(char: str) -> int:
    """Estimated size of one character, in fifths of a token."""
    return 1 if char.isspace() or (char.isascii() and char.isalpha()) else 5


def _page_runs(document: LoadedDocument) -> List[List[DocumentPage]]:
    """Group consecutive pages. Text is never joined across a missing or excluded page."""
    runs: List[List[DocumentPage]] = []
    for page in document.pages:
        if page.page_number in document.excluded_pages or not page.text.strip():
            continue
        if runs and runs[-1][-1].page_number == page.page_number - 1:
            runs[-1].append(page)
        else:
            runs.append([page])
    return runs


def _spans(text: str, size: int, overlap: int) -> Iterable[Tuple[int, int]]:
    """Yield (start, end) of each chunk, without surrounding whitespace."""
    costs = list(accumulate(map(_cost, text), initial=0))
    boundaries = _boundaries(text)
    start = 0
    while start < len(text):
        # Furthest position that still fits, but always at least one character.
        limit = max(bisect_right(costs, costs[start] + size * 5) - 1, start + 1)
        if limit >= len(text):
            end = len(text)
        else:
            earliest = max(bisect_left(costs, costs[start] + size * 5 * _MIN_FILL), start + 1)
            end = _pick(boundaries, earliest, limit, limit)

        body = text[start:end]
        if body.strip():
            yield start + len(body) - len(body.lstrip()), start + len(body.rstrip())
        if end == len(text):
            return

        following = end
        if overlap:
            low, target, high = (
                bisect_left(costs, costs[end] - overlap * 5 * share)
                for share in (1 + _OVERLAP_SLACK, 1, 1 - _OVERLAP_SLACK)
            )
            following = _pick(boundaries, low, high, target)
        start = max(following, start + 1)


def _pick(boundaries: List[List[int]], low: int, high: int, target: int) -> int:
    """The best kind of boundary in [low, high], nearest to target; else target itself."""
    for positions in boundaries:
        found = positions[bisect_left(positions, low) : bisect_right(positions, high)]
        if found:
            return min(found, key=lambda position: abs(position - target))
    return target


def _boundaries(text: str) -> List[List[int]]:
    """
    Positions where text may be split, best kind first: sections, paragraphs, sentences, words.

    Extracted PDF text rarely has blank lines between paragraphs, so a paragraph is also
    taken to end at a line that finishes a sentence.
    """
    sections: List[int] = []
    paragraphs: List[int] = []
    lines = [match for match in re.finditer(r"[^\n]+", text) if match[0].strip()]
    previous_is_heading = False
    for index in range(1, len(lines)):
        line, previous = lines[index], lines[index - 1]
        following = lines[index + 1][0].strip() if index + 1 < len(lines) else ""
        after_blank = text.count("\n", previous.end(), line.start()) > 1
        after_stop = previous[0].rstrip().endswith((".", "!", "?"))
        is_heading = _is_heading(line[0].strip(), following, after_blank or after_stop)
        # Never split right after a heading: it belongs with the text below it.
        if not previous_is_heading:
            if is_heading:
                sections.append(line.start())
            elif after_blank or (after_stop and _STARTS_BLOCK.match(line[0].strip())):
                paragraphs.append(line.start())
        previous_is_heading = is_heading
    return [
        sections,
        paragraphs,
        [match.end() for match in _SENTENCE_START.finditer(text)],
        [match.start() for match in _WORD_START.finditer(text)],
    ]


def _is_heading(line: str, following: str, starts_block: bool) -> bool:
    if len(line) > 100 or line.endswith((".", ",", ";", "!", "?")):
        return False
    if _NUMBERED_HEADING.match(line):
        return True
    # Unnumbered: a short capitalised line between finished text and a new block.
    return starts_block and line[0].isupper() and bool(_STARTS_BLOCK.match(following))
