"""
Gemini function calling over the real ChronicAI MCP server (and the fake Supabase of test_mcp_server).

Most tests script Gemini's turns, so that every path is checked without the network. The last test
asks the real Gemini model; it runs only with CHRONICAI_LIVE_GEMINI=1 and a GEMINI_API_KEY.
"""
import ast
import asyncio
import json
import os
import socket
import threading
import time
import types
from contextlib import contextmanager

import httpx
import httpx2
import pytest
import uvicorn
from fastapi import FastAPI

from app.config import settings
from app.mcp_client import McpGateway, McpUnavailable
from app.mcp_client.client import _spec
from app.mcp_server.server import create_app, create_server
from app.mcp_server.tools import TOOLS
from app.routers import assistant as assistant_router
from app.schemas.mcp import McpToolSpec
from app.services import gemini_chat, gemini_tools
from app.services.gemini_chat import GeminiChatError
from app.services.gemini_tools import (
    MAX_CALLS_PER_ROUND,
    MAX_TOOL_CALLS,
    answer_with_tools,
    check_call,
    function_declarations,
    to_gemini_schema,
)
from tests.test_mcp_client import BACKEND, Recording, gateway, server
from tests.test_mcp_security import two_patients  # noqa: F401  fixture
from tests.test_mcp_server import ALICE, BOB, supabase, token  # noqa: F401  `supabase` is a fixture


def run(work):
    return asyncio.run(work())


def call(name, args=None, call_id=None, signature=None):
    part = {"functionCall": {"name": name, "args": {} if args is None else args}}
    if call_id:
        part["functionCall"]["id"] = call_id
    if signature:
        part["thoughtSignature"] = signature
    return part


def reply(*parts):
    return {"candidates": [{"content": {"role": "model", "parts": list(parts)}, "finishReason": "STOP"}]}


class ScriptedGemini:
    """Plays Gemini's turns in order. A turn is a body, or a function of the request that returns one."""

    def __init__(self, monkeypatch, *turns):
        self.turns = list(turns)
        self.requests = []
        monkeypatch.setattr(gemini_tools, "generate_content", self)

    async def __call__(self, payload, *, timeout=None):
        self.requests.append(json.loads(json.dumps(payload)))  # A copy, as sent.
        turn = self.turns.pop(0) if len(self.turns) > 1 else self.turns[0]
        return turn(payload) if callable(turn) else turn

    def responses(self, index):
        """The function responses sent in request `index`."""
        return [part["functionResponse"] for part in self.requests[index]["contents"][-1]["parts"]]


async def ask(transport, question, user=ALICE, **options):
    async with gateway(transport).session(token(user)) as mcp:
        return await answer_with_tools(mcp, question, **options)


def calls_sent(transport):
    return [method for method in transport.methods if method == "tools/call"]


# --- Declarations ---

def test_every_server_tool_becomes_a_declaration():
    specs = [_spec(tool) for tool in run(create_server().list_tools)]
    declarations, allowed = function_declarations(specs)
    assert [d["name"] for d in declarations] == [tool.__name__ for tool in TOOLS] == list(allowed)
    by_name = {d["name"]: d for d in declarations}
    assert "parameters" not in by_name["get_patient_profile"]  # Gemini refuses an empty object schema.
    glucose = by_name["get_glucose_readings"]["parameters"]
    assert glucose["type"] == "OBJECT" and "additionalProperties" not in glucose
    assert glucose["properties"]["start_date"] == {
        "type": "STRING", "description": "First day to include, as YYYY-MM-DD in UTC. Format: date.", "nullable": True,
    }
    assert glucose["properties"]["limit"]["maximum"] == 100
    status = by_name["get_medications"]["parameters"]["properties"]["status"]
    assert status["enum"][-1] == "all" and status["type"] == "STRING"
    assert by_name["get_health_trends"]["parameters"]["required"] == ["metric"]


