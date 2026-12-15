"""
The copilot chat endpoint (/api/v1/copilot/consult) answered by the AI orchestrator.

The request and response formats are the endpoint's own and must not change. Everything is real
except Gemini (scripted at its HTTP layer), the guideline retriever (the fake of
test_guideline_chat) and Supabase (the fake of test_mcp_server). The MCP server runs in memory.
"""
import asyncio
import json

import httpx
import httpx2
import pytest

from app.config import settings
from app.main import app
from app.routers.rag import get_retriever
from app.services.guideline_evidence import INSUFFICIENT_NOTICE
from app.schemas.documents import RetrievalResult
from tests.test_guideline_chat import FakeRetriever
from tests.test_mcp_client import gateway, server
from tests.test_mcp_security import two_patients  # noqa: F401  fixture
from tests.test_mcp_server import ALICE, BOB, supabase, token  # noqa: F401  `supabase` is a fixture
from tests.test_orchestrator import Gemini, calling, live, text  # noqa: F401  `live` is a fixture

CONSULT = "/api/v1/copilot/consult"
FORMAT = {"answer", "clinical_risk_tier", "actionable_recommendations", "questions_for_doctor", "grounded_sources"}
SOURCE_FORMAT = {"source_type", "title", "content_snippet", "similarity"}


def consult_json(**fields):
    body = {
        "answer": "Answer.", "clinical_risk_tier": "low", "actionable_recommendations": [],
        "questions_for_doctor": [], "guideline_evidence": "not_needed",
    }
    return json.dumps({**body, **fields})


def post(body, user=ALICE, retriever=None, mcp=True, headers=None):
    """Posts to the endpoint of the real app. Returns the response and the MCP methods sent."""

    async def work():
        app.dependency_overrides[get_retriever] = lambda: retriever
        try:
            async with server() as transport:
                app.state.mcp = gateway(transport) if mcp else None
                async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url="http://api") as client:
                    sent_headers = {"Authorization": f"Bearer {token(user)}"} if headers is None else headers
                    response = await client.post(CONSULT, json=body, headers=sent_headers)
                return response, transport.methods
        finally:
            app.dependency_overrides.clear()
            app.state.mcp = None

    return asyncio.run(work())


def check_format(body):
    assert set(body) == FORMAT
    assert body["clinical_risk_tier"] in ("low", "moderate", "high", "critical")
    assert all(set(source) == SOURCE_FORMAT for source in body["grounded_sources"])


# --- The four workflows ---

def test_general_conversation(two_patients, monkeypatch):
    gemini = Gemini(monkeypatch, {"guidelines": False, "patient_data": False}, text(consult_json(answer="I can help with that.")))
    retriever = FakeRetriever()
    response, methods = post({"query": "What can you do for me?"}, retriever=retriever)

    assert response.status_code == 200, response.text
    body = response.json()
    check_format(body)
    assert body["answer"] == "I can help with that." and body["grounded_sources"] == []
    assert retriever.questions == [] and "tools/call" not in methods and not gemini.offered_tools()
    assert gemini.requests[0]["generationConfig"]["responseMimeType"] == "application/json"
    # Every workflow must tell Gemini the keys of the response format.
    assert '"clinical_risk_tier"' in gemini.requests[0]["systemInstruction"]["parts"][0]["text"]


def test_medical_knowledge(two_patients, monkeypatch):
    gemini = Gemini(
        monkeypatch,
        {"guidelines": True, "patient_data": False},
        text(consult_json(
            answer="Treatment usually starts at 140/90 mmHg [G1].", clinical_risk_tier="low",
            actionable_recommendations=["Measure at home [G1]"], questions_for_doctor=["What is my target?"],
            guideline_evidence="sufficient",
        )),
    )
    response, methods = post({"query": "When is blood pressure treated?"}, retriever=FakeRetriever())

    body = response.json()
    check_format(body)
    assert "tools/call" not in methods
    assert '"clinical_risk_tier"' in gemini.system
    assert "(World Health Organization" in body["answer"] and "[G1]" not in body["answer"]
    assert body["actionable_recommendations"] == [body["actionable_recommendations"][0]] and "[G1]" not in body["actionable_recommendations"][0]
    assert [s["source_type"] for s in body["grounded_sources"]] == ["clinical_guideline"]
    assert body["questions_for_doctor"] == ["What is my target?"]


