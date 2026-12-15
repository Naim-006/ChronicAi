"""Gemini embeddings. The real SDK runs against fake HTTP responses, so no key or network is needed."""
import asyncio
import json
import logging
import math

import httpx
import pytest

from app.config import settings
from app.schemas.documents import TextChunk
from app.services import embeddings
from app.services.embeddings import (
    EmbeddingConfigError,
    EmbeddingError,
    EmbeddingRateLimitError,
    GeminiEmbedder,
)

KEY = "unit-test-key"
DIMENSIONS = 768


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", KEY)
    monkeypatch.setattr(settings, "GEMINI_EMBEDDING_MODEL", "gemini-embedding-001")
    monkeypatch.setattr(settings, "EMBEDDING_DIMENSIONS", DIMENSIONS)
    monkeypatch.setattr(settings, "EMBEDDING_BATCH_SIZE", 20)


@pytest.fixture
def sleeps(monkeypatch):
    """Record the waits instead of waiting."""
    recorded = []

    async def sleep(seconds):
        recorded.append(seconds)

    monkeypatch.setattr(embeddings.asyncio, "sleep", sleep)
    return recorded


class FakeGemini(httpx.MockTransport):
    """Plays the scripted responses in order, then answers every request normally."""

    def __init__(self, *script):
        super().__init__(self.respond)
        self.script = list(script)
        self.requests = []

    def respond(self, request):
        self.requests.append(request)
        if self.script:
            step = self.script.pop(0)
            if isinstance(step, Exception):
                raise step
            return step
        return httpx.Response(200, json={"embeddings": [{"values": vector(i["content"])} for i in self.items(-1)]})

    def items(self, index):
        return json.loads(self.requests[index].content)["requests"]


def vector(content):
    """A vector that identifies its text, and like the real ones is not unit length."""
    return [3.0, float(len(content["parts"][0]["text"]))] + [0.0] * (DIMENSIONS - 2)


def unit(text):
    length = math.hypot(3, len(text))
    return pytest.approx([3 / length, len(text) / length] + [0.0] * (DIMENSIONS - 2))


def api_error(code, status, *details):
    return httpx.Response(code, json={"error": {"code": code, "status": status, "message": "why", "details": details}})


def rate_limited(delay=None, quota="EmbedContentRequestsPerMinutePerProjectPerModel"):
    details = [{"@type": "type.googleapis.com/google.rpc.QuotaFailure", "violations": [{"quotaId": quota}]}]
    if delay:
        details.append({"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": delay})
    return api_error(429, "RESOURCE_EXHAUSTED", *details)


def make_chunks(*texts, token_count=10):
    return [
        TextChunk(
            chunk_id=f"id-{index}", chunk_index=index, text=text, token_count=token_count, page_number=index + 1,
            page_end=index + 1, filename="guide.pdf", source_path="WHO/guide.pdf", organization="WHO",
        )
        for index, text in enumerate(texts)
    ]


def embed_chunks(gemini, chunks, **options):
    async def run():
        async with GeminiEmbedder(transport=gemini, **options) as embedder:
            return [item async for item in embedder.embed_chunks(chunks)]

    return asyncio.run(run())


def embed_query(gemini, text="query", **options):
    async def run():
        async with GeminiEmbedder(transport=gemini, **options) as embedder:
            return await embedder.embed_query(text)

    return asyncio.run(run())


# --- Requests and results ---

def test_chunks_are_embedded_as_documents_and_keep_their_metadata():
    gemini = FakeGemini()
    chunks = make_chunks("a", "bbbb")

    results = embed_chunks(gemini, chunks)

    assert [item.chunk for item in results] == chunks
    assert [item.embedding for item in results] == [unit("a"), unit("bbbb")]
    assert {item.embedding_model for item in results} == {"gemini-embedding-001"}
    for item in gemini.items(0):
        assert item["taskType"] == "RETRIEVAL_DOCUMENT"
        assert item["outputDimensionality"] == DIMENSIONS


def test_query_uses_the_query_task_and_the_same_dimensions():
    gemini = FakeGemini()

    assert embed_query(gemini, "When to stop metformin?") == unit("When to stop metformin?")
    [item] = gemini.items(0)
    assert item["taskType"] == "RETRIEVAL_QUERY"
    assert item["outputDimensionality"] == DIMENSIONS


def test_vectors_are_unit_length():
    assert math.hypot(*embed_query(FakeGemini())) == pytest.approx(1)


def test_chunks_are_sent_in_batches_in_order():
    gemini = FakeGemini()
    chunks = make_chunks(*("x" * n for n in range(1, 6)))

    results = embed_chunks(gemini, chunks, batch_size=2)

    assert [len(gemini.items(i)) for i in range(len(gemini.requests))] == [2, 2, 1]
    assert [item.embedding for item in results] == [unit(chunk.text) for chunk in chunks]


def test_no_chunks_make_no_request():
    gemini = FakeGemini()
    assert embed_chunks(gemini, []) == []
    assert gemini.requests == []


def test_finished_batches_survive_a_later_failure(sleeps):
    ok = httpx.Response(200, json={"embeddings": [{"values": vector({"parts": [{"text": "a"}]})}]})
    gemini = FakeGemini(ok, api_error(400, "INVALID_ARGUMENT"))
    saved = []

    async def run():
        async with GeminiEmbedder(transport=gemini, batch_size=1) as embedder:
            async for item in embedder.embed_chunks(make_chunks("a", "b")):
                saved.append(item.chunk.text)

    with pytest.raises(EmbeddingError):
        asyncio.run(run())
    assert saved == ["a"]