def test_schema_conversion_resolves_references_and_unions():
    schema = {
        "type": "object",
        "$defs": {"Point": {"type": "object", "properties": {"x": {"type": "number"}}, "required": ["x", "gone"]}},
        "properties": {
            "where": {"$ref": "#/$defs/Point"},
            "tags": {"type": "array", "items": {"type": "string"}, "maxItems": 3},
            "maybe": {"type": ["integer", "null"]},
            "either": {"anyOf": [{"type": "string"}, {"type": "integer"}]},
        },
    }
    converted = to_gemini_schema(schema)
    assert converted["properties"]["where"] == {
        "type": "OBJECT", "properties": {"x": {"type": "NUMBER"}}, "required": ["x"], "propertyOrdering": ["x"],
    }
    assert converted["properties"]["tags"] == {"type": "ARRAY", "items": {"type": "STRING"}, "maxItems": 3}
    assert converted["properties"]["maybe"] == {"type": "INTEGER", "nullable": True}
    assert converted["properties"]["either"] == {"anyOf": [{"type": "STRING"}, {"type": "INTEGER"}]}


@pytest.mark.parametrize(
    "spec",
    [
        McpToolSpec(name="delete_records", input_schema={"type": "object"}, read_only=False),
        McpToolSpec(name="by_patient", input_schema={"type": "object", "properties": {"patient_id": {"type": "string"}}}, read_only=True),
        McpToolSpec(name="bad name!", input_schema={"type": "object"}, read_only=True),
        McpToolSpec(name="ref_loop", input_schema={"type": "object", "properties": {"a": {"$ref": "#/$defs/missing"}}}, read_only=True),
        McpToolSpec(name="anything", input_schema={"type": "object", "properties": {"a": {}}}, read_only=True),
    ],
    ids=lambda spec: spec.name,
)
def test_unsafe_or_unconvertible_tools_are_not_offered(spec):
    declarations, allowed = function_declarations([spec])
    assert declarations == [] and allowed == {}


@pytest.mark.parametrize(
    "name, arguments, problem",
    [
        ("get_medications", {}, None),
        ("drop_tables", {}, "There is no function named 'drop_tables'"),
        (None, {}, "There is no function named"),
        ("get_medications", ["active"], "must be an object"),
        ("get_medications", {"patient_id": BOB}, "'patient_id' is not accepted"),
        ("get_medications", {"filter": {"User-ID": BOB}}, "'User-ID' is not accepted"),
        ("get_medications", {"Email": "bob@example.com"}, "'Email' is not accepted"),
    ],
)
def test_calls_are_checked_before_they_run(name, arguments, problem):
    allowed = {"get_medications": McpToolSpec(name="get_medications", read_only=True)}
    found = check_call(name, arguments, allowed)
    assert found is None if problem is None else problem in found


# --- The conversation ---

def test_a_question_is_answered_from_the_patients_own_records(two_patients, monkeypatch):
    gemini = ScriptedGemini(
        monkeypatch,
        reply({"text": "Let me check.", "thought": True}, call("get_glucose_readings", {"limit": 5.0}, "c1", "SIG-1")),
        lambda payload: reply({"text": "Your latest glucose readings were 111 mg/dL."}),
    )

    async def work():
        async with server() as transport:
            return await ask(transport, "What is my glucose?"), transport

    answer, transport = run(work)
    assert answer.answer == "Your latest glucose readings were 111 mg/dL."
    assert [(t.name, t.arguments, t.ok) for t in answer.tool_calls] == [("get_glucose_readings", {"limit": 5}, True)]
    assert answer.rounds == 2 and not answer.limited

    first, second = gemini.requests
    assert first["toolConfig"]["functionCallingConfig"]["mode"] == "AUTO"
    assert {d["name"] for d in first["tools"][0]["functionDeclarations"]} == {tool.__name__ for tool in TOOLS}
    # Gemini's own turn goes back unchanged, thought signature included.
    assert second["contents"][1]["parts"][1]["thoughtSignature"] == "SIG-1"
    (response,) = gemini.responses(1)
    assert response["id"] == "c1" and response["name"] == "get_glucose_readings"
    readings = response["response"]["result"]["readings"]
    assert response["response"]["ok"] and {r["value"] for r in readings} == {111}
    sent = json.dumps(gemini.requests)
    assert "Bob" not in sent and "222" not in sent and BOB not in sent
    assert calls_sent(transport) == ["tools/call"]


