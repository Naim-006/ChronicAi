"""
Calls the configured chat model: for a JSON answer, for a plain-text answer, or for raw content
(function calling).

JSON and plain-text answers follow settings.LLM_PROVIDER: Gemini, the local Ollama model, or
Ollama first with Gemini as the fallback ("hybrid"). Function calling always uses Gemini.
"""
import asyncio
import contextvars
import json
import logging
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple, TypeVar

import httpx

from app.config import settings
from app.services import ollama_chat
from app.services.ollama_chat import OllamaError, Task

logger = logging.getLogger(__name__)

_TRANSIENT_STATUS = {429, 500, 502, 503, 504}
_ATTEMPTS = 3
# Seconds for all attempts together. People are waiting for the answer.
_TOTAL_TIMEOUT = 60
_UNAVAILABLE = "The AI service is temporarily unavailable. Please try again."


# In hybrid mode, seconds to skip Ollama after it was unreachable or without the model, so that every
# request does not wait for it again.
OLLAMA_RETRY_AFTER = 30.0
_ollama_down_until = 0.0
# The models that answered during the current request, such as "ollama:qwen2.5:1.5b".
_models_used: contextvars.ContextVar[Optional[List[str]]] = contextvars.ContextVar("models_used", default=None)

T = TypeVar("T")


class GeminiChatError(Exception):
    """No usable answer. The message is safe to show."""


def track_models() -> List[str]:
    """Starts recording which models answer in this request; returns the list they are added to."""
    used: List[str] = []
    _models_used.set(used)
    return used


def last_model() -> Optional[str]:
    """The model that answered last in this request, if track_models was called."""
    used = _models_used.get()
    return used[-1] if used else None


def llm_configured() -> bool:
    """Whether answers without tools can be given at all."""
    return bool(settings.GEMINI_API_KEY) or settings.LLM_PROVIDER in ("hybrid", "ollama")


def _record(model: str) -> None:
    used = _models_used.get()
    if used is not None:
        used.append(model)


async def _local_first(
    local: Callable[[float], Awaitable[Tuple[T, str]]], remote: Callable[[Optional[float]], Awaitable[T]], timeout: Optional[float]
) -> T:
    """
    The answer from Ollama or Gemini, as settings.LLM_PROVIDER says. In hybrid mode Ollama gets the
    caller's time (at most OLLAMA_TIMEOUT), and Gemini, if Ollama fails, the caller's time again: a
    shared budget left too little for either on a CPU. The orchestrator's limit per answer still applies.
    Raises GeminiChatError.
    """
    global _ollama_down_until
    provider = settings.LLM_PROVIDER
    if provider == "gemini":
        return await remote(timeout)
    fallback = provider == "hybrid" and bool(settings.GEMINI_API_KEY)
    if fallback and time.monotonic() < _ollama_down_until:
        return await remote(timeout)

    if fallback:
        budget = min(settings.OLLAMA_TIMEOUT, timeout if timeout is not None else _TOTAL_TIMEOUT)
    else:
        # The callers' timeouts are set for Gemini; a local model on a CPU needs longer, and there is no fallback to wait for.
        budget = max(timeout or 0.0, settings.OLLAMA_TIMEOUT)
    try:
        answer, model = await local(budget)
    except OllamaError as exc:
        if not fallback:
            logger.warning("Local model failed: %s", exc)
            raise GeminiChatError(f"The local AI model could not answer. {exc}") from None
        if exc.unavailable:
            _ollama_down_until = time.monotonic() + OLLAMA_RETRY_AFTER
        logger.warning("Local model failed (%s); falling back to Gemini", exc)
        return await remote(timeout)
    _record(f"ollama:{model}")
    return answer


async def generate_json(
    system_prompt: str, contents: List[Dict[str, Any]], *, timeout: Optional[float] = None, task: Task = "chat"
) -> Dict[str, Any]:
    """`task` chooses the local model (ollama_chat.models_for); Gemini answers every task with one model."""
    return await _local_first(
        lambda budget: ollama_chat.answer_for_task(task, system_prompt, contents, json_mode=True, timeout=budget),
        lambda remaining: _gemini_json(system_prompt, contents, timeout=remaining),
        timeout,
    )


