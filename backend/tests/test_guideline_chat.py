"""Guideline evidence in the chat API. Supabase, Gemini and the retriever are fakes."""
import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai.routing import ROUTING_PROMPT
from app.config import settings
from app.core.auth import CurrentUser, get_current_user
from app.main import app
from app.routers.rag import get_retriever
from app.schemas.documents import RetrievalResult, RetrievedChunk, TextChunk
from app.services import gemini_chat, guideline_evidence
from app.services.guideline_evidence import (
    INSUFFICIENT_NOTICE,
    UNAVAILABLE_NOTICE,
    resolve_citations,
    search_text,
)
from app.services.retriever import RetrievalError

CONSULT = "/api/v1/copilot/consult"
SEARCH = "/api/v1/rag/guidelines/search"
WHO = "WHO/hypertension-WHO.pdf"
INDIA = "India/hypertension-indea.pdf"


def retrieved(source_path, organization, page, page_end, text):
    chunk = TextChunk(
        chunk_id=text, chunk_index=0, text=text, token_count=5, page_number=page, page_end=page_end,
        filename=source_path.split("/")[1], source_path=source_path, organization=organization,
    )
    return RetrievedChunk(chunk=chunk, similarity=0.8)


class FakeRetriever:
    def __init__(self, outcome=None):
        self.questions = []
        self.outcome = outcome or RetrievalResult(
            status="ok",
            results=[
                retrieved(WHO, "World Health Organization", 30, 31, "Treat at 140/90 mmHg."),
                retrieved(INDIA, "Ministry of Health", 12, 12, "Treat at 160/100 mmHg first."),
            ],
        )

    async def retrieve(self, question, top_k=None):
        self.questions.append(question)
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome


class Gemini:
    """Answers chat requests with `answer`, embedding requests with a vector, Supabase with a record."""

    def __init__(self):
        self.chat_requests = []
        self.routing_requests = []
        self.route = {"guidelines": True, "patient_data": False}
        self.failures = []
        self.answer = {
            "answer": "Treatment usually starts at 140/90 [G1].",
            "clinical_risk_tier": "moderate",
            "actionable_recommendations": ["Measure at home [G1]"],
            "questions_for_doctor": ["What is my target?"],
            "guideline_evidence": "sufficient",
        }

    def respond(self, request):
        url = str(request.url)
        if "embedContent" in url:
            return httpx.Response(200, json={"embedding": {"values": [0.1] * 768}})
        if json.loads(request.content)["systemInstruction"]["parts"][0]["text"] == ROUTING_PROMPT:
            # The orchestrator first asks which sources the message needs.
            self.routing_requests.append(request)
            return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(self.route)}]}}]})
        self.chat_requests.append(request)
        if self.failures:
            failure = self.failures.pop(0)
            if isinstance(failure, Exception):
                raise failure
            return failure
        text = self.answer if isinstance(self.answer, str) else json.dumps(self.answer)
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})

    @property
    def sent(self):
        return json.loads(self.chat_requests[-1].content)

    @property
    def prompt(self):
        return self.sent["systemInstruction"]["parts"][0]["text"]

    @property
    def passages(self):
        """The retrieved passages: data in the user's turn, never in the system instructions."""
        return self.sent["contents"][-1]["parts"][0]["text"]


@pytest.fixture
def gemini(monkeypatch):
    fake = Gemini()
    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(fake.respond), **kw))

    async def no_wait(_seconds):
        return None

    monkeypatch.setattr(gemini_chat.asyncio, "sleep", no_wait)
    return fake


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "unit-test-key")
    monkeypatch.setattr(settings, "GEMINI_MODEL", "gemini-flash-latest")
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://project.supabase.test")
    monkeypatch.setattr(settings, "EMBEDDING_DIMENSIONS", 768)
    manifest = {
        WHO: {"title": "Hypertension guideline", "year": 2021, "region": "Global"},
        INDIA: {"title": "Standard Treatment Guidelines", "year": 2016, "region": "IN"},
    }
    monkeypatch.setattr(guideline_evidence, "_manifest", lambda: manifest)
    yield
    app.dependency_overrides.clear()


