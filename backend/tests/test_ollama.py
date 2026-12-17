"""
The local LLM (Ollama) and the hybrid choice between it and Gemini, in app.services.gemini_chat.

Ollama and Gemini are stood in for, except in test_live_local_inference, which asks the real local
model and is skipped when Ollama is not running or lacks the model.
"""
import asyncio
import json

import httpx
import pytest

from app.ai.routing import choose_route
from app.config import settings
from app.services import gemini_chat, ollama_chat
from app.services.gemini_chat import GeminiChatError, generate_json, generate_text, track_models
from app.services.ollama_chat import OllamaError


def gemini_text(value):
    return {"candidates": [{"content": {"role": "model", "parts": [{"text": value}]}}]}


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(gemini_chat, "_ollama_down_until", 0.0)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "unit-test-key")
    monkeypatch.setattr(settings, "OLLAMA_MODEL", "qwen2.5:1.5b")
    for name in ("OLLAMA_ROUTING_MODEL", "OLLAMA_CHAT_MODEL", "OLLAMA_KNOWLEDGE_MODEL"):
        monkeypatch.setattr(settings, name, "")


class Local:
    """Stands in for ollama_chat.chat and chat_json: answers, or raises, the next of `results`."""

    def __init__(self, monkeypatch, *results):
        self.results = list(results)
        self.budgets = []
        self.models = []
        monkeypatch.setattr(ollama_chat, "chat", self.text)
        monkeypatch.setattr(ollama_chat, "chat_json", self.json)

    def _next(self, timeout, model):
        self.budgets.append(timeout)
        self.models.append(model)
        result = self.results.pop(0)
        if isinstance(result, Exception):
            raise result
        return result

    async def text(self, system_prompt, contents, *, json_mode=False, temperature=0.3, timeout=None, model=None):
        return self._next(timeout, model)

    async def json(self, system_prompt, contents, *, timeout=None, model=None):
        return self._next(timeout, model)


class Remote:
    """Stands in for the Gemini API."""

    def __init__(self, monkeypatch, answer="from gemini"):
        self.calls = []
        self.answer = answer
        monkeypatch.setattr(gemini_chat, "_post", self)

    async def __call__(self, payload, timeout):
        self.calls.append(timeout)
        return gemini_text(self.answer)


TURN = [{"role": "user", "parts": [{"text": "Hello"}]}]


def run(coro):
    async def work():
        models = track_models()
        return await coro, models

    return asyncio.run(work())


def test_gemini_provider_never_calls_ollama(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "gemini")
    local, remote = Local(monkeypatch, "local"), Remote(monkeypatch)
    answer, models = run(generate_text("system", TURN))
    assert answer == "from gemini" and local.budgets == [] and models == ["gemini:" + settings.GEMINI_MODEL]


def test_hybrid_answers_locally_within_the_callers_time(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "hybrid")
    local, remote = Local(monkeypatch, "from ollama"), Remote(monkeypatch)
    answer, models = run(generate_text("system", TURN, timeout=45))
    assert answer == "from ollama" and remote.calls == []
    assert models == ["ollama:qwen2.5:1.5b"]
    assert local.budgets == [45]
    monkeypatch.setattr(settings, "OLLAMA_TIMEOUT", 20.0)
    local.results.append("again")
    run(generate_text("system", TURN, timeout=45))
    assert local.budgets[-1] == 20.0


def test_hybrid_falls_back_when_ollama_is_down_and_skips_it_for_a_while(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "hybrid")
    local = Local(monkeypatch, OllamaError("not reachable", unavailable=True), "from ollama")
    remote = Remote(monkeypatch)
    answer, models = run(generate_text("system", TURN, timeout=45))
    assert answer == "from gemini" and models == ["gemini:" + settings.GEMINI_MODEL]
    # Gemini gets the caller's whole time, not what Ollama left.
    assert remote.calls == [45]
    # The next request does not wait for Ollama again.
    answer, _ = run(generate_text("system", TURN, timeout=45))
    assert answer == "from gemini" and len(local.budgets) == 1


def test_hybrid_falls_back_after_a_slow_answer_but_tries_ollama_again(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "hybrid")
    local = Local(monkeypatch, OllamaError("no answer within 30 s"), {"guidelines": True, "patient_data": False})
    Remote(monkeypatch, json.dumps({"guidelines": False, "patient_data": False}))
    answer, _ = run(generate_json("system", TURN, timeout=45))
    assert answer == {"guidelines": False, "patient_data": False}
    answer, models = run(generate_json("system", TURN, timeout=45))
    assert answer == {"guidelines": True, "patient_data": False} and models == ["ollama:qwen2.5:1.5b"]


