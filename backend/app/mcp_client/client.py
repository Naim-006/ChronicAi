"""
The API's connection to the ChronicAI MCP server, through the official MCP SDK.

Health data reaches the API only this way: this module never touches the database. Each session
carries the signed-in patient's own access token, and the MCP server decides from that token whose
records it may read. Nothing here chooses or names a patient.

    gateway = McpGateway(settings.MCP_SERVER_URL)          # once, at startup
    async with gateway.session(user.access_token) as mcp:  # once per user request
        tools = await mcp.list_tools()
        result = await mcp.call_tool("get_glucose_readings", {"limit": 10})

A session is one patient's, for one request: it is never shared between users. Its connection
closes when the `async with` block ends, also on errors and cancellation.
"""
import logging
import ssl
import time
from contextlib import AsyncExitStack, asynccontextmanager
from functools import lru_cache
from typing import Any, AsyncIterator, Dict, List, Optional

import anyio
import httpx2
from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError
from mcp import Client
from mcp.client.streamable_http import streamable_http_client
from mcp.shared.exceptions import MCPError
from mcp.types import Implementation
from mcp_types import REQUEST_TIMEOUT
from mcp_types.version import LATEST_MODERN_VERSION

from app.config import settings
from app.schemas.mcp import McpToolResult, McpToolSpec

logger = logging.getLogger(__name__)

MAX_ERROR_LENGTH = 300


class McpClientError(Exception):
    """The MCP server could not be used. The message is safe to show."""


class McpUnavailable(McpClientError):
    """The server could not be reached, answered too slowly or failed."""


class McpUnauthorized(McpClientError):
    """The server refused the patient's sign-in: it has expired or ended."""


@lru_cache(maxsize=1)
def _certificates() -> ssl.SSLContext:
    """Loading them takes about 0.3 s, too long to repeat for every request."""
    return httpx2.create_ssl_context()


class McpGateway:
    """
    Settings shared by every session; created once, at startup. It holds no connection and no
    patient data. After `close()` it opens no more sessions; the open ones finish on their own.
    """

    def __init__(
        self,
        url: str,
        *,
        connect_timeout: float = 5.0,
        call_timeout: float = 20.0,
        transport: Optional[httpx2.AsyncBaseTransport] = None,
    ):
        if not url.startswith(("http://", "https://")):
            raise ValueError("MCP_SERVER_URL must be an http or https address.")
        self.url = url
        self.connect_timeout = connect_timeout
        self.call_timeout = call_timeout
        self._transport = transport  # Tests replace the network with the server in memory.
        self._closed = False

    def close(self) -> None:
        self._closed = True

    @asynccontextmanager
    async def session(self, access_token: str) -> AsyncIterator["McpSession"]:
        """
        A connection for one patient. Opening it sends nothing; the server is first contacted by the
        first request, which raises McpUnavailable or McpUnauthorized if it cannot be served.
        """
        if self._closed:
            raise McpUnavailable("The service is shutting down.")
        if not access_token or not isinstance(access_token, str):
            raise McpUnauthorized("Please sign in to continue.")

        statuses: List[int] = []

        async def record(response: httpx2.Response) -> None:
            # The SDK reports every HTTP failure the same way. Their statuses tell them apart.
            statuses.append(response.status_code)

        body_error: Optional[BaseException] = None
        try:
            async with AsyncExitStack() as stack:
                http = await stack.enter_async_context(
                    httpx2.AsyncClient(
                        headers={"Authorization": f"Bearer {access_token}"},
                        timeout=httpx2.Timeout(self.call_timeout, connect=self.connect_timeout),
                        verify=_certificates(),
                        event_hooks={"response": [record]},
                        **({"transport": self._transport} if self._transport else {}),
                    )
                )
                client = Client(
                    # The server keeps no sessions, so there is nothing to end with a DELETE.
                    streamable_http_client(self.url, http_client=http, terminate_on_close=False),
                    read_timeout_seconds=self.call_timeout,
                    client_info=Implementation(name="chronicai-api", version=settings.VERSION),
                    cache=None,  # Results are patient data; nothing is kept after the session.
                    # Our server uses the same SDK, so the version is known. Probing for it would cost
                    # a request per session, and the SDK waits a fixed 10 s for that probe.
                    mode=LATEST_MODERN_VERSION,
                )
                # No cancel scope around this: the client starts tasks here that outlive it,
                # which anyio does not allow. Each request has the call timeout instead.
                await stack.enter_async_context(client)
                session = McpSession(client, statuses, self.call_timeout)
                try:
                    yield session
                except BaseException as exc:
                    body_error = exc
                    raise
                finally:
                    session._closed = True
        except Exception as exc:
            if body_error is not None and _only(exc, body_error):
                raise body_error  # The caller's own error, not the connection's.
            raise _classify(exc, statuses) from None


