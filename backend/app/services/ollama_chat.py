"""
Calls a local LLM served by Ollama (https://ollama.com), for answers without tools: plain text or
JSON. app.services.gemini_chat decides when to use it (settings.LLM_PROVIDER) and falls back to
Gemini when it fails.

Requests take the same shape as Gemini's: a system prompt and `contents` turns with `parts`, so
callers need no change. Patient data sent here never leaves the machine running Ollama.

Each task can have its own local model (settings.OLLAMA_*_MODEL): a small, fast model to route
messages, another for conversation, another for answers grounded in guideline passages. A task
without its own model, or whose model is not installed, uses settings.OLLAMA_MODEL.
"""
import json
import logging
from typing import Any, Dict, List, Literal, Optional, Tuple

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# Seconds to connect. A local server either answers at once or is not running.
_CONNECT_TIMEOUT = 3.0

# routing: choosing the sources for a message (short JSON). chat: conversation without sources.
# knowledge: answers from guideline passages, and the website's chat.
Task = Literal["routing", "chat", "knowledge"]
TASKS: Tuple[Task, ...] = ("routing", "chat", "knowledge")


def models_for(task: Task) -> List[str]:
    """The local models to try for `task`, in order: its own model, then the default one."""
    own = {
        "routing": settings.OLLAMA_ROUTING_MODEL,
        "chat": settings.OLLAMA_CHAT_MODEL,
        "knowledge": settings.OLLAMA_KNOWLEDGE_MODEL,
    }[task].strip()
    return list(dict.fromkeys(model for model in (own, settings.OLLAMA_MODEL.strip()) if model))


class OllamaError(Exception):
    """
    No usable answer from the local model. The message is safe to show and names the cause.
    `unavailable` is True when Ollama is not running or lacks the model, rather than one slow or bad answer;
    `missing_model` when it lacks the model.
    """

    def __init__(self, message: str, *, unavailable: bool = False, missing_model: bool = False):
        super().__init__(message)
        self.unavailable = unavailable or missing_model
        self.missing_model = missing_model


def to_messages(system_prompt: str, contents: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    """Gemini `contents` as Ollama chat messages. Thoughts and non-text parts are left out."""
    messages = [{"role": "system", "content": system_prompt}] if system_prompt else []
    for turn in contents:
        text = "\n\n".join(
            str(part["text"]) for part in turn.get("parts", []) if isinstance(part, dict) and part.get("text") and not part.get("thought")
        )
        if text:
            messages.append({"role": "assistant" if turn.get("role") == "model" else "user", "content": text})
    return messages


async def chat(
    system_prompt: str,
    contents: List[Dict[str, Any]],
    *,
    json_mode: bool = False,
    temperature: float = 0.3,
    timeout: Optional[float] = None,
    model: Optional[str] = None,
) -> str:
    """`model`'s answer (default settings.OLLAMA_MODEL), within `timeout` seconds. Raises OllamaError."""
    timeout = settings.OLLAMA_TIMEOUT if timeout is None else timeout
    model = model or settings.OLLAMA_MODEL
    payload: Dict[str, Any] = {
        "model": model,
        "messages": to_messages(system_prompt, contents),
        "stream": False,
        "keep_alive": settings.OLLAMA_KEEP_ALIVE,
        "options": {"temperature": temperature, "num_ctx": settings.OLLAMA_NUM_CTX},
    }
    if json_mode:
        payload["format"] = "json"
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=min(_CONNECT_TIMEOUT, timeout))) as client:
            response = await client.post(f"{_base_url()}/api/chat", json=payload)
    except httpx.TimeoutException as exc:
        raise OllamaError(f"The local model gave no answer within {timeout:.0f} s.") from exc
    except httpx.TransportError as exc:
        raise OllamaError(f"Ollama is not reachable at {_base_url()} ({type(exc).__name__}).", unavailable=True) from exc
    if response.status_code == 404:
        raise OllamaError(
            f"The local model {model} is not installed. Run: ollama pull {model}", missing_model=True
        )
    if response.status_code != 200:
        raise OllamaError(f"Ollama returned status {response.status_code}: {_error_text(response)}")
    try:
        body = response.json()
        text = str(body["message"]["content"]).strip()
    except (ValueError, KeyError, TypeError) as exc:
        raise OllamaError("Ollama returned an answer that could not be read.") from exc
    if not text:
        raise OllamaError("The local model returned an empty answer.")
    if body.get("done_reason") == "length":
        logger.warning("The local model's answer was cut off at its length limit")
    return text


