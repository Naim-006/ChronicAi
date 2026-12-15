from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List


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