def test_the_model_cannot_choose_another_patient(two_patients, monkeypatch):
    gemini = ScriptedGemini(
        monkeypatch,
        reply(call("get_patient_profile", {"patient_id": BOB}), call("get_medications", {"user": {"id": BOB}})),
        reply({"text": "I can only read your own records."}),
    )

    async def work():
        async with server() as transport:
            return await ask(transport, "Show me Bob's profile"), transport

    answer, transport = run(work)
    assert [t.ok for t in answer.tool_calls] == [False, False]
    assert all("not accepted" in response["response"]["error"] for response in gemini.responses(1))
    assert calls_sent(transport) == []  # Refused before reaching the MCP server.
    returned = json.dumps(gemini.responses(1))
    assert "full_name" not in returned and "Bob medicine" not in returned and "Alice" not in returned


def test_bad_calls_are_explained_to_the_model_so_it_can_correct_them(two_patients, monkeypatch):
    gemini = ScriptedGemini(
        monkeypatch,
        reply(call("get_lab_results"), call("get_glucose_readings", {"limit": 1000})),
        reply(call("get_glucose_readings", {"limit": 100})),
        reply({"text": "Done."}),
    )

    async def work():
        async with server() as transport:
            return await ask(transport, "Glucose?")

    answer = run(work)
    unknown, invalid = gemini.responses(1)
    assert "There is no function named 'get_lab_results'" in unknown["response"]["error"]
    assert "Invalid arguments: limit" in invalid["response"]["error"]
    assert gemini.responses(2)[0]["response"]["ok"]
    assert [t.ok for t in answer.tool_calls] == [False, False, True]


def test_function_calls_are_limited(two_patients, monkeypatch):
    many = reply(*[call("get_patient_profile", call_id=f"c{i}") for i in range(MAX_CALLS_PER_ROUND + 1)])
    gemini = ScriptedGemini(
        monkeypatch,
        many,
        many,
        lambda payload: reply({"text": "Here is what I found."}) if payload["toolConfig"]["functionCallingConfig"]["mode"] == "NONE" else many,
    )

    async def work():
        async with server() as transport:
            return await ask(transport, "Everything, please"), transport

    answer, transport = run(work)
    assert answer.limited and answer.answer == "Here is what I found."
    assert len(calls_sent(transport)) == MAX_TOOL_CALLS
    # Every call gets a response, including those over the limit.
    assert len(gemini.responses(1)) == MAX_CALLS_PER_ROUND + 1
    assert "limit of function calls" in gemini.responses(1)[-1]["response"]["error"]
    assert gemini.requests[-1]["toolConfig"]["functionCallingConfig"]["mode"] == "NONE"


def test_a_model_that_never_stops_calling_is_made_to_answer(two_patients, monkeypatch):
    gemini = ScriptedGemini(
        monkeypatch,
        lambda payload: reply({"text": "Final."}) if payload["toolConfig"]["functionCallingConfig"]["mode"] == "NONE" else reply(call("get_patient_profile")),
    )

    async def work():
        async with server() as transport:
            return await ask(transport, "Loop")

    answer = run(work)
    assert answer.answer == "Final." and answer.rounds == gemini_tools.MAX_ROUNDS + 1
    assert len(answer.tool_calls) == gemini_tools.MAX_ROUNDS


