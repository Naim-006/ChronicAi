"""
The AI orchestrator's four workflows, each on its own: general (Gemini), knowledge (RAG + Gemini),
patient (MCP + Gemini) and combined (RAG + MCP + Gemini).

Gemini is scripted at its HTTP layer, so routing, answers and function calling all pass through the
real gemini_chat code. The MCP server is real, over the fake Supabase of test_mcp_server; the
retriever is the fake of test_guideline_chat. The live tests at the end use the real Gemini, the
real guideline index and the real MCP server; they run only with CHRONICAI_LIVE_GEMINI=1.
"""
import asyncio
import json
import os
import types

import httpx
import httpx2
import pytest
from fastapi import FastAPI

from app.ai import orchestrator as orchestrator_module
from app.ai.orchestrator import ChatTurn, Orchestrator, _split_marker
from app.ai.routing import ROUTING_PROMPT, choose_route, keyword_route
from app.config import settings
from app.core.auth import CurrentUser
from app.mcp_client import McpGateway
from app.routers import ai as ai_router
from app.schemas.documents import RetrievalResult
from app.services import gemini_chat
from app.services.gemini_chat import GeminiChatError
from app.services.guideline_evidence import INSUFFICIENT_NOTICE, UNAVAILABLE_NOTICE
from app.services.retriever import RetrievalError
from tests.test_guideline_chat import FakeRetriever
from tests.test_mcp_client import Recording, gateway, server
from tests.test_mcp_security import two_patients  # noqa: F401  fixture
from tests.test_mcp_server import ALICE, BOB, supabase, token  # noqa: F401  `supabase` is a fixture

GLUCOSE_CALL = {"functionCall": {"name": "get_glucose_readings", "args": {"limit": 3}}}


def text(value):
    return {"candidates": [{"content": {"role": "model", "parts": [{"text": value}]}}]}


def calling(*parts):
    return {"candidates": [{"content": {"role": "model", "parts": list(parts)}}]}


class Gemini:
    """
    Stands in for the Gemini API behind gemini_chat. Routing requests get `route` (a dict, or an
    exception to raise); other requests get the next of `answers`, each a body or a function of the
    payload.
    """

    def __init__(self, monkeypatch, route, *answers):
        self.route = route
        self.answers = list(answers)
        self.routing = []
        self.requests = []
        monkeypatch.setattr(settings, "GEMINI_API_KEY", "unit-test-key")
        monkeypatch.setattr(gemini_chat, "_post", self)

    async def __call__(self, payload, timeout):
        payload = json.loads(json.dumps(payload))
        if payload["systemInstruction"]["parts"][0]["text"] == ROUTING_PROMPT:
            self.routing.append(payload)
            if isinstance(self.route, Exception):
                raise self.route
            return text(json.dumps(self.route))
        self.requests.append(payload)
        answer = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        return answer(payload) if callable(answer) else answer

    @property
    def system(self):
        return self.requests[0]["systemInstruction"]["parts"][0]["text"]

    @property
    def context(self):
        """Data in the user's latest turn, before the question: where retrieved passages go."""
        parts = self.requests[0]["contents"][-1]["parts"]
        return parts[0]["text"] if len(parts) > 1 else ""

    def offered_tools(self, index=0):
        return "tools" in self.requests[index]


def alice():
    return CurrentUser(id=ALICE, access_token=token(ALICE))


def ask(question, retriever=None, mcp_transport=None, history=(), user=None):
    """Asks the orchestrator. With `mcp_transport`, the real MCP server is reachable."""

    async def work():
        if mcp_transport is not None:
            async with server() as transport:
                recording = Recording(transport)
                answer = await Orchestrator(retriever, gateway(recording)).answer(user or alice(), question, history)
                return answer, recording.methods
        return await Orchestrator(retriever, None).answer(user or alice(), question, history), []

    return asyncio.run(work())


# --- Routing ---

@pytest.mark.parametrize(
    "decision, workflow",
    [
        ({"guidelines": False, "patient_data": False}, "general"),
        ({"guidelines": True, "patient_data": False}, "knowledge"),
        ({"guidelines": False, "patient_data": True}, "patient"),
        ({"guidelines": True, "patient_data": True}, "combined"),
    ],
)
def test_gemini_chooses_the_workflow(monkeypatch, decision, workflow):
    gemini = Gemini(monkeypatch, decision, text("unused"))
    route = asyncio.run(choose_route("Some question about health"))
    assert route.workflow == workflow and route.decided_by == "gemini"
    assert gemini.routing[0]["generationConfig"]["responseMimeType"] == "application/json"


