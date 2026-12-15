"""Guideline retrieval. Real Chroma; a fake embedder that places text by its medical topic."""
import asyncio
import logging
import math

import httpx
import pytest

from app.config import settings
from app.schemas.documents import DocumentVersion, EmbeddedChunk, TextChunk
from app.services import retriever as retriever_module
from app.services.embeddings import EmbeddingConfigError, EmbeddingRateLimitError, GeminiEmbedder
from app.services.knowledge_store import KnowledgeStore
from app.services.retriever import GuidelineRetriever, RetrievalError, open_retriever

TOPICS = [
    ("diabetes", "metformin", "glucose", "insulin"),
    ("hypertension", "pressure", "amlodipine"),
    ("cholesterol", "statin", "ldl"),
    ("salt", "diet", "food"),
]
DIMENSIONS = len(TOPICS) + 1
GUIDELINES = [
    ("Metformin is the first medicine for type 2 diabetes.", "WHO/t2d.pdf", "WHO", 14),
    ("Check glucose before adding insulin. Limit sweet food.", "WHO/t2d.pdf", "WHO", 15),
    ("Start amlodipine for hypertension.", "AHA/bp.pdf", "AHA", 3),
    ("A statin lowers LDL cholesterol.", "ACC/lipids.pdf", "ACC", 7),
]


def embed(text):
    """One axis per topic, and one for text about none of them."""
    words = text.lower()
    vector = [float(sum(word in words for word in topic)) for topic in TOPICS]
    vector.append(0.0 if any(vector) else 1.0)
    length = math.hypot(*vector)
    return [value / length for value in vector]


class FakeEmbedder:
    def __init__(self, error=None):
        self.questions = []
        self.error = error

    async def embed_query(self, text):
        self.questions.append(text)
        if self.error:
            raise self.error
        return embed(text)


@pytest.fixture(autouse=True)
def configured(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "EMBEDDING_DIMENSIONS", DIMENSIONS)
    monkeypatch.setattr(settings, "GEMINI_EMBEDDING_MODEL", "gemini-embedding-001")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "CHROMA_PATH", str(tmp_path / "chroma"))
    monkeypatch.setattr(settings, "RAG_TOP_K", 5)
    monkeypatch.setattr(settings, "RAG_MIN_SIMILARITY", 0.5)


def fill(store):
    for number, (text, source_path, organization, page) in enumerate(GUIDELINES):
        chunk = TextChunk(
            chunk_id=f"chunk-{number}", chunk_index=0, text=text, token_count=10, page_number=page, page_end=page,
            filename=source_path.split("/")[1], source_path=source_path, organization=organization,
        )
        # stage/publish replaces a whole document, so chunks of one file are added directly.
        store._upsert(
            [EmbeddedChunk(chunk=chunk, embedding=embed(text), embedding_model="gemini-embedding-001")],
            DocumentVersion(document_hash=source_path, signature="s", page_count=20, chunk_count=1),
            active=True,
        )


@pytest.fixture
def empty_store():
    with KnowledgeStore() as store:
        yield store


@pytest.fixture
def store(empty_store):
    fill(empty_store)
    return empty_store


def retrieve(store, question, embedder=None, **options):
    return asyncio.run(GuidelineRetriever(store, embedder or FakeEmbedder()).retrieve(question, **options))


def texts(found):
    return [item.chunk.text for item in found.results]


# --- Relevant questions ---

@pytest.mark.parametrize(
    "question, expected",
    [
        ("Is metformin right for my diabetes?", GUIDELINES[0]),
        ("Which tablet helps with high blood pressure?", GUIDELINES[2]),
        ("Do I need a statin?", GUIDELINES[3]),
    ],
)
def test_relevant_question_returns_text_source_page_and_metadata(store, question, expected):
    found = retrieve(store, question)

    assert found.status == "ok"
    best = found.results[0]
    chunk = best.chunk
    assert (chunk.text, chunk.source_path, chunk.organization, chunk.page_number) == expected
    assert chunk.filename == expected[1].split("/")[1]
    assert best.similarity > 0.9


def test_results_are_ordered_and_irrelevant_ones_left_out(store):
    found = retrieve(store, "diabetes")

    # The second diabetes chunk is partly about food, so it matches less well.
    assert texts(found) == [GUIDELINES[0][0], GUIDELINES[1][0]]
    assert found.results[0].similarity > found.results[1].similarity >= 0.5


def test_top_k_comes_from_the_settings_or_the_call(store, monkeypatch):
    assert len(retrieve(store, "diabetes", min_similarity=-1).results) == len(GUIDELINES)
    assert len(retrieve(store, "diabetes", min_similarity=-1, top_k=3).results) == 3
    monkeypatch.setattr(settings, "RAG_TOP_K", 1)
    assert len(retrieve(store, "diabetes").results) == 1


def test_default_top_k_is_five():
    assert type(settings).model_fields["RAG_TOP_K"].default == 5


def test_cutoff_comes_from_the_settings_or_the_call(store, monkeypatch):
    assert len(retrieve(store, "diabetes", min_similarity=0.99).results) == 1
    monkeypatch.setattr(settings, "RAG_MIN_SIMILARITY", 0.99)
    assert len(retrieve(store, "diabetes").results) == 1


