"""Calls the configured Gemini chat model: for a JSON answer, or for raw content (function calling)."""
import asyncio
import json
import logging
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

_TRANSIENT_STATUS = {429, 500, 502, 503, 504}
_ATTEMPTS = 3
# Seconds for all attempts together. People are waiting for the answer.
_TOTAL_TIMEOUT = 60
_UNAVAILABLE = "The AI service is temporarily unavailable. Please try again."


class GeminiChatError(Exception):
    """No usable answer. The message is safe to show."""


async def generate_json(
    system_prompt: str, contents: List[Dict[str, Any]], *, timeout: Optional[float] = None
) -> Dict[str, Any]:
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    return _parse(await generate_content(payload, timeout=timeout))


async def generate_text(
    system_prompt: str, contents: List[Dict[str, Any]], *, timeout: Optional[float] = None
) -> str:
    """A plain-text answer, without tools."""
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
            return await _post(payload, timeout)
    except TimeoutError as exc:
        logger.warning("Gemini chat gave no answer within %.0f s", timeout)
        raise GeminiChatError(_UNAVAILABLE) from exc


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