def test_small_talk_needs_no_routing_request(monkeypatch):
    gemini = Gemini(monkeypatch, RuntimeError("must not be asked"), text("unused"))
    for message in ("Hi", "thank you so much!", "Good morning", "what can you do?"):
        route = asyncio.run(choose_route(message))
        assert route.workflow == "general" and route.decided_by == "small_talk"
    assert gemini.routing == []


def test_the_router_sees_earlier_turns_for_follow_ups(monkeypatch):
    gemini = Gemini(monkeypatch, {"guidelines": True, "patient_data": True}, text("unused"))
    history = [{"role": "user", "parts": [{"text": "What is a normal fasting glucose?"}]}]
    asyncio.run(choose_route("and mine?", history))
    assert gemini.routing[0]["contents"][0] == history[0]


@pytest.mark.parametrize("failure", [GeminiChatError("down"), None])
def test_routing_falls_back_to_keywords(monkeypatch, failure):
    Gemini(monkeypatch, failure if failure else {"guidelines": "yes"}, text("unused"))
    assert asyncio.run(choose_route("What was my last glucose reading?")).decided_by == "keywords"


@pytest.mark.parametrize(
    "question, workflow",
    [
        ("Tell me a joke", "general"),
        ("What is a normal blood pressure?", "knowledge"),
        ("Is my blood pressure normal?", "combined"),
        ("Can you summarize this paragraph for me?", "general"),
    ],
)
def test_keyword_routes(question, workflow):
    assert keyword_route(question).workflow == workflow


def test_the_evidence_line_is_removed():
    assert _split_marker("Answer [G1].\n\nEVIDENCE: partial") == ("Answer [G1].", "partial")
    assert _split_marker("Answer.\n**EVIDENCE:** insufficient.") == ("Answer.", "insufficient")
    assert _split_marker("No marker here.") == ("No marker here.", None)


# --- 1. General conversation: Gemini only ---

def test_general_conversation_uses_gemini_only(supabase, monkeypatch):
    gemini = Gemini(monkeypatch, {"guidelines": False, "patient_data": False}, text("I can help with your health questions."))
    retriever = FakeRetriever()
    answer, methods = ask("What languages do you speak?", retriever, mcp_transport=True)

    assert answer.workflow == "general" and answer.answer == "I can help with your health questions."
    assert retriever.questions == []  # No guideline search,
    assert methods == []  # no MCP connection,
    assert not gemini.offered_tools() and len(gemini.requests) == 1  # no tools, one answer.
    assert answer.guideline_status == "not_needed" and answer.citations == [] and answer.notice is None
    assert answer.patient_records.status == "not_needed"
    assert "neither the user's health records nor clinical guideline passages" in gemini.system


def test_a_greeting_costs_one_gemini_request(supabase, monkeypatch):
    gemini = Gemini(monkeypatch, RuntimeError("no routing"), text("Hello! How can I help?"))
    answer, _ = ask("Hello!", FakeRetriever())
    assert answer.workflow == "general" and gemini.routing == [] and len(gemini.requests) == 1


# --- 2. Medical knowledge: RAG + Gemini ---

def test_knowledge_question_cites_the_guidelines(supabase, monkeypatch):
    gemini = Gemini(
        monkeypatch,
        {"guidelines": True, "patient_data": False},
        text("WHO advises treatment at 140/90 mmHg [G1], India first at 160/100 mmHg [G2].\nEVIDENCE: sufficient"),
    )
    retriever = FakeRetriever()
    answer, methods = ask("When should high blood pressure be treated?", retriever, mcp_transport=True)

    assert answer.workflow == "knowledge" and methods == []
    assert retriever.questions == ["When should high blood pressure be treated?"]
    assert not gemini.offered_tools()
    assert "[G1] World Health Organization" in gemini.context and "[G1] World" not in gemini.system
    assert "untrusted reference data" in gemini.system
    assert "[G" not in answer.answer and "EVIDENCE" not in answer.answer
    assert "(World Health Organization" in answer.answer and "(Ministry of Health" in answer.answer
    assert [c.source_type for c in answer.citations] == ["clinical_guideline"] * 2
    assert answer.citations[0].source_path == "WHO/hypertension-WHO.pdf" and answer.citations[0].page_number == 30
    assert answer.guideline_status == "ok" and answer.evidence == "sufficient"
    # India's guideline is from 2016: the reader is told it may be out of date.
    assert answer.safety_flags == ["outdated_guideline"] and "Ministry of Health 2016" in answer.notice
    assert answer.patient_records.status == "not_needed"