def test_patient_records_and_documents_through_mcp(two_patients, monkeypatch):
    gemini = Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        calling(
            {"functionCall": {"name": "search_patient_documents", "args": {"query": "lab report"}}},
            {"functionCall": {"name": "get_glucose_readings", "args": {"limit": 2}}},
        ),
        # Without JSON mode, Gemini may wrap its JSON in a code fence.
        text("```json\n" + consult_json(answer="Your lab report and readings show 111.", clinical_risk_tier="moderate") + "\n```"),
    )
    retriever = FakeRetriever()
    response, methods = post({"query": "What did my lab report say, and my latest glucose?"}, retriever=retriever)

    body = response.json()
    check_format(body)
    assert body["answer"] == "Your lab report and readings show 111." and body["clinical_risk_tier"] == "moderate"
    assert retriever.questions == [] and methods.count("tools/call") == 2
    assert '"clinical_risk_tier"' in gemini.requests[0]["systemInstruction"]["parts"][0]["text"]
    *documents, glucose = body["grounded_sources"]
    assert {"source_type": "patient_record", "title": "lab_report", "content_snippet": "Alice lab report: value 111...",
            "similarity": 0.8} in documents
    assert all(item["title"] == "lab_report" for item in documents)
    assert glucose["source_type"] == "patient_record" and glucose["title"] == "Your health records: glucose readings"
    assert "Bob" not in response.text and "222" not in json.dumps(gemini.requests)


def test_combined_question(two_patients, monkeypatch):
    gemini = Gemini(
        monkeypatch,
        {"guidelines": True, "patient_data": True},
        calling({"functionCall": {"name": "get_blood_pressure", "args": {"limit": 1}}}),
        text(consult_json(
            answer="Your records show 111/111 mmHg. WHO treats from 140/90 [G1].", clinical_risk_tier="moderate",
            actionable_recommendations=["Recheck at home [G1]"], questions_for_doctor=["Is my diastolic value a concern?"],
            guideline_evidence="sufficient",
        )),
    )
    retriever = FakeRetriever()
    response, methods = post({"query": "Is my blood pressure above the treatment threshold?"}, retriever=retriever)

    body = response.json()
    check_format(body)
    assert len(retriever.questions) == 1 and methods.count("tools/call") == 1
    assert [s["source_type"] for s in body["grounded_sources"]] == ["patient_record", "clinical_guideline"]
    assert body["grounded_sources"][1]["title"].startswith("World Health Organization 2021")
    assert "(World Health Organization" in body["answer"] and "(World Health Organization" in body["actionable_recommendations"][0]
    system = gemini.requests[0]["systemInstruction"]["parts"][0]["text"]
    assert "[G1] World Health Organization" in gemini.context and "[G1] World" not in system
    assert "111" not in system and '"clinical_risk_tier"' in system


# --- Chat history, evidence and missing data ---

def test_chat_history_is_used_for_routing_answering_and_search(two_patients, monkeypatch):
    gemini = Gemini(monkeypatch, {"guidelines": True, "patient_data": False}, text(consult_json(answer="For older people [G1].", guideline_evidence="partial")))
    retriever = FakeRetriever()
    history = [{"role": "user", "content": "What blood pressure is too high?"}, {"role": "assistant", "content": "Above 140/90."}]
    post({"query": "And for older people?", "recent_history": history}, retriever=retriever)

    expected = [("user", "What blood pressure is too high?"), ("model", "Above 140/90.")]
    assert [(c["role"], c["parts"][0]["text"]) for c in gemini.routing[0]["contents"][:2]] == expected
    assert [(c["role"], c["parts"][-1]["text"]) for c in gemini.requests[0]["contents"]] == [*expected, ("user", "And for older people?")]
    assert retriever.questions == ["What blood pressure is too high?\nAnd for older people?"]