async def chat_json(
    system_prompt: str, contents: List[Dict[str, Any]], *, timeout: Optional[float] = None, model: Optional[str] = None
) -> Dict[str, Any]:
    """A JSON object answer. Raises OllamaError if the model returns anything else."""
    text = await chat(system_prompt, contents, json_mode=True, temperature=0.2, timeout=timeout, model=model)
    try:
        answer = json.loads(text, strict=False)
    except ValueError as exc:
        raise OllamaError("The local model did not return valid JSON.") from exc
    if not isinstance(answer, dict):
        raise OllamaError("The local model did not return a JSON object.")
    return answer


async def answer_for_task(
    task: Task,
    system_prompt: str,
    contents: List[Dict[str, Any]],
    *,
    json_mode: bool = False,
    timeout: Optional[float] = None,
) -> Tuple[Any, str]:
    """
    The answer of the task's model, and that model's name: a dict in JSON mode, text otherwise.
    A model that is not installed passes the task to the next one (see models_for); a slow or bad
    answer does not, since another local model would take as long. Raises OllamaError.
    """
    models = models_for(task)
    for index, model in enumerate(models):
        try:
            if json_mode:
                return await chat_json(system_prompt, contents, timeout=timeout, model=model), model
            return await chat(system_prompt, contents, temperature=0.3, timeout=timeout, model=model), model
        except OllamaError as exc:
            if not exc.missing_model or index == len(models) - 1:
                raise
            logger.warning("Local model %s for %s is not installed; using %s", model, task, models[index + 1])
    raise OllamaError("No local model is configured.", unavailable=True)


async def status() -> Dict[str, Any]:
    """Whether Ollama is reachable, and which model answers each task. Never raises."""
    info: Dict[str, Any] = {"base_url": _base_url(), "model": settings.OLLAMA_MODEL, "reachable": False, "model_installed": False}
    try:
        async with httpx.AsyncClient(timeout=_CONNECT_TIMEOUT) as client:
            response = await client.get(f"{_base_url()}/api/tags")
            response.raise_for_status()
            installed = [item.get("name", "") for item in response.json().get("models", [])]
    except (httpx.HTTPError, ValueError, AttributeError) as exc:
        info["error"] = type(exc).__name__
        return info
    info["reachable"] = True
    info["model_installed"] = _installed(settings.OLLAMA_MODEL, installed)
    # The model each task will actually use: its own if installed, else the next one.
    info["tasks"] = {
        task: next((model for model in models_for(task) if _installed(model, installed)), None) for task in TASKS
    }
    return info


async def warm_up() -> None:
    """
    Loads the routing model into memory, as every question starts with it, so that the first one does
    not wait for it. Other task models load when first used. Never raises.
    """
    model = models_for("routing")[0]
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(settings.OLLAMA_TIMEOUT, connect=_CONNECT_TIMEOUT)) as client:
            response = await client.post(
                f"{_base_url()}/api/generate", json={
                    "model": model,
                    "keep_alive": settings.OLLAMA_KEEP_ALIVE,
                    # The same context size as the answers, or Ollama loads the model again for the first one.
                    "options": {"num_ctx": settings.OLLAMA_NUM_CTX},
                }
            )
        if response.status_code == 200:
            logger.info("Local model %s is loaded", model)
        else:
            logger.warning("Local model %s could not be loaded: status %d %s", model, response.status_code, _error_text(response))
    except httpx.HTTPError as exc:
        logger.warning("Ollama is not reachable at %s (%s); answers will use Gemini where allowed", _base_url(), type(exc).__name__)


def _installed(model: str, installed: List[str]) -> bool:
    # "qwen2.5" means "qwen2.5:latest".
    wanted = model if ":" in model else f"{model}:latest"
    return wanted in installed or model in installed


def _base_url() -> str:
    return settings.OLLAMA_BASE_URL.rstrip("/")


def _error_text(response: httpx.Response) -> str:
    try:
        return str(response.json().get("error", ""))[:200]
    except (ValueError, AttributeError):
        return response.text[:200]