def consult(retriever, query="When is high blood pressure treated with medicine?", **body):
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(id="patient", access_token="token")
    app.dependency_overrides[get_retriever] = lambda: retriever
    return TestClient(app).post(CONSULT, json={"query": query, **body})


def guideline_sources(body):
    return [item["title"] for item in body["grounded_sources"] if item["source_type"] == "clinical_guideline"]


def test_answer_cites_the_source_and_page_in_the_unchanged_response_format(gemini):
    response = consult(FakeRetriever())

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "answer", "clinical_risk_tier", "actionable_recommendations", "questions_for_doctor", "grounded_sources",
    }
    assert body["answer"] == "Treatment usually starts at 140/90 (World Health Organization 2021, PDF pp. 30\u201331)."
    assert body["actionable_recommendations"] == ["Measure at home (World Health Organization 2021, PDF pp. 30\u201331)"]
    # Retrieved but not cited, so India is not listed. A question about guidelines alone reads no
    # patient records (test_copilot_consult covers those).
    assert guideline_sources(body) == ["World Health Organization 2021, PDF pp. 30\u201331: Hypertension guideline"]
    assert all(item["source_type"] == "clinical_guideline" for item in body["grounded_sources"])


def test_gemini_receives_passages_metadata_and_rules(gemini):
    consult(FakeRetriever())

    assert "[G1] World Health Organization" in gemini.passages and "Treat at 140/90 mmHg." in gemini.passages
    assert "year 2016 (OLDER), region IN" in gemini.passages
    assert gemini.passages.startswith("<guideline_passages>") and "Treat at 140/90" not in gemini.prompt
    assert "If passages disagree" in gemini.prompt
    assert "Do not diagnose the user" in gemini.prompt
    # Patient data never goes into the prompt; it reaches Gemini only as MCP tool results.
    assert "You have NOT been given the user's health records" in gemini.prompt


def test_model_settings_and_chat_history_are_used(gemini):
    history = [{"role": "user", "content": "I have high pressure."}, {"role": "assistant", "content": "I see."}]
    retriever = FakeRetriever()

    consult(retriever, "And for older people?", recent_history=history)

    request = gemini.chat_requests[0]
    assert "/models/gemini-flash-latest:generateContent" in str(request.url)
    assert "unit-test-key" not in str(request.url)
    assert [(c["role"], c["parts"][-1]["text"]) for c in gemini.sent["contents"]] == [
        ("user", "I have high pressure."),
        ("model", "I see."),
        ("user", "And for older people?"),
    ]
    assert retriever.questions == ["I have high pressure.\nAnd for older people?"]


def test_invented_citations_are_removed_and_reported_as_insufficient(gemini):
    gemini.answer["answer"] = "Everyone needs this drug [G9]."
    gemini.answer["actionable_recommendations"] = []

    body = consult(FakeRetriever()).json()

    assert body["answer"] == f"{INSUFFICIENT_NOTICE}\n\nEveryone needs this drug."
    assert guideline_sources(body) == []


@pytest.mark.parametrize(
    "retriever, notice",
    [
        (FakeRetriever(RetrievalResult(status="no_match")), INSUFFICIENT_NOTICE),
        (FakeRetriever(RetrievalResult(status="empty_index")), UNAVAILABLE_NOTICE),
        (FakeRetriever(RetrievalError("down")), UNAVAILABLE_NOTICE),
        (None, UNAVAILABLE_NOTICE),
    ],
)
def test_missing_evidence_is_stated_and_the_chat_still_answers(gemini, retriever, notice):
    gemini.answer["guideline_evidence"] = "sufficient"  # It must not be believed.
    response = consult(retriever)

    assert response.status_code == 200
    assert response.json()["answer"].startswith(notice)
    assert "Do not state what any guideline recommends" in gemini.passages
    assert guideline_sources(response.json()) == []


def test_no_notice_when_no_guideline_is_needed(gemini):
    gemini.answer.update(answer="Hello!", actionable_recommendations=[], guideline_evidence="not_needed")
    assert consult(FakeRetriever(), "Hi").json()["answer"] == "Hello!"


