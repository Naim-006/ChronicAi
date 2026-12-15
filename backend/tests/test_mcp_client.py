"""
The API's MCP client against the real ChronicAI MCP server (and the fake Supabase of test_mcp_server).
Most tests replace only the network with an in-memory transport; one uses a real TCP connection.
"""
import ast
import asyncio
import json
import logging
import socket
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path

import anyio
import httpx2
import pytest
import uvicorn
from fastapi import FastAPI
from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations

from app.config import settings
from app.mcp_client import McpGateway, McpUnauthorized, McpUnavailable
from app.mcp_client.client import _leaves
from app.mcp_server.server import create_app, create_server
from app.mcp_server.tools import TOOLS
from app.routers import mcp as mcp_router
from tests.test_mcp_security import two_patients  # noqa: F401  fixture
from tests.test_mcp_server import (  # noqa: F401  `supabase` is a fixture
    ALICE,
    BOB,
    MCP_URL,
    TOOL_ARGUMENTS,
    data,
    supabase,
    token,
)

BACKEND = Path(__file__).resolve().parents[1]


class Recording(httpx2.AsyncBaseTransport):
    """Passes requests on, and remembers which MCP methods were sent."""

    def __init__(self, inner):
        self.inner = inner
        self.methods = []

    async def handle_async_request(self, request):
        if request.method == "POST":
            self.methods.append(json.loads(await request.aread()).get("method"))
        return await self.inner.handle_async_request(request)


@asynccontextmanager
async def server(app=None):
    app = app or create_app()
    try:
        async with app.router.lifespan_context(app):
            yield Recording(httpx2.ASGITransport(app=app))
    except BaseExceptionGroup as group:
        # The test server runs the client inside its own task group, which wraps whatever passes
        # through it. In the API the client is not inside one, so unwrap a single error.
        errors = _leaves(group)
        if all(error is errors[0] for error in errors):
            raise errors[0] from None
        raise


def gateway(transport, url=MCP_URL, **options):
    return McpGateway(url, transport=transport, **options)


def run(work):
    return asyncio.run(work())


async def tools_and(transport, user=ALICE, *calls):
    async with gateway(transport).session(token(user)) as mcp:
        specs = await mcp.list_tools()
        return specs, [await mcp.call_tool(name, arguments) for name, arguments in calls]


# --- Connection ---

def test_connects_over_a_real_network_connection(supabase):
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

        async def work():
            # Same host name as the allowed one, on the test's port.
            async with McpGateway(f"http://127.0.0.1:{port}/mcp").session(token()) as mcp:
                return await mcp.list_tools(), await mcp.call_tool("get_patient_profile")

        specs, profile = run(work)
    finally:
        real.should_exit = True
        thread.join(10)
    assert len(specs) == len(TOOLS)
    assert profile.ok and profile.data["profile"]["full_name"] == "Alice"


def test_an_unreachable_server_is_reported_quickly():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]  # Nobody listens here once the socket is closed.

    async def work():
        async with McpGateway(f"http://127.0.0.1:{port}/mcp", connect_timeout=2).session(token()) as mcp:
            await mcp.list_tools()

    started = time.perf_counter()
    with pytest.raises(McpUnavailable, match="cannot be reached"):
        run(work)
    assert time.perf_counter() - started < 5


def test_a_wrong_address_is_reported_as_unavailable(supabase):
    async def work():
        async with server() as transport:
            async with gateway(transport, url="http://127.0.0.1:8001/wrong").session(token()) as mcp:
                await mcp.list_tools()

    with pytest.raises(McpUnavailable, match="not working"):
        run(work)


@pytest.mark.parametrize("bearer", ["not-a-token", "expired"])
def test_a_refused_sign_in_is_reported_as_such(supabase, bearer):
    if bearer == "expired":
        bearer = token(ALICE, exp=int(time.time()) - 60)

    async def work():
        async with server() as transport:
            async with gateway(transport).session(bearer) as mcp:
                await mcp.list_tools()

    with pytest.raises(McpUnauthorized, match="sign in again"):
        run(work)