class McpSession:
    """One patient's open connection. Create it with McpGateway.session()."""

    def __init__(self, client: Client, statuses: List[int], call_timeout: float):
        self._client = client
        self._statuses = statuses
        self._call_timeout = call_timeout
        self._tools: Optional[Dict[str, McpToolSpec]] = None
        self._validators: Dict[str, Draft202012Validator] = {}
        self._broken: Optional[McpClientError] = None
        self._closed = False

    async def list_tools(self) -> List[McpToolSpec]:
        """The server's tools, read from the server. Asked once per session."""
        if self._tools is None:
            listed = []
            cursor = None
            while True:
                page = await self._request(lambda: self._client.list_tools(cursor=cursor))
                listed.extend(page.tools)
                cursor = page.next_cursor
                if not cursor:
                    break
            self._tools = {tool.name: _spec(tool) for tool in listed}
            logger.info("MCP server offers %d tools", len(self._tools))
        return list(self._tools.values())

    async def call_tool(self, name: str, arguments: Optional[Dict[str, Any]] = None) -> McpToolResult:
        """
        Runs a tool the server offers. Only read-only tools are run, and only with arguments that
        match the tool's schema; anything else fails without reaching the server.
        """
        arguments = {} if arguments is None else arguments
        tools = {tool.name: tool for tool in await self.list_tools()}
        spec = tools.get(name) if isinstance(name, str) else None
        if spec is None:
            return _failure(str(name), f"There is no tool named {str(name)[:80]!r}. Available: {', '.join(sorted(tools))}.")
        if not spec.read_only:
            return _failure(name, "This tool can change data, and only read-only tools are run.")
        if not isinstance(arguments, dict):
            return _failure(name, "The arguments must be an object.")
        problem = self._check_arguments(spec, arguments)
        if problem:
            return _failure(name, f"Invalid arguments: {problem}")

        started = time.perf_counter()
        result = await self._request(lambda: self._client.call_tool(name, arguments))
        elapsed = time.perf_counter() - started
        if result.is_error:
            logger.info("MCP tool %s failed in %.2f s", name, elapsed)
            return _failure(name, _text(result) or "The tool failed.")
        if spec.output_schema is not None and not isinstance(result.structured_content, dict):
            logger.error("MCP tool %s returned no structured result", name)
            return _failure(name, "The tool returned a result in an unexpected format.")
        logger.info("MCP tool %s succeeded in %.2f s", name, elapsed)
        structured = result.structured_content if isinstance(result.structured_content, dict) else None
        return McpToolResult(tool=name, ok=True, data=structured, text=None if structured else _text(result) or None)

    def _check_arguments(self, spec: McpToolSpec, arguments: Dict[str, Any]) -> Optional[str]:
        validator = self._validators.get(spec.name)
        if validator is None:
            try:
                Draft202012Validator.check_schema(spec.input_schema)
            except SchemaError:
                return "the server published an invalid schema for this tool"
            validator = self._validators[spec.name] = Draft202012Validator(spec.input_schema)
        errors = sorted(validator.iter_errors(arguments), key=lambda e: list(e.path))
        if not errors:
            return None
        where = "/".join(str(part) for part in errors[0].path)
        return ((f"{where}: " if where else "") + errors[0].message)[:MAX_ERROR_LENGTH]

    async def _request(self, send):
        if self._closed:
            raise McpUnavailable("This MCP session has ended.")
        if self._broken is not None:
            raise self._broken
        try:
            with anyio.fail_after(self._call_timeout):
                return await send()
        except Exception as exc:
            self._broken = _classify(exc, self._statuses)
            raise self._broken from None


def _spec(tool: Any) -> McpToolSpec:
    annotations = tool.annotations
    return McpToolSpec(
        name=tool.name,
        title=tool.title or (annotations.title if annotations else None),
        description=tool.description or "",
        input_schema=tool.input_schema or {"type": "object"},
        output_schema=tool.output_schema,
        read_only=bool(annotations and annotations.read_only_hint),
    )


def _text(result: Any) -> str:
    return "\n".join(block.text for block in result.content if getattr(block, "type", None) == "text")


def _failure(tool: str, message: str) -> McpToolResult:
    return McpToolResult(tool=tool, ok=False, error=message[:MAX_ERROR_LENGTH])


def _leaves(exc: BaseException) -> List[BaseException]:
    if isinstance(exc, BaseExceptionGroup):
        return [leaf for inner in exc.exceptions for leaf in _leaves(inner)]
    return [exc]


def _only(exc: BaseException, wanted: BaseException) -> bool:
    return all(leaf is wanted for leaf in _leaves(exc))


def _classify(exc: BaseException, statuses: List[int]) -> McpClientError:
    """Turns whatever the SDK or httpx raised into one of two errors. Logs no details of the request."""
    leaves = _leaves(exc)
    for leaf in leaves:
        if isinstance(leaf, McpClientError):
            return leaf
    failed = [status for status in statuses if status >= 400]
    if failed and failed[-1] in (401, 403):
        logger.info("MCP server refused the sign-in")
        return McpUnauthorized("Your sign-in has expired. Please sign in again.")
    # Not answering a connection attempt is not being reachable, not being slow.
    if any(isinstance(leaf, (httpx2.ConnectError, httpx2.ConnectTimeout, ConnectionError)) for leaf in leaves):
        logger.error("MCP server could not be reached: %s", type(leaves[0]).__name__)
        return McpUnavailable("The health records service cannot be reached.")
    if any(
        isinstance(leaf, (TimeoutError, httpx2.TimeoutException))
        or (isinstance(leaf, MCPError) and leaf.code == REQUEST_TIMEOUT)  # The SDK's own read timeout
        for leaf in leaves
    ):
        logger.warning("MCP server did not answer in time")
        return McpUnavailable("The health records service did not answer in time.")
    if any(isinstance(leaf, (httpx2.TransportError, OSError)) for leaf in leaves):
        logger.error("MCP connection failed: %s", type(leaves[0]).__name__)
        return McpUnavailable("The health records service cannot be reached.")
    if failed:
        logger.error("MCP server answered with status %d", failed[-1])
    elif any(isinstance(leaf, MCPError) for leaf in leaves):
        logger.error("MCP server sent an error: %s", next(leaf for leaf in leaves if isinstance(leaf, MCPError)).code)
    else:
        logger.error("MCP connection failed: %s", ", ".join(type(leaf).__name__ for leaf in leaves))
    return McpUnavailable("The health records service is not working right now.")