def test_temporary_gemini_failure_is_retried(gemini):
    gemini.failures = [httpx.Response(503, text="busy"), httpx.ReadTimeout("slow")]
    assert consult(FakeRetriever()).status_code == 200
    assert len(gemini.chat_requests) == 3


def test_line_breaks_gemini_forgot_to_escape_are_accepted(gemini):
    gemini.answer = '{"answer": "Line one\nLine two [G1]", "guideline_evidence": "sufficient"}'
    assert consult(FakeRetriever()).json()["answer"].startswith("Line one\nLine two (World Health")


@pytest.mark.parametrize("answer", ["not json", "[]", '"text"'])
def test_unusable_gemini_answer_is_a_clear_error(gemini, answer):
    gemini.answer = answer
    response = consult(FakeRetriever())
    assert response.status_code == 502
    assert "did not return a usable answer" in response.json()["detail"]


def test_gemini_outage_is_a_clear_error_without_details(gemini):
    gemini.failures = [httpx.Response(429, text="internal quota detail")] * 3
    response = consult(FakeRetriever())
    assert response.status_code == 502
    assert response.json()["detail"] == "The AI service is temporarily unavailable. Please try again."


def test_gemini_that_never_answers_is_given_up_on(gemini, monkeypatch):
    async def hang(*_args):
        await asyncio.Event().wait()

    monkeypatch.setattr(gemini_chat, "_post", hang)
    monkeypatch.setattr(gemini_chat, "_TOTAL_TIMEOUT", 0.01)
    assert consult(FakeRetriever()).status_code == 502


# --- Choosing passages ---

def test_one_guideline_does_not_crowd_out_the_others():
    def item(source, similarity):
        return retrieved(source, "Org", 1, 1, "t").model_copy(update={"similarity": similarity})

    who = [item(WHO, 0.9 - i / 100) for i in range(6)]
    india = item(INDIA, 0.7)
    assert guideline_evidence._select([*who, india]) == [*who[:4], india]
    assert guideline_evidence._select(who) == who[:5]
    assert guideline_evidence._select([]) == []


# --- Tags and follow-ups ---

def test_tags_in_every_shape_are_resolved(gemini):
    passages = app_passages(FakeRetriever())
    text, cited = resolve_citations("A [G1, G2]. B (G2). C [G1; G7]. D [G8]. E [1] (see G-force).", passages)
    who, india = "World Health Organization 2021, PDF pp. 30\u201331", "Ministry of Health 2016, PDF p. 12"
    assert text == f"A ({who}; {india}). B ({india}). C ({who}). D. E [1] (see G-force)."
    assert [item.ref for item in cited] == ["G1", "G2"]


def app_passages(retriever):
    return [guideline_evidence._passage(n, item) for n, item in enumerate(retriever.outcome.results, 1)]


def test_only_short_questions_are_searched_with_the_one_before():
    long = "What is the recommended salt intake for adults with high blood pressure?"
    assert search_text(long, ["Earlier"]) == long
    assert search_text("And salt?", ["First", "Second"]) == "Second\nAnd salt?"
    assert search_text("And salt?", []) == "And salt?"


# --- The endpoint the website uses ---

def test_search_endpoint_returns_citable_passages():
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(id="patient")
    app.dependency_overrides[get_retriever] = lambda: FakeRetriever()
    body = TestClient(app).post(SEARCH, json={"question": "When to treat?"}).json()

    assert body["status"] == "ok"
    assert body["passages"][1]["citation"] == "Ministry of Health 2016, PDF p. 12"
    assert (body["passages"][0]["page_number"], body["passages"][0]["page_end"]) == (30, 31)


def test_search_endpoint_requires_sign_in():
    assert TestClient(app).post(SEARCH, json={"question": "x"}).status_code in (401, 403)


def test_api_starts_without_the_guideline_search(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    with TestClient(app) as client:
        assert client.get("/api/v1/health").status_code == 200
        assert app.state.retriever is None