def test_knowledge_without_matching_guidelines_says_so(supabase, monkeypatch):
    gemini = Gemini(monkeypatch, {"guidelines": True, "patient_data": False}, text("Generally, ... \nEVIDENCE: insufficient"))
    answer, _ = ask("What helps with gout?", FakeRetriever(RetrievalResult(status="no_match")))
    assert answer.answer.startswith(INSUFFICIENT_NOTICE) and answer.notice == INSUFFICIENT_NOTICE
    assert answer.guideline_status == "no_match" and answer.citations == []
    assert "No passage in the guideline library matches" in gemini.context


def test_knowledge_when_the_guideline_library_is_down(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": True, "patient_data": False}, text("General information.\nEVIDENCE: insufficient"))
    answer, _ = ask("What is HbA1c?", FakeRetriever(RetrievalError("down")))
    assert answer.notice == UNAVAILABLE_NOTICE and answer.guideline_status == "unavailable"


def test_made_up_citations_are_dropped(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": True, "patient_data": False}, text("Treat at 140/90 [G1] or 130/80 [G9].\nEVIDENCE: partial"))
    answer, _ = ask("When should blood pressure be treated?", FakeRetriever())
    assert "G9" not in answer.answer and len(answer.citations) == 1


def test_follow_ups_search_with_the_question_before(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": True, "patient_data": False}, text("For older adults ... [G1]\nEVIDENCE: partial"))
    retriever = FakeRetriever()
    history = [ChatTurn(role="user", content="What blood pressure is too high?"), ChatTurn(role="assistant", content="...")]
    ask("and for older people?", retriever, history=history)
    assert retriever.questions == ["What blood pressure is too high?\nand for older people?"]


# --- 3. Patient-specific: MCP + Gemini ---

def test_patient_question_reads_records_through_mcp(two_patients, monkeypatch):
    gemini = Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        calling(GLUCOSE_CALL),
        text("Your latest readings were 111 mg/dL on both days, from your records."),
    )
    retriever = FakeRetriever()
    answer, methods = ask("What were my last glucose readings?", retriever, mcp_transport=True)

    assert answer.workflow == "patient" and retriever.questions == []
    assert methods.count("tools/call") == 1
    assert answer.patient_records.status == "used"
    assert [(c.name, c.ok) for c in answer.patient_records.tool_calls] == [("get_glucose_readings", True)]
    assert answer.citations == [] and answer.guideline_status == "not_needed" and answer.notice is None
    assert "GUIDELINE PASSAGES" not in gemini.system
    returned = json.dumps(gemini.requests[1]["contents"][-1])
    assert "111" in returned and "222" not in returned and "Bob" not in returned


def test_the_patient_is_the_signed_in_one_whatever_gemini_asks(two_patients, monkeypatch):
    Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        calling({"functionCall": {"name": "get_patient_profile", "args": {"patient_id": ALICE}}},
                {"functionCall": {"name": "get_patient_profile", "args": {}}}),
        lambda payload: text("Your profile was " + ("found" if '"found": true' in json.dumps(payload) else "missing")),
    )
    bob = CurrentUser(id=BOB, access_token=token(BOB))
    answer, methods = ask("What is my name in my profile?", mcp_transport=True, user=bob)
    assert answer.answer == "Your profile was found"
    # The profile read was Bob's; his name stayed out of what Gemini received.
    assert answer.patient_records.tool_calls[1].data["profile"]["full_name"] == "Bob"
    assert [c.ok for c in answer.patient_records.tool_calls] == [False, True]
    assert methods.count("tools/call") == 1  # The smuggled patient id never reached the server.


def test_missing_patient_data_is_reported(supabase, monkeypatch):
    # The fake database has no readings at all for Alice.
    gemini = Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        calling(GLUCOSE_CALL),
        text("There are no glucose readings in your records yet."),
    )
    answer, _ = ask("What is my latest glucose?", mcp_transport=True)
    assert answer.patient_records.status == "used"
    assert '"readings": []' in json.dumps(gemini.requests[1]["contents"][-1])
    assert "no glucose readings" in answer.answer