def test_insufficient_evidence_is_stated(two_patients, monkeypatch):
    Gemini(monkeypatch, {"guidelines": True, "patient_data": False}, text(consult_json(answer="Generally ...", guideline_evidence="insufficient")))
    response, _ = post({"query": "What helps gout?"}, retriever=FakeRetriever(RetrievalResult(status="no_match")))
    assert response.json()["answer"].startswith(INSUFFICIENT_NOTICE)


def test_missing_patient_data_is_answered_not_invented(supabase, monkeypatch):
    # This patient has no readings at all.
    gemini = Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        calling({"functionCall": {"name": "get_glucose_readings", "args": {}}}),
        text(consult_json(answer="No glucose readings are recorded yet.")),
    )
    response, _ = post({"query": "What is my latest glucose?"})
    body = response.json()
    assert body["answer"] == "No glucose readings are recorded yet."
    assert '"readings": []' in json.dumps(gemini.requests[1]["contents"][-1])


def test_an_answer_that_is_not_json_is_still_returned(two_patients, monkeypatch):
    Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        calling({"functionCall": {"name": "get_medications", "args": {}}}),
        text("You take Alice medicine once daily."),
    )
    body = post({"query": "Which medicines do I take?"})[0].json()
    check_format(body)
    assert body["answer"] == "You take Alice medicine once daily." and body["clinical_risk_tier"] == "low"


# --- Authorization and secrets ---

def test_only_the_signed_in_patients_records_are_used(two_patients, monkeypatch):
    gemini = Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        calling(
            {"functionCall": {"name": "search_patient_documents", "args": {"query": "lab", "patient_id": ALICE}}},
            {"functionCall": {"name": "search_patient_documents", "args": {"query": "lab"}}},
        ),
        text(consult_json(answer="Your report says 222.")),
    )
    response, methods = post({"query": "What does my lab report say?"}, user=BOB)
    body = response.json()
    assert methods.count("tools/call") == 1  # The call naming another patient never reached the server.
    assert [s["content_snippet"] for s in body["grounded_sources"]] == ["Bob lab report: value 222..."]
    # What the tools returned to Gemini, and what the patient got back (the model's own smuggled id aside).
    returned = json.dumps(gemini.requests[1]["contents"][-1]) + response.text
    assert "Bob lab report" in returned and "Alice" not in returned and "value 111" not in returned


def test_no_secret_reaches_the_response_or_the_logs(two_patients, monkeypatch, caplog):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "SECRET-GEMINI-KEY")
    Gemini(monkeypatch, {"guidelines": True, "patient_data": True}, calling({"functionCall": {"name": "get_patient_profile", "args": {}}}),
           text(consult_json(answer="Done.")))
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "SECRET-GEMINI-KEY")
    signed = token(ALICE)
    caplog.set_level("DEBUG")
    response, _ = post({"query": "Does my profile match the guidelines?"}, retriever=FakeRetriever())
    logged = "\n".join(record.getMessage() for record in caplog.records)
    for secret in ("SECRET-GEMINI-KEY", signed, "PATIENT-SECRET", "PHONE-SECRET"):
        assert secret not in response.text and secret not in logged
    assert "Consult answered: workflow combined" in logged