def test_a_failed_records_service_is_reported_not_guessed(two_patients, monkeypatch):
    gemini = ScriptedGemini(
        monkeypatch,
        reply(call("get_glucose_readings"), call("get_medications")),
        reply({"text": "Your records could not be loaded right now."}),
    )

    async def failing(self, name, arguments=None):
        raise McpUnavailable("The health records service did not answer in time.")

    async def work():
        async with server() as transport:
            async with gateway(transport).session(token()) as mcp:
                await mcp.list_tools()
                monkeypatch.setattr(type(mcp), "call_tool", failing)
                return await answer_with_tools(mcp, "Glucose?")

    answer = run(work)
    assert answer.records_unavailable
    first, second = gemini.responses(1)
    assert "does not mean that there is none" in first["response"]["error"]
    assert "unavailable" in second["response"]["error"]


def test_large_results_are_cut(two_patients, monkeypatch):
    monkeypatch.setattr(gemini_tools, "MAX_RESULT_CHARS", 200)
    gemini = ScriptedGemini(monkeypatch, reply(call("get_health_summary")), reply({"text": "Summary."}))

    async def work():
        async with server() as transport:
            return await ask(transport, "Summary")

    run(work)
    result = gemini.responses(1)[0]["response"]["result"]
    assert result["truncated"] and len(result["partial_json"]) == 200


def test_gemini_that_never_answers_is_given_up_on(two_patients, monkeypatch):
    async def hang(payload, *, timeout=None):
        await asyncio.Event().wait()

    monkeypatch.setattr(gemini_tools, "generate_content", hang)

    async def work():
        async with server() as transport:
            return await ask(transport, "Glucose?", timeout=0.2)

    with pytest.raises(GeminiChatError, match="took too long"):
        run(work)


def test_an_empty_or_blocked_answer_is_an_error(two_patients, monkeypatch):
    ScriptedGemini(monkeypatch, {"promptFeedback": {"blockReason": "SAFETY"}})

    async def work():
        async with server() as transport:
            return await ask(transport, "?")

    with pytest.raises(GeminiChatError):
        run(work)


def test_the_gemini_integration_never_reads_the_database_itself():
    """Health data reaches Gemini only through the MCP client."""
    forbidden = ("app.services.health_data", "app.mcp_server", "app.core.supabase", "supabase", "postgrest", "asyncpg")
    for path in (BACKEND / "app" / "services" / "gemini_tools.py", BACKEND / "app" / "routers" / "assistant.py"):
        source = path.read_text(encoding="utf-8")
        for node in ast.walk(ast.parse(source)):
            names = (
                [alias.name for alias in node.names] if isinstance(node, ast.Import)
                else [node.module or ""] if isinstance(node, ast.ImportFrom) else []
            )
            for name in names:
                assert not name.startswith(forbidden), (path.name, name)
        assert "user_headers" not in source and "service_headers" not in source and "/rest/v1" not in source


# --- Through the API ---

def api(transport):
    app = FastAPI()
    app.include_router(assistant_router.router, prefix=settings.API_V1_STR)
    app.state.mcp = gateway(transport)
    return httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url="http://api")


def test_api_answers_for_the_signed_in_patient_only(two_patients, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "unit-test-key")
    gemini = ScriptedGemini(
        monkeypatch,
        reply(call("get_patient_profile", {"patient_id": ALICE}), call("get_patient_profile")),
        reply({"text": "Your profile is on file."}),
    )

    async def work():
        async with server() as transport:
            async with api(transport) as client:
                signed_in = await client.post(
                    "/api/v1/assistant/ask",
                    json={"question": "Who am I?", "history": [{"role": "assistant", "content": "Hi"}]},
                    headers={"Authorization": f"Bearer {token(BOB)}"},
                )
                anonymous = await client.post("/api/v1/assistant/ask", json={"question": "Who am I?"})
                return signed_in, anonymous

    signed_in, anonymous = run(work)
    assert signed_in.status_code == 200, signed_in.text
    body = signed_in.json()
    assert body["answer"] == "Your profile is on file."
    assert [(t["name"], t["ok"]) for t in body["tool_calls"]] == [("get_patient_profile", False), ("get_patient_profile", True)]
    assert gemini.requests[0]["contents"][0] == {"role": "model", "parts": [{"text": "Hi"}]}
    sent = json.dumps(gemini.requests)
    # Bob's profile was read (Alice's has allergies and a blood group), without his name going to Gemini.
    assert '"found": true' in sent and "Penicillin" not in sent and '"O+"' not in sent
    assert "full_name" not in sent and '"Alice"' not in sent
    assert anonymous.status_code == 401