def test_results_can_be_limited_to_one_organization(store):
    assert texts(retrieve(store, "diabetes and blood pressure", organization="AHA")) == [GUIDELINES[2][0]]


# --- Unrelated questions and empty results ---

@pytest.mark.parametrize("question", ["Who won the world cup?", "How do I reset my password?"])
def test_unrelated_question_has_no_match(store, question):
    found = retrieve(store, question)
    assert (found.status, found.results) == ("no_match", [])


def test_empty_index_is_not_reported_as_no_match(empty_store, caplog):
    embedder = FakeEmbedder()

    found = retrieve(empty_store, "diabetes", embedder)

    assert (found.status, found.results) == ("empty_index", [])
    assert embedder.questions == []
    assert "index is empty" in caplog.text


def test_chunks_that_are_not_published_do_not_count(empty_store):
    chunk = TextChunk(
        chunk_id="draft", chunk_index=0, text="Draft about diabetes.", token_count=5, page_number=1, page_end=1,
        filename="x.pdf", source_path="x.pdf", organization="X",
    )
    item = EmbeddedChunk(chunk=chunk, embedding=embed(chunk.text), embedding_model="gemini-embedding-001")
    empty_store.stage([item], DocumentVersion(document_hash="h", signature="s", page_count=1, chunk_count=1))

    assert retrieve(empty_store, "diabetes").status == "empty_index"


# --- Failures ---

@pytest.mark.parametrize("error", [EmbeddingRateLimitError("quota detail"), EmbeddingConfigError("key detail")])
def test_gemini_failure_is_an_error_not_an_empty_result(store, error):
    with pytest.raises(RetrievalError) as caught:
        retrieve(store, "diabetes", FakeEmbedder(error))
    assert str(caught.value) == "Guideline search is temporarily unavailable."
    assert caught.value.__cause__ is error


@pytest.mark.parametrize("method", ["is_empty", "search"])
def test_database_failure_is_an_error_not_an_empty_result(store, monkeypatch, method):
    def broken(*_args):
        raise RuntimeError("disk detail")

    monkeypatch.setattr(store, method, broken)
    with pytest.raises(RetrievalError) as caught:
        retrieve(store, "diabetes")
    assert "disk detail" not in str(caught.value)


def test_a_closed_database_is_reported():
    store = KnowledgeStore()
    fill(store)
    store.close()
    with pytest.raises(RetrievalError):
        retrieve(store, "diabetes")


@pytest.mark.parametrize(
    "question, options",
    [
        ("", {}),
        (" \n", {}),
        ("x" * 20000, {}),
        ("ok", {"top_k": 0}),
        ("ok", {"top_k": 21}),
        ("ok", {"min_similarity": 1.5}),
    ],
)
def test_unusable_arguments_are_rejected_before_calling_gemini(store, question, options):
    embedder = FakeEmbedder()
    with pytest.raises(ValueError):
        retrieve(store, question, embedder, **options)
    assert embedder.questions == []


# --- Privacy ---

def test_the_question_never_reaches_logs_or_errors(store, monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    question = "Rahima Khatun, 54, has diabetes"

    retrieve(store, question)
    with pytest.raises(RetrievalError) as gemini:
        retrieve(store, question, FakeEmbedder(EmbeddingRateLimitError("quota")))
    monkeypatch.setattr(store, "search", lambda *_: 1 / 0)
    with pytest.raises(RetrievalError) as database:
        retrieve(store, question)

    assert "database search failed" in caplog.text
    assert "Rahima" not in caplog.text + str(gemini.value) + str(database.value)


def test_results_carry_only_guideline_fields(store):
    [item] = retrieve(store, "diabetes", top_k=1).results
    assert set(item.model_dump()) == {"chunk", "similarity"}
    assert set(item.chunk.model_dump()) == {
        "chunk_id", "chunk_index", "text", "token_count", "page_number", "page_end", "filename", "source_path",
        "organization",
    }


# --- With the real embedding module ---

def test_works_with_the_gemini_module_and_sends_only_the_question(store, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "unit-test-key")
    requests = []

    def gemini(request):
        requests.append(request.content.decode())
        return httpx.Response(200, json={"embeddings": [{"values": [5 * v for v in embed("diabetes")]}]})

    async def run():
        async with GeminiEmbedder(transport=httpx.MockTransport(gemini)) as embedder:
            return await GuidelineRetriever(store, embedder).retrieve("What helps with diabetes?")

    found = asyncio.run(run())

    assert found.results[0].chunk.text == GUIDELINES[0][0]
    [request] = requests
    assert "What helps with diabetes?" in request and "RETRIEVAL_QUERY" in request
    assert "Metformin" not in request


def test_open_retriever_uses_the_settings_and_closes_the_database(monkeypatch):
    with KnowledgeStore() as store:
        fill(store)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "unit-test-key")
    opened = []

    class Recorded(KnowledgeStore):
        def __init__(self):
            super().__init__()
            opened.append(self)

    monkeypatch.setattr(retriever_module, "KnowledgeStore", Recorded)

    async def run():
        async with open_retriever() as retriever:
            retriever._embedder.embed_query = FakeEmbedder().embed_query
            return await retriever.retrieve("statin")

    assert asyncio.run(run()).results[0].chunk.organization == "ACC"
    with pytest.raises(Exception):
        opened[0].searchable_count()