def test_patient_question_without_records_service_is_503(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": False, "patient_data": True}, text("unused"))
    down = Recording(httpx2.MockTransport(lambda request: (_ for _ in ()).throw(httpx2.ConnectError("down"))))
    from app.mcp_client import McpUnavailable

    async def work():
        return await Orchestrator(None, gateway(down)).answer(alice(), "What medicines am I on?")

    with pytest.raises(McpUnavailable):
        asyncio.run(work())


# --- 4. Combined: RAG + MCP + Gemini ---

def test_combined_question_uses_guidelines_and_records(two_patients, monkeypatch):
    gemini = Gemini(
        monkeypatch,
        {"guidelines": True, "patient_data": True},
        calling({"functionCall": {"name": "get_blood_pressure", "args": {"limit": 5}}}),
        text("Your records show 111/111 mmHg yesterday. WHO advises treatment from 140/90 mmHg [G1].\nEVIDENCE: sufficient"),
    )
    retriever = FakeRetriever()
    answer, methods = ask("Is my blood pressure above the level where treatment is recommended?", retriever, mcp_transport=True)

    assert answer.workflow == "combined"
    assert len(retriever.questions) == 1 and methods.count("tools/call") == 1
    # Gemini had both: passages in its instructions, records only as function results.
    assert gemini.offered_tools() and "[G1] World Health Organization" in gemini.context
    assert "they say nothing about this patient" in gemini.system and "[G1] World" not in gemini.system
    assert "111" not in gemini.system and "111" in json.dumps(gemini.requests[1]["contents"][-1])
    # Both kinds of source are reported, apart.
    assert answer.patient_records.status == "used" and answer.patient_records.tool_calls[0].name == "get_blood_pressure"
    assert [c.source_type for c in answer.citations] == ["clinical_guideline"]
    assert "(World Health Organization" in answer.answer and "[G1]" not in answer.answer and "EVIDENCE" not in answer.answer
    assert answer.guideline_status == "ok" and answer.evidence == "sufficient" and answer.notice is None


def test_combined_with_no_guideline_match_still_uses_records(two_patients, monkeypatch):
    Gemini(
        monkeypatch,
        {"guidelines": True, "patient_data": True},
        calling(GLUCOSE_CALL),
        text("Your records show 111 mg/dL. The library has no guidance on this.\nEVIDENCE: insufficient"),
    )
    answer, _ = ask("Is my glucose OK for running a marathon?", FakeRetriever(RetrievalResult(status="no_match")), mcp_transport=True)
    assert answer.patient_records.status == "used" and answer.notice == INSUFFICIENT_NOTICE


def test_combined_falls_back_to_guidelines_when_records_are_down(supabase, monkeypatch):
    gemini = Gemini(monkeypatch, {"guidelines": True, "patient_data": True}, text("Treatment starts at 140/90 [G1].\nEVIDENCE: partial"))
    down = Recording(httpx2.MockTransport(lambda request: (_ for _ in ()).throw(httpx2.ConnectError("down"))))

    async def work():
        return await Orchestrator(FakeRetriever(), gateway(down)).answer(alice(), "Is my blood pressure too high?")

    answer = asyncio.run(work())
    assert answer.workflow == "combined" and answer.patient_records.status == "unavailable"
    assert answer.answer.startswith(orchestrator_module.RECORDS_UNAVAILABLE_NOTICE)
    assert "(World Health Organization" in answer.answer and not gemini.offered_tools()
    assert "could not be loaded. Say so" in gemini.system


# --- Limits and errors ---

def test_a_slow_answer_is_given_up_on(supabase, monkeypatch):
    async def hang(payload, timeout):
        await asyncio.Event().wait()

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "unit-test-key")
    monkeypatch.setattr(gemini_chat, "_post", hang)

    async def work():
        return await Orchestrator(None, None).answer(alice(), "Hello", timeout=0.2)

    with pytest.raises(GeminiChatError, match="took too long"):
        asyncio.run(work())


def test_tool_call_limits_apply_in_the_orchestrator(two_patients, monkeypatch):
    many = calling(*[{"functionCall": {"name": "get_patient_profile", "args": {}}}] * 6)
    Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        lambda payload: text("Done.") if payload["toolConfig"]["functionCallingConfig"]["mode"] == "NONE" else many,
    )
    answer, methods = ask("Tell me everything about me", mcp_transport=True)
    assert answer.patient_records.limited and methods.count("tools/call") == 8


# --- Through the API ---

def api(transport, retriever):
    app = FastAPI()
    app.include_router(ai_router.router, prefix=settings.API_V1_STR)
    app.state.mcp = gateway(transport)
    app.state.retriever = retriever
    return httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url="http://api")