def test_a_signed_out_patient_is_refused(two_patients):
    two_patients.signed_out.add(ALICE)
    with pytest.raises(McpUnauthorized):
        run(lambda: _profile_of(ALICE))


@pytest.mark.parametrize("bearer", ["", None])
def test_no_token_means_no_request(bearer):
    transport = Recording(httpx2.MockTransport(lambda request: pytest.fail("a request was sent")))

    async def work():
        async with gateway(transport).session(bearer):
            pass

    with pytest.raises(McpUnauthorized):
        run(work)


def test_an_outage_of_the_sign_in_check_is_unavailable_not_unauthorized(two_patients):
    two_patients.auth_outage = True
    with pytest.raises(McpUnavailable):
        run(lambda: _profile_of(ALICE))


def _hanging(app, method):
    """The MCP server, except that it never answers requests for `method` (None: any request)."""

    async def asgi(scope, receive, send):
        if scope["type"] != "http":
            return await app(scope, receive, send)
        messages, body = [], b""
        while True:
            message = await receive()
            messages.append(message)
            body += message.get("body", b"")
            if not message.get("more_body"):
                break
        if method is None or f'"method":"{method}"'.encode() in body.replace(b" ", b""):
            await anyio.sleep(60)

        async def replay():
            return messages.pop(0) if messages else await receive()

        await app(scope, replay, send)

    asgi.router = app.router
    return asgi


def test_a_slow_tool_times_out_and_the_session_stops(supabase):
    async def work():
        async with server(_hanging(create_app(), "tools/call")) as transport:
            async with gateway(transport, connect_timeout=1, call_timeout=0.5).session(token()) as mcp:
                assert len(await mcp.list_tools()) == len(TOOLS)
                started = time.perf_counter()
                with pytest.raises(McpUnavailable, match="did not answer in time"):
                    await mcp.call_tool("get_patient_profile")
                assert time.perf_counter() - started < 3
                # The connection may be in any state now, so it is not used again: the next call
                # fails at once, without being sent.
                started = time.perf_counter()
                with pytest.raises(McpUnavailable, match="did not answer in time"):
                    await mcp.call_tool("get_medications")
                assert time.perf_counter() - started < 0.2
                assert transport.methods.count("tools/call") == 1

    run(work)


def test_a_server_that_never_answers_times_out(supabase):
    async def work():
        async with server(_hanging(create_app(), None)) as transport:
            async with gateway(transport, connect_timeout=0.3, call_timeout=0.3).session(token()) as mcp:
                await mcp.list_tools()

    started = time.perf_counter()
    with pytest.raises(McpUnavailable, match="did not answer in time"):
        run(work)
    assert time.perf_counter() - started < 3


def test_cancelling_a_request_cancels_the_call(supabase):
    async def work():
        async with server(_hanging(create_app(), "tools/call")) as transport:
            with anyio.move_on_after(0.3) as scope:
                async with gateway(transport).session(token()) as mcp:
                    await mcp.call_tool("get_patient_profile")
            return scope.cancelled_caught

    started = time.perf_counter()
    assert run(work) is True
    assert time.perf_counter() - started < 3


def test_errors_of_the_caller_are_not_disguised(supabase):
    class Mine(Exception):
        pass

    async def work():
        async with server() as transport:
            async with gateway(transport).session(token()) as mcp:
                await mcp.list_tools()
                raise Mine()

    with pytest.raises(Mine):
        run(work)


def test_a_session_cannot_be_used_after_it_ends(supabase):
    async def work():
        async with server() as transport:
            async with gateway(transport).session(token()) as mcp:
                await mcp.list_tools()
            with pytest.raises(McpUnavailable, match="ended"):
                await mcp.call_tool("get_patient_profile")

    run(work)


def test_a_closed_gateway_opens_no_sessions():
    closed = gateway(None)
    closed.close()

    async def work():
        async with closed.session(token()):
            pass

    with pytest.raises(McpUnavailable, match="shutting down"):
        run(work)


