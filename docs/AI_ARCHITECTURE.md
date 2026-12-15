# AI Architecture

ChronicAI uses Google Gemini for all language and embedding tasks. There are two AI paths today.

## 1. Backend: guideline RAG + MCP + orchestrator (`backend/`)

Full description, diagrams and examples: **[RAG_MCP_ARCHITECTURE.md](RAG_MCP_ARCHITECTURE.md)**.

```mermaid
flowchart TD
    Q["Question + history"] --> RF["Red-flag check (code)"]
    RF --> RT{"Routing"}
    RT --> GEN["general: Gemini"]
    RT --> KN["knowledge: ChromaDB guideline passages → Gemini"]
    RT --> PA["patient: Gemini ⇄ MCP tools → Supabase (RLS)"]
    RT --> CO["combined: guidelines + MCP tools → Gemini"]
    GEN & KN & PA & CO --> POST["Citations · evidence notice · medicine-change filter ·<br/>figure check · outdated notice · emergency notice"]
```

- Guidelines: PDFs → pypdf pages → ~600-token chunks → `gemini-embedding-001` (768 dimensions) → ChromaDB
  (cosine). Answers cite organization, year and PDF page.
- Patient records: only through the MCP server's 7 read-only tools, with the patient taken from their
  Supabase access token.
- Endpoints: `POST /api/v1/ai/chat`, `POST /api/v1/copilot/consult` (same orchestrator, consult format),
  `POST /api/v1/assistant/ask` (records only).

## 2. Website chat (`src/app/api/assistant/chat/route.ts`)

A separate Next.js route that builds its own prompt from the patient's profile and documents and calls
Gemini directly. It fetches guideline passages from the backend (`POST /api/v1/rag/guidelines/search`,
configured with `RAG_BACKEND_URL`) and cites them. It has its own keyword red-flag list. It does not use the
backend orchestrator, MCP server or the backend's safety checks.

## Safety rules

Both paths instruct Gemini not to diagnose, not to start, stop or change medicines, and to send people with
urgent symptoms to emergency care. On the backend path these are also enforced in code (see section 8 of
[RAG_MCP_ARCHITECTURE.md](RAG_MCP_ARCHITECTURE.md#8-ai-orchestrator)). Neither path has been clinically
validated.
