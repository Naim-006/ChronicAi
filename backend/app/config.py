from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List, Literal


class Settings(BaseSettings):
    PROJECT_NAME: str = "ChronicAI Clinical Backend"
    VERSION: str = "2.0.0"
    API_V1_STR: str = "/api/v1"
    
    # Supabase Configuration (the NEXT_PUBLIC_ names are shared with the frontend)
    SUPABASE_URL: str = Field(
        "", validation_alias=AliasChoices("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL")
    )
    SUPABASE_ANON_KEY: str = Field(
        "", validation_alias=AliasChoices("SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY")
    )
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    # Only for projects that sign tokens with the legacy HS256 secret. Projects on
    # asymmetric signing keys are verified against the project's public JWKS.
    SUPABASE_JWT_SECRET: str = ""

    # Comma-separated emails allowed to change the shared guideline knowledge base
    ADMIN_EMAILS: str = ""
    
    # AI / LLM Configuration
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-flash-latest"
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-001"
    EMBEDDING_DIMENSIONS: int = 768
    # Chunks per request. A request larger than the account's tokens-per-minute limit never succeeds.
    EMBEDDING_BATCH_SIZE: int = 20

    # Local LLM (Ollama), for answers without tools: message routing, general and guideline answers.
    # Questions about the patient's own records always use Gemini function calling.
    #   gemini  Gemini only (the default)
    #   hybrid  Ollama first; Gemini when Ollama fails, is too slow or is not running
    #   ollama  Ollama only, for answers without tools; no Gemini fallback
    LLM_PROVIDER: Literal["gemini", "hybrid", "ollama"] = "gemini"
    OLLAMA_BASE_URL: str = "http://127.0.0.1:11434"
    # The default local model, and the fallback for a task whose own model is not installed
    OLLAMA_MODEL: str = "qwen2.5:1.5b"
    # The local model for each task; empty means OLLAMA_MODEL. Routing: a short JSON decision on every
    # message. Chat: conversation without sources. Knowledge: answers from guideline passages.
    OLLAMA_ROUTING_MODEL: str = ""
    OLLAMA_CHAT_MODEL: str = ""
    OLLAMA_KNOWLEDGE_MODEL: str = ""
    # Seconds for one local answer. In "ollama" mode at least this long; in "hybrid" mode at most,
    # and Gemini, if Ollama fails, then gets its own time.
    OLLAMA_TIMEOUT: float = 90.0
    # Context window in tokens: room for the system prompt, guideline passages and history.
    OLLAMA_NUM_CTX: int = 8192
    # How long Ollama keeps the model in memory after a request
    OLLAMA_KEEP_ALIVE: str = "30m"

    @field_validator("LLM_PROVIDER", mode="before")
    @classmethod
    def _provider_lowercase(cls, value):
        return value.strip().lower() if isinstance(value, str) else value

    # Folder of the guideline vector database. A relative path starts at backend/.
    CHROMA_PATH: str = "chroma_data"

    # Guideline chunking, in estimated tokens. The overlap may be at most half the size.
    RAG_CHUNK_SIZE: int = 600
    RAG_CHUNK_OVERLAP: int = 100

    # Guideline retrieval: how many chunks to return, and the cosine similarity they need.
    # Measured on the first 7 guidelines: covered questions scored 0.64 and up, medical questions
    # outside them 0.59 and below. Measure again with scripts/search_guidelines.py after big changes.
    RAG_TOP_K: int = 5
    RAG_MIN_SIMILARITY: float = 0.6
    
    # Public address of the MCP server (app/mcp_server), as its clients reach it
    MCP_SERVER_URL: str = "http://127.0.0.1:8001/mcp"

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://chronicai.health",
    ]

    model_config = SettingsConfigDict(case_sensitive=True, env_file=".env", extra="ignore")


settings = Settings()