def test_only_web_addresses_are_accepted():
    for url in ("", "file:///etc/passwd", "127.0.0.1:8001/mcp"):
        with pytest.raises(ValueError):
            McpGateway(url)


# --- Discovery ---

def test_discovers_names_descriptions_and_schemas(supabase):
    async def work():
        async with server() as transport:
            return (await tools_and(transport))[0]

    specs = {spec.name: spec for spec in run(work)}
    offered = {tool.name: tool for tool in asyncio.run(create_server().list_tools())}
    assert len(offered) == len(TOOLS)
    assert set(specs) == set(offered)
    for name, spec in specs.items():
        assert spec.description == offered[name].description and spec.description
        assert spec.input_schema["type"] == "object"
        assert spec.input_schema["additionalProperties"] is False
        assert spec.output_schema and spec.output_schema["type"] == "object"
        assert spec.read_only is True
    assert specs["get_health_trends"].input_schema["required"] == ["metric"]


def test_tools_are_listed_once_per_session(supabase):
    async def work():
        async with server() as transport:
            await tools_and(transport, ALICE, ("get_patient_profile", {}), ("get_medications", {}))
            return transport.methods

    methods = run(work)
    assert methods.count("tools/list") == 1 and methods.count("tools/call") == 2


def test_discovery_follows_the_server_not_a_list_in_the_client():
    """Another server, with other tools: the client learns them from it."""
    other = MCPServer("other")
    calls = []

    @other.tool(annotations=ToolAnnotations(read_only_hint=True))
    def lookup(word: str) -> dict:
        """Looks a word up."""
        return {"word": word, "length": len(word)}

    @other.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=True))
    def delete_records() -> dict:
        """Deletes records."""
        calls.append("delete")
        return {}

    async def work():
        async with server(other.streamable_http_app(stateless_http=True, json_response=True)) as transport:
            async with gateway(transport, url="http://127.0.0.1:8001/mcp").session("any") as mcp:
                specs = {spec.name: spec for spec in await mcp.list_tools()}
                return specs, await mcp.call_tool("lookup", {"word": "glucose"}), await mcp.call_tool("delete_records")

    specs, looked_up, deleted = run(work)
    assert set(specs) == {"lookup", "delete_records"}
    assert specs["lookup"].description == "Looks a word up." and specs["lookup"].read_only
    assert not specs["delete_records"].read_only
    # Without an output schema the SDK sends the result as text only.
    assert looked_up.ok and looked_up.data is None and json.loads(looked_up.text) == {"word": "glucose", "length": 7}
    assert not deleted.ok and "only read-only tools" in deleted.error and calls == []


# --- Execution ---

@pytest.mark.parametrize("tool, arguments", TOOL_ARGUMENTS.items())
def test_runs_each_tool_and_returns_its_structured_result(supabase, tool, arguments):
    async def work():
        async with server() as transport:
            return (await tools_and(transport, ALICE, (tool, arguments)))[1][0]

    result = run(work)
    assert result.ok and result.error is None and result.tool == tool
    direct = data(tool, **arguments)  # The same tool, called by the SDK's own client.
    assert result.data.keys() == direct.keys()


def test_concurrent_patients_each_get_their_own_records(two_patients):
    async def both():
        return await asyncio.gather(*[_profile_of(user) for user in (ALICE, BOB, ALICE, BOB)])

    names = [result.data["profile"]["full_name"] for result in asyncio.run(both())]
    assert names == ["Alice", "Bob", "Alice", "Bob"]


async def _profile_of(user):
    async with server() as transport:
        async with gateway(transport).session(token(user)) as mcp:
            return await mcp.call_tool("get_patient_profile")