def test_sign_in_is_required(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": False, "patient_data": False}, text(consult_json()))
    assert post({"query": "Hi"}, headers={})[0].status_code in (401, 403)
    assert post({"query": "Hi"}, headers={"Authorization": "Bearer not-a-token"})[0].status_code == 401


# --- Errors ---

def test_records_service_down_for_a_patient_question_is_503(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": False, "patient_data": True}, text(consult_json()))
    response, _ = post({"query": "Which medicines am I on?"}, mcp=False)
    assert response.status_code == 503 and response.headers["retry-after"]


def test_records_service_down_for_a_combined_question_still_answers(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": True, "patient_data": True}, text(consult_json(answer="Treat from 140/90 [G1].", guideline_evidence="partial")))
    response, _ = post({"query": "Is my blood pressure too high?"}, retriever=FakeRetriever(), mcp=False)
    body = response.json()
    assert response.status_code == 200 and body["answer"].startswith("Your health records could not be loaded")
    assert [s["source_type"] for s in body["grounded_sources"]] == ["clinical_guideline"]


def test_gemini_failure_is_502_without_details(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": False, "patient_data": False}, {"promptFeedback": {"blockReason": "SAFETY"}})
    response, _ = post({"query": "Tell me a story"})
    assert response.status_code == 502 and "did not return a usable answer" in response.json()["detail"]


def test_empty_query_is_rejected(supabase, monkeypatch):
    Gemini(monkeypatch, {"guidelines": False, "patient_data": False}, text(consult_json()))
    assert post({"query": "   "})[0].status_code == 422


def test_document_search_failure_is_reported_to_gemini(two_patients, monkeypatch):
    two_patients.broken["rpc/match_patient_documents"] = httpx.Response(500)
    gemini = Gemini(
        monkeypatch,
        {"guidelines": False, "patient_data": True},
        calling({"functionCall": {"name": "search_patient_documents", "args": {"query": "lab"}}}),
        text(consult_json(answer="Your documents could not be searched just now.")),
    )
    body = post({"query": "What did my lab report say?"})[0].json()
    result = gemini.requests[1]["contents"][-1]["parts"][0]["functionResponse"]["response"]
    assert not result["ok"] and "does not mean that there is no data" in result["error"]
    assert body["grounded_sources"] == []


@pytest.mark.parametrize("path", ["/api/v1/assistant/ask", "/api/v1/ai/chat"])
def test_tool_results_never_appear_in_other_endpoints_responses(two_patients, monkeypatch, path):
    Gemini(monkeypatch, {"guidelines": False, "patient_data": True},
           calling({"functionCall": {"name": "get_patient_profile", "args": {}}}), text("Done."))

    async def work():
        async with server() as transport:
            app.state.mcp = gateway(transport)
            try:
                async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url="http://api") as client:
                    return await client.post(path, json={"question": "Who am I?"}, headers={"Authorization": f"Bearer {token()}"})
            finally:
                app.state.mcp = None

    response = asyncio.run(work())
    assert response.status_code == 200 and "Alice" not in response.text and '"data"' not in response.text


# --- The real Gemini and guideline index, through the endpoint ---

LIVE_QUESTIONS = {
    "general": "Hello! What kinds of things can you help me with?",
    "knowledge": "What blood pressure level do guidelines use to diagnose hypertension?",
    "patient": "Which medicines am I currently taking, and what does my lab report say?",
    "combined": "Is my latest blood pressure reading above the level where guidelines recommend treatment?",
}


@pytest.mark.parametrize("workflow", LIVE_QUESTIONS)
def test_live_consult(live, workflow, caplog):
    from app.mcp_client import McpGateway
    from app.services.retriever import open_retriever

    async def work():
        async with open_retriever() as retriever:
            app.dependency_overrides[get_retriever] = lambda: retriever
            app.state.mcp = McpGateway(live)
            try:
                async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url="http://api", timeout=200) as client:
                    return await client.post(CONSULT, json={"query": LIVE_QUESTIONS[workflow]}, headers={"Authorization": f"Bearer {token()}"})
            finally:
                app.dependency_overrides.clear()
                app.state.mcp = None

    caplog.set_level("INFO")
    response = asyncio.run(work())
    assert response.status_code == 200, response.text
    body = response.json()
    check_format(body)
    print(f"\n[{workflow}]", next((r.getMessage() for r in caplog.records if r.getMessage().startswith("Consult answered")), ""))
    print("TIER:", body["clinical_risk_tier"], "| SOURCES:", [(s["source_type"], s["title"][:60]) for s in body["grounded_sources"]])
    print("ANSWER:", body["answer"][:600].replace("\n", " "))
    print("RECOMMENDATIONS:", body["actionable_recommendations"][:2], "| QUESTIONS:", body["questions_for_doctor"][:2])
    assert f"workflow {workflow}" in caplog.text
    kinds = {s["source_type"] for s in body["grounded_sources"]}
    assert ("patient_record" in kinds) == (workflow in ("patient", "combined"))
    assert ("clinical_guideline" in kinds) == (workflow in ("knowledge", "combined"))
    assert "Bob" not in response.text and "222" not in response.text
    assert body["answer"] != "Analysis completed."  # The placeholder means Gemini ignored the format.
