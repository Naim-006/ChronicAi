import os
import sys

# Tests stand in for Gemini; a local LLM_PROVIDER setting in backend/.env must not send them to
# Ollama. Environment variables take precedence over .env. test_ollama sets the provider itself.
os.environ["LLM_PROVIDER"] = "gemini"
# Offline tests stand in for Gemini's HTTP API but still need a key to be set, so a fresh clone
# without backend/.env passes too. Live runs (CHRONICAI_LIVE_GEMINI=1) keep the real key.
if os.environ.get("CHRONICAI_LIVE_GEMINI") != "1":
    os.environ["GEMINI_API_KEY"] = "offline-test-key"

# Ensure backend root is on sys.path regardless of where pytest is invoked
backend_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_root not in sys.path:
    sys.path.insert(0, backend_root)