def test_hybrid_without_gemini_key_reports_the_local_failure(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "hybrid")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    Local(monkeypatch, OllamaError("The local model qwen2.5:1.5b is not installed.", unavailable=True))
    with pytest.raises(GeminiChatError, match="not installed"):
        run(generate_text("system", TURN))


def test_ollama_only_gives_the_local_model_its_own_time_and_never_calls_gemini(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "ollama")
    monkeypatch.setattr(settings, "OLLAMA_TIMEOUT", 90.0)
    local, remote = Local(monkeypatch, "from ollama", OllamaError("no answer within 90 s")), Remote(monkeypatch)
    answer, _ = run(generate_text("system", TURN, timeout=45))
    assert answer == "from ollama" and local.budgets == [90.0]
    with pytest.raises(GeminiChatError, match="local AI model"):
        run(generate_text("system", TURN, timeout=45))
    assert remote.calls == []


def test_llm_configured(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "LLM_PROVIDER", "gemini")
    assert not gemini_chat.llm_configured()
    monkeypatch.setattr(settings, "LLM_PROVIDER", "ollama")
    assert gemini_chat.llm_configured()


def test_routing_names_the_local_model(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "hybrid")
    Local(monkeypatch, {"guidelines": True, "patient_data": True})
    Remote(monkeypatch)
    route, _ = run(choose_route("Is my glucose in the recommended range?"))
    assert route.workflow == "combined" and route.decided_by == "ollama"


def use_task_models(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "hybrid")
    monkeypatch.setattr(settings, "OLLAMA_ROUTING_MODEL", "qwen2.5:1.5b")
    monkeypatch.setattr(settings, "OLLAMA_CHAT_MODEL", "llama3.2:3b")
    monkeypatch.setattr(settings, "OLLAMA_KNOWLEDGE_MODEL", "gemma2:2b")


def test_each_task_has_its_own_model_then_the_default():
    assert ollama_chat.models_for("chat") == ["qwen2.5:1.5b"]


def test_tasks_use_their_models(monkeypatch):
    use_task_models(monkeypatch)
    local = Local(monkeypatch, {"guidelines": True, "patient_data": False}, "hello", "per the passages")
    Remote(monkeypatch)
    route, models = run(choose_route("What is a normal fasting glucose?"))
    assert route.decided_by == "ollama" and models == ["ollama:qwen2.5:1.5b"]
    _, models = run(generate_text("system", TURN, task="chat"))
    assert models == ["ollama:llama3.2:3b"]
    _, models = run(generate_text("system", TURN, task="knowledge"))
    assert models == ["ollama:gemma2:2b"]
    assert local.models == ["qwen2.5:1.5b", "llama3.2:3b", "gemma2:2b"]


def test_a_missing_task_model_hands_the_task_to_the_default_model(monkeypatch):
    use_task_models(monkeypatch)
    local = Local(monkeypatch, OllamaError("The local model gemma2:2b is not installed.", missing_model=True), "from qwen")
    remote = Remote(monkeypatch)
    answer, models = run(generate_text("system", TURN, task="knowledge", timeout=45))
    assert answer == "from qwen" and models == ["ollama:qwen2.5:1.5b"] and remote.calls == []
    assert local.models == ["gemma2:2b", "qwen2.5:1.5b"]


def test_a_slow_task_model_goes_to_gemini_not_to_another_local_model(monkeypatch):
    use_task_models(monkeypatch)
    local = Local(monkeypatch, OllamaError("no answer within 45 s"), "unused")
    remote = Remote(monkeypatch)
    answer, models = run(generate_text("system", TURN, task="chat", timeout=45))
    assert answer == "from gemini" and local.models == ["llama3.2:3b"] and remote.calls == [45]


def test_status_names_the_model_each_task_uses(monkeypatch):
    use_task_models(monkeypatch)
    serve(monkeypatch, lambda request: httpx.Response(200, json={"models": [{"name": "qwen2.5:1.5b"}, {"name": "llama3.2:3b"}]}))
    assert asyncio.run(ollama_chat.status())["tasks"] == {"routing": "qwen2.5:1.5b", "chat": "llama3.2:3b", "knowledge": "qwen2.5:1.5b"}


def test_provider_setting_is_case_insensitive():
    assert type(settings)(LLM_PROVIDER=" Hybrid ").LLM_PROVIDER == "hybrid"


# ollama_chat itself, against a stand-in Ollama server