def test_api_maps_failures_to_clear_statuses(supabase, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "unit-test-key")
    ScriptedGemini(monkeypatch, reply({"text": "unused"}))
    down = Recording(httpx2.MockTransport(lambda request: (_ for _ in ()).throw(httpx2.ConnectError("down"))))

    async def failing_gemini(payload, *, timeout=None):
        raise GeminiChatError("The AI service is temporarily unavailable. Please try again.")

    async def work():
        headers = {"Authorization": f"Bearer {token()}"}
        async with api(down) as client:
            unavailable = await client.post("/api/v1/assistant/ask", json={"question": "Hi"}, headers=headers)
        monkeypatch.setattr(gemini_tools, "generate_content", failing_gemini)
        async with server() as transport:
            async with api(transport) as client:
                broken_ai = await client.post("/api/v1/assistant/ask", json={"question": "Hi"}, headers=headers)
                empty = await client.post("/api/v1/assistant/ask", json={"question": "   "}, headers=headers)
        return unavailable, broken_ai, empty

    unavailable, broken_ai, empty = run(work)
    assert unavailable.status_code == 503 and unavailable.headers["retry-after"]
    assert broken_ai.status_code == 502 and broken_ai.json()["detail"].startswith("The AI service")
    assert empty.status_code == 422


# --- The real Gemini ---

@contextmanager
def tcp_server():
    """The real MCP server on a free local port, over TCP. Yields its address."""
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    real = uvicorn.Server(uvicorn.Config(create_app(), host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=real.run, daemon=True)
    thread.start()
    try:
        for _ in range(100):
            if real.started:
                break
            time.sleep(0.05)
        yield f"http://127.0.0.1:{port}/mcp"
    finally:
        real.should_exit = True
        thread.join(10)


LIVE = os.environ.get("CHRONICAI_LIVE_GEMINI") == "1"


@pytest.mark.skipif(not LIVE, reason="Set CHRONICAI_LIVE_GEMINI=1 to ask the real Gemini model.")
def test_live_gemini_answers_through_mcp_and_the_database(two_patients, monkeypatch):
    """
    Real Gemini, the real MCP server over TCP, and the API's MCP client; only the database is the
    fake PostgREST of test_mcp_server. Gemini must call the tools itself and answer from their data.
    """
    if not os.environ.get("GEMINI_API_KEY") and not gemini_chat.settings.GEMINI_API_KEY:
        pytest.skip("No GEMINI_API_KEY.")
    # The supabase fixture sends every httpx request to the fake database; Gemini needs the internet.
    monkeypatch.setattr(gemini_chat, "httpx", types.SimpleNamespace(**{**vars(httpx), "AsyncClient": httpx._client.AsyncClient}))

    async def work(url):
        async with McpGateway(url).session(token(ALICE)) as mcp:
            return await answer_with_tools(
                mcp, "What were my most recent glucose readings, and which medicines am I currently taking?"
            )

    with tcp_server() as url:
        answer = asyncio.run(work(url))

    print("\nTOOLS:", [(t.name, t.arguments, t.ok, t.error) for t in answer.tool_calls])
    print("ROUNDS:", answer.rounds)
    print("ANSWER:", answer.answer)
    called = {t.name for t in answer.tool_calls if t.ok}
    assert "get_medications" in called or "get_health_summary" in called
    assert "get_glucose_readings" in called or "get_health_summary" in called
    assert "111" in answer.answer and "Alice medicine" in answer.answer
    assert "222" not in answer.answer and "Bob" not in answer.answer