# --- The API key ---

def test_key_comes_from_settings_and_travels_only_in_a_header(monkeypatch):
    monkeypatch.setenv("GOOGLE_API_KEY", "some-other-key")
    gemini = FakeGemini()

    embed_query(gemini)

    [request] = gemini.requests
    assert request.headers["x-goog-api-key"] == KEY
    assert KEY not in str(request.url)


def test_key_never_appears_in_errors_or_logs(sleeps, caplog):
    caplog.set_level(logging.DEBUG)
    with pytest.raises(EmbeddingError) as caught:
        embed_query(FakeGemini(*[api_error(503, "UNAVAILABLE") for _ in range(3)]))
    assert "Retrying" in caplog.text
    assert KEY not in caplog.text + str(caught.value) + repr(caught.value.__cause__)


def test_missing_key_is_reported_even_if_another_google_key_exists(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setenv("GOOGLE_API_KEY", "some-other-key")
    with pytest.raises(EmbeddingConfigError, match="GEMINI_API_KEY is not configured"):
        GeminiEmbedder()


# --- Retries ---

@pytest.mark.parametrize(
    "failure",
    [
        api_error(500, "INTERNAL"),
        api_error(503, "UNAVAILABLE"),
        httpx.Response(502, text="<html>bad gateway</html>"),
        rate_limited(),
        httpx.ConnectError("down"),
        httpx.ReadTimeout("slow"),
    ],
)
def test_temporary_failures_are_retried(failure, sleeps):
    gemini = FakeGemini(failure)

    assert embed_query(gemini, "q") == unit("q")
    assert len(gemini.requests) == 2
    assert len(sleeps) == 1


def test_waits_as_long_as_gemini_asks(sleeps):
    embed_chunks(FakeGemini(rate_limited("34.5s")), make_chunks("a"))

    assert 34.5 <= sleeps[0] <= 35.5


def test_backoff_grows_and_gives_up(sleeps):
    gemini = FakeGemini(*[rate_limited() for _ in range(10)])

    with pytest.raises(EmbeddingRateLimitError, match="Current Gemini quota"):
        embed_chunks(gemini, make_chunks("a"))

    assert len(gemini.requests) == 6
    for attempt, delay in enumerate(sleeps, 1):
        assert 2**attempt / 2 <= delay <= 2**attempt


def test_queries_do_not_keep_a_person_waiting(sleeps):
    gemini = FakeGemini(rate_limited("30s"))

    with pytest.raises(EmbeddingRateLimitError):
        embed_query(gemini)
    assert (len(gemini.requests), sleeps) == (1, [])


def test_daily_quota_is_not_retried(sleeps):
    gemini = FakeGemini(rate_limited("2s", quota="EmbedContentRequestsPerDayPerProjectPerModel-FreeTier"))

    with pytest.raises(EmbeddingRateLimitError, match="Daily"):
        embed_chunks(gemini, make_chunks("a"))
    assert (len(gemini.requests), sleeps) == (1, [])


@pytest.mark.parametrize(
    "response, error, message",
    [
        (api_error(400, "INVALID_ARGUMENT", {"reason": "API_KEY_INVALID"}), EmbeddingConfigError, "rejected"),
        (api_error(401, "UNAUTHENTICATED"), EmbeddingConfigError, "rejected"),
        (api_error(403, "PERMISSION_DENIED"), EmbeddingConfigError, "rejected"),
        (api_error(404, "NOT_FOUND"), EmbeddingConfigError, "not available to this Gemini account"),
        (api_error(400, "INVALID_ARGUMENT"), EmbeddingError, "request failed"),
    ],
)
def test_permanent_failures_are_not_retried(response, error, message, sleeps):
    gemini = FakeGemini(response)

    with pytest.raises(error, match=message):
        embed_query(gemini)
    assert (len(gemini.requests), sleeps) == (1, [])


# --- Bad input and bad output ---

@pytest.mark.parametrize(
    "found, message",
    [
        ([], "0 embeddings for 1 texts"),
        ([[1.0] * DIMENSIONS] * 2, "2 embeddings for 1 texts"),
        ([[1.0] * 3072], "3072 dimensions, expected 768"),
        ([[0.0] * DIMENSIONS], "unusable vector"),
    ],
)
def test_wrong_responses_are_rejected(found, message):
    response = httpx.Response(200, json={"embeddings": [{"values": values} for values in found]})

    with pytest.raises(EmbeddingError, match=message):
        embed_query(FakeGemini(response))


def test_unusable_input_is_rejected_before_any_request():
    gemini = FakeGemini()
    with pytest.raises(ValueError, match="empty query"):
        embed_query(gemini, "  \n")
    with pytest.raises(ValueError, match="is empty"):
        embed_chunks(gemini, make_chunks("fine", " "))
    with pytest.raises(ValueError, match="Lower RAG_CHUNK_SIZE"):
        embed_chunks(gemini, make_chunks("long", token_count=2049))
    assert gemini.requests == []


@pytest.mark.parametrize("options", [{"model": "gemini-embedding-2"}, {"batch_size": 0}, {"batch_size": 101}])
def test_unsupported_settings_are_rejected(options):
    with pytest.raises(EmbeddingConfigError):
        GeminiEmbedder(**options)