def serve(monkeypatch, handler):
    real = httpx.AsyncClient

    def client(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return real(*args, **kwargs)

    monkeypatch.setattr(ollama_chat.httpx, "AsyncClient", client)


def test_messages_follow_gemini_turns():
    contents = [
        {"role": "user", "parts": [{"text": "passages"}, {"text": "question"}]},
        {"role": "model", "parts": [{"text": "thinking", "thought": True}, {"text": "answer"}]},
        {"role": "user", "parts": [{"functionCall": {}}]},
    ]
    assert ollama_chat.to_messages("system", contents) == [
        {"role": "system", "content": "system"},
        {"role": "user", "content": "passages\n\nquestion"},
        {"role": "assistant", "content": "answer"},
    ]


def test_chat_sends_the_model_options_and_reads_the_answer(monkeypatch):
    seen = {}

    def handler(request):
        seen.update(json.loads(request.content))
        return httpx.Response(200, json={"message": {"role": "assistant", "content": ' {"guidelines": true} '}, "done": True})

    serve(monkeypatch, handler)
    assert asyncio.run(ollama_chat.chat_json("system", TURN, timeout=5)) == {"guidelines": True}
    assert seen["model"] == "qwen2.5:1.5b" and seen["format"] == "json" and seen["stream"] is False
    assert seen["options"]["num_ctx"] == settings.OLLAMA_NUM_CTX


@pytest.mark.parametrize(
    "response, message, unavailable",
    [
        (httpx.Response(404, json={"error": "model not found"}), "ollama pull qwen2.5:1.5b", True),
        (httpx.Response(500, json={"error": "out of memory"}), "out of memory", False),
        (httpx.Response(200, json={"message": {"content": "  "}}), "empty", False),
        (httpx.Response(200, json={"message": {"content": "not json"}}), "valid JSON", False),
        (httpx.Response(200, json={"message": {"content": "[1, 2]"}}), "JSON object", False),
    ],
)
def test_chat_failures_are_explained(monkeypatch, response, message, unavailable):
    serve(monkeypatch, lambda request: response)
    with pytest.raises(OllamaError, match=message) as caught:
        asyncio.run(ollama_chat.chat_json("system", TURN, timeout=5))
    assert caught.value.unavailable is unavailable


def test_chat_when_ollama_is_not_running(monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("connection refused")

    serve(monkeypatch, refuse)
    with pytest.raises(OllamaError, match="not reachable") as caught:
        asyncio.run(ollama_chat.chat("system", TURN, timeout=5))
    assert caught.value.unavailable
    status = asyncio.run(ollama_chat.status())
    assert status["reachable"] is False and status["model_installed"] is False


def test_chat_timeout(monkeypatch):
    def slow(request):
        raise httpx.ReadTimeout("timed out")

    serve(monkeypatch, slow)
    with pytest.raises(OllamaError, match="no answer within 5 s") as caught:
        asyncio.run(ollama_chat.chat("system", TURN, timeout=5))
    assert not caught.value.unavailable


def test_status_finds_the_model(monkeypatch):
    serve(monkeypatch, lambda request: httpx.Response(200, json={"models": [{"name": "qwen2.5:1.5b"}, {"name": "llama3.2:latest"}]}))
    assert asyncio.run(ollama_chat.status())["model_installed"] is True
    monkeypatch.setattr(settings, "OLLAMA_MODEL", "llama3.2")
    assert asyncio.run(ollama_chat.status())["model_installed"] is True
    monkeypatch.setattr(settings, "OLLAMA_MODEL", "mistral")
    assert asyncio.run(ollama_chat.status())["model_installed"] is False


# The real local models: the default one, Gemma 2 and Llama 3, each skipped when not installed

LIVE_MODELS = ["qwen2.5:1.5b", "gemma2:2b", "llama3.2:3b"]


@pytest.mark.parametrize("model", LIVE_MODELS)
def test_live_local_inference(monkeypatch, model):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "ollama")
    monkeypatch.setattr(settings, "OLLAMA_CHAT_MODEL", model)
    status = asyncio.run(ollama_chat.status())
    if not status["reachable"] or status["tasks"]["chat"] != model:
        pytest.skip(f"Ollama is not running at {status['base_url']} or lacks {model}")
    question = [{"role": "user", "parts": [{"text": "What is the capital of France?"}]}]
    answer, models = run(generate_json('Return only JSON: {"capital": "<city>"}', question, task="chat"))
    assert "paris" in str(answer.get("capital", "")).lower()
    assert models == [f"ollama:{model}"]
    text, _ = run(generate_text("Answer in one short sentence.", question, task="chat"))
    assert "paris" in text.lower()