async def generate_text(
    system_prompt: str, contents: List[Dict[str, Any]], *, timeout: Optional[float] = None, task: Task = "chat"
) -> str:
    """A plain-text answer, without tools. `task` chooses the local model."""
    return await _local_first(
        lambda budget: ollama_chat.answer_for_task(task, system_prompt, contents, timeout=budget),
        lambda remaining: _gemini_text(system_prompt, contents, timeout=remaining),
        timeout,
    )


async def _gemini_json(
    system_prompt: str, contents: List[Dict[str, Any]], *, timeout: Optional[float] = None
) -> Dict[str, Any]:
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    return _parse(await generate_content(payload, timeout=timeout))


async def _gemini_text(
    system_prompt: str, contents: List[Dict[str, Any]], *, timeout: Optional[float] = None
) -> str:
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.3},
    }
    return response_text(await generate_content(payload, timeout=timeout))


def response_text(body: Dict[str, Any]) -> str:
    """The answer's text, without thoughts. Raises GeminiChatError if there is none, as when it was blocked."""
    try:
        parts = body["candidates"][0]["content"]["parts"]
        text = "".join(part.get("text", "") for part in parts if not part.get("thought")).strip()
    except (KeyError, IndexError, TypeError, AttributeError):
        text = ""
    if not text:
        logger.warning("Gemini returned no text")
        raise GeminiChatError("The AI service did not return a usable answer. Please try again.")
    return text


async def generate_content(payload: Dict[str, Any], *, timeout: Optional[float] = None) -> Dict[str, Any]:
    """
    One generateContent request, retried on transient failures, within `timeout` seconds for all
    attempts. Returns Gemini's response body. Raises GeminiChatError with a message safe to show.
    """
    if not settings.GEMINI_API_KEY:
        raise GeminiChatError("The AI service is not configured.")
    # No request may take longer than _TOTAL_TIMEOUT, whatever the caller asks for.
    timeout = _TOTAL_TIMEOUT if timeout is None else min(timeout, _TOTAL_TIMEOUT)
    try:
        async with asyncio.timeout(timeout):
            body = await _post(payload, timeout)
    except TimeoutError as exc:
        logger.warning("Gemini chat gave no answer within %.0f s", timeout)
        raise GeminiChatError(_UNAVAILABLE) from exc
    _record(f"gemini:{settings.GEMINI_MODEL}")
    return body


async def _post(payload: Dict[str, Any], timeout: float) -> Dict[str, Any]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_MODEL}:generateContent"
    async with httpx.AsyncClient(timeout=timeout) as client:
        for attempt in range(1, _ATTEMPTS + 1):
            try:
                # In a header, because URLs end up in logs.
                response = await client.post(url, json=payload, headers={"x-goog-api-key": settings.GEMINI_API_KEY})
            except httpx.TransportError as exc:
                problem, transient = type(exc).__name__, True
            else:
                if response.status_code == 200:
                    try:
                        return response.json()
                    except ValueError as exc:
                        raise GeminiChatError("The AI service did not return a usable answer. Please try again.") from exc
                problem = f"status {response.status_code}: {response.text[:300]}"
                transient = response.status_code in _TRANSIENT_STATUS
            logger.warning("Gemini chat attempt %d failed, %s", attempt, problem)
            if not transient or attempt == _ATTEMPTS:
                break
            await asyncio.sleep(attempt)
    raise GeminiChatError(_UNAVAILABLE)


def _parse(body: Dict[str, Any]) -> Dict[str, Any]:
    try:
        parts = body["candidates"][0]["content"]["parts"]
        answer = json.loads("".join(part.get("text", "") for part in parts if not part.get("thought")), strict=False)
        if not isinstance(answer, dict):
            raise ValueError("not an object")
        return answer
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        # Also the case when Gemini blocks an answer. The text itself may be personal, so it is not logged.
        logger.warning("Gemini chat returned no usable answer (%s)", type(exc).__name__)
        raise GeminiChatError("The AI service did not return a usable answer. Please try again.") from exc