@pytest.mark.parametrize(
    "tool, arguments, problem",
    [
        ("drop_tables", {}, "no tool named 'drop_tables'"),
        ("get_health_trends", {}, "'metric' is a required property"),
        ("get_health_trends", {"metric": "mood"}, "metric: 'mood' is not one of"),
        ("get_glucose_readings", {"limit": "ten"}, "limit: 'ten' is not of type 'integer'"),
        ("get_glucose_readings", {"patient_id": BOB}, "Additional properties are not allowed ('patient_id'"),
        ("get_medications", ["active"], "must be an object"),
    ],
)
def test_wrong_calls_fail_without_reaching_the_tool(supabase, tool, arguments, problem):
    async def work():
        async with server() as transport:
            result = (await tools_and(transport, ALICE, (tool, arguments)))[1][0]
            return result, transport.methods

    result, methods = run(work)
    assert not result.ok and result.data is None
    assert problem in result.error
    assert "tools/call" not in methods and supabase.requests == []


def test_a_failing_tool_is_a_failed_result(supabase):
    supabase.broken["medications"] = Exception("detail")

    async def work():
        async with server() as transport:
            return (await tools_and(transport, ALICE, ("get_medications", {}), ("get_patient_profile", {})))[1]

    failed, after = run(work)
    assert not failed.ok and "could not be read" in failed.error and "does not mean that there is no data" in failed.error
    assert "detail" not in failed.error
    assert after.ok  # A failed tool does not end the session.


def test_logs_hold_no_token_or_health_data(two_patients, caplog):
    caplog.set_level(logging.DEBUG, logger="app.mcp_client")
    signed = token(ALICE)

    async def work():
        async with server() as transport:
            async with gateway(transport).session(signed) as mcp:
                for name, arguments in TOOL_ARGUMENTS.items():
                    await mcp.call_tool(name, arguments)

    run(work)
    logged = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("app.mcp_client"))
    assert "get_health_summary succeeded" in logged
    for secret in (signed[:30], ALICE, "Alice", "111"):
        assert secret not in logged


def test_the_client_never_reads_the_database_itself():
    """Health data reaches the API's tool layer only through MCP."""
    forbidden = ("app.services", "app.mcp_server", "app.core.supabase", "httpx", "supabase", "postgrest", "asyncpg")
    for path in [*(BACKEND / "app" / "mcp_client").glob("*.py"), BACKEND / "app" / "routers" / "mcp.py"]:
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            names = (
                [alias.name for alias in node.names] if isinstance(node, ast.Import)
                else [node.module or ""] if isinstance(node, ast.ImportFrom) else []
            )
            for name in names:
                assert not (name == "httpx" or name.startswith(tuple(f for f in forbidden if f != "httpx"))), (path.name, name)


# --- Through the API ---

def api(transport):
    app = FastAPI()
    app.include_router(mcp_router.router, prefix=settings.API_V1_STR)
    app.state.mcp = gateway(transport)
    return httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url="http://api")


def test_api_lists_and_runs_tools_for_the_signed_in_patient(two_patients):
    async def work():
        async with server() as transport:
            async with api(transport) as client:
                headers = {"Authorization": f"Bearer {token(BOB)}"}
                listed = await client.get("/api/v1/mcp/tools", headers=headers)
                called = await client.post("/api/v1/mcp/tools/get_patient_profile", json={}, headers=headers)
                smuggled = await client.post(
                    "/api/v1/mcp/tools/get_patient_profile", json={"arguments": {"patient_id": ALICE}}, headers=headers
                )
                anonymous = await client.get("/api/v1/mcp/tools")
                return listed, called, smuggled, anonymous

    listed, called, smuggled, anonymous = run(work)
    assert listed.status_code == 200 and len(listed.json()) == len(TOOLS)
    assert called.json()["ok"] and called.json()["data"]["profile"]["full_name"] == "Bob"
    assert smuggled.status_code == 200 and not smuggled.json()["ok"] and "Alice" not in smuggled.text
    assert anonymous.status_code == 401


def test_api_reports_an_unavailable_server_as_503(supabase):
    async def work():
        async with api(Recording(httpx2.MockTransport(lambda request: (_ for _ in ()).throw(httpx2.ConnectError("down"))))) as client:
            return await client.get("/api/v1/mcp/tools", headers={"Authorization": f"Bearer {token()}"})

    response = run(work)
    assert response.status_code == 503 and response.headers["retry-after"]
    assert response.json()["detail"] == "The health records service cannot be reached."