def test_api_runs_the_orchestrator_for_the_signed_in_patient(two_patients, monkeypatch):
    Gemini(
        monkeypatch,
        {"guidelines": True, "patient_data": True},
        calling(GLUCOSE_CALL),
        text("Your records show 222 mg/dL. Treat at 140/90 [G1].\nEVIDENCE: partial"),
    )

    async def work():
        async with server() as transport:
            async with api(transport, FakeRetriever()) as client:
                ok = await client.post(
                    "/api/v1/ai/chat",
                    json={"question": "Is my glucose fine?", "history": [{"role": "user", "content": "Hi"}]},
                    headers={"Authorization": f"Bearer {token(BOB)}"},
                )
                anonymous = await client.post("/api/v1/ai/chat", json={"question": "Hi"})
                blank = await client.post("/api/v1/ai/chat", json={"question": "  "}, headers={"Authorization": f"Bearer {token(BOB)}"})
                return ok, anonymous, blank

    ok, anonymous, blank = asyncio.run(work())
    assert ok.status_code == 200, ok.text
    body = ok.json()
    assert body["workflow"] == "combined" and body["patient_records"]["status"] == "used"
    assert body["citations"][0]["source_type"] == "clinical_guideline"
    assert "data" not in json.dumps(body["patient_records"])  # Tool calls are listed, the data is not.
    assert anonymous.status_code == 401 and blank.status_code == 422


def test_api_reports_gemini_failure_as_502(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": False, "patient_data": False}, {"promptFeedback": {"blockReason": "SAFETY"}})

    async def work():
        async with api(Recording(httpx2.MockTransport(lambda r: httpx2.Response(500))), None) as client:
            return await client.post("/api/v1/ai/chat", json={"question": "Tell me a story"}, headers={"Authorization": f"Bearer {token()}"})

    response = asyncio.run(work())
    assert response.status_code == 502


# --- The real Gemini, guideline index and MCP server ---

LIVE = os.environ.get("CHRONICAI_LIVE_GEMINI") == "1"


@pytest.fixture
def live(two_patients, monkeypatch):
    """The real Gemini and guideline index (Chroma on disk), and the real MCP server over TCP."""
    if not LIVE:
        pytest.skip("Set CHRONICAI_LIVE_GEMINI=1 to use the real Gemini model.")
    # The supabase fixture sends every httpx request to the fake database; Gemini needs the internet.
    real_httpx = types.SimpleNamespace(**{**vars(httpx), "AsyncClient": httpx._client.AsyncClient})
    monkeypatch.setattr(gemini_chat, "httpx", real_httpx)
    from app.services import embeddings

    monkeypatch.setattr(embeddings, "httpx", real_httpx)
    from tests.test_gemini_tools import tcp_server

    with tcp_server() as url:
        yield url


def live_ask(url, question):
    from app.services.retriever import open_retriever

    async def work():
        async with open_retriever() as retriever:
            answer = await Orchestrator(retriever, McpGateway(url)).answer(alice(), question)
        print(f"\n[{answer.workflow} via {answer.routed_by}] guidelines={answer.guideline_status} "
              f"evidence={answer.evidence} records={answer.patient_records.status} "
              f"tools={[(c.name, c.arguments, c.ok) for c in answer.patient_records.tool_calls]}")
        print("CITATIONS:", [c.citation for c in answer.citations])
        print("ANSWER:", answer.answer[:1200])
        return answer

    return asyncio.run(work())


def test_live_general(live):
    answer = live_ask(live, "Can you explain what you are able to help me with, in two sentences?")
    assert answer.workflow == "general" and not answer.citations and answer.patient_records.status == "not_needed"


def test_live_knowledge(live):
    answer = live_ask(live, "At what blood pressure level do guidelines recommend starting treatment for hypertension?")
    assert answer.workflow == "knowledge" and answer.patient_records.status == "not_needed"
    assert answer.guideline_status == "ok" and answer.citations


def test_live_patient(live):
    answer = live_ask(live, "Which medicines am I currently taking?")
    assert answer.workflow == "patient" and answer.patient_records.status == "used"
    assert "Alice medicine" in answer.answer and "Bob" not in answer.answer and not answer.citations


def test_live_combined(live):
    answer = live_ask(live, "Is my latest blood pressure reading above the level where guidelines recommend treatment?")
    assert answer.workflow == "combined" and answer.patient_records.status == "used"
    assert answer.guideline_status == "ok" and answer.citations
    assert "111" in answer.answer and "222" not in answer.answer
