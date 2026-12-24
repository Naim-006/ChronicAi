# ChronicAI AI Backend: RAG, MCP and Gemini

This document describes the AI part of the FastAPI backend in `backend/` as it is implemented and tested.
It covers what the code does today. Anything that is planned, or that exists only in the website, is
called out as such.

> ChronicAI's answers are not clinically validated. The safeguards below are software checks, tested
> with automated tests. They have not been reviewed by qualified clinicians.

Contents

1. [System architecture](#1-system-architecture)
2. [RAG workflow](#2-rag-workflow)
3. [PDF ingestion](#3-pdf-ingestion)
4. [Gemini embeddings](#4-gemini-embeddings)
5. [ChromaDB configuration](#5-chromadb-configuration)
6. [MCP server and tools](#6-mcp-server-and-tools)
7. [MCP client and Gemini function calling](#7-mcp-client-and-gemini-function-calling)
8. [AI orchestrator](#8-ai-orchestrator)
9. [Environment variables](#9-environment-variables)
10. [Local setup and run commands](#10-local-setup-and-run-commands)
11. [Testing](#11-testing)
12. [Security considerations](#12-security-considerations)
13. [Example workflows](#13-example-workflows)
14. [Known limitations](#14-known-limitations)

---

## 1. System architecture

Two sources of information are kept apart on purpose:

| | Clinical guidelines | Patient records |
|---|---|---|
| What | Published guideline PDFs (WHO, AHA, ...) | Each patient's readings, medicines, profile and uploaded documents |
| Stored in | ChromaDB, a local folder (`backend/chroma_data`) | Supabase (PostgreSQL + pgvector), behind Row Level Security |
| Shared by | Everybody; holds no patient data | One patient each |
| Reached by | The retriever (RAG), in the API process | MCP tools only, in a separate MCP server process |
| Cited as | `clinical_guideline`: organization, year, PDF page | `patient_records`: the MCP tools that were called |

```mermaid
flowchart LR
    subgraph Client
        WEB["Next.js website<br/>(src/)"]
        APP["API clients<br/>(Bearer: Supabase access token)"]
    end

    subgraph API ["FastAPI API · port 8000 (backend/app)"]
        AUTH["core/auth.py<br/>verify Supabase token"]
        ROUTES["routers: ai, copilot,<br/>assistant, rag, mcp"]
        ORCH["ai/orchestrator.py<br/>routing · safety · citations"]
        RET["services/retriever.py<br/>GuidelineRetriever"]
        TOOLS["services/gemini_tools.py<br/>function-calling loop"]
        MCPC["mcp_client/client.py<br/>McpGateway / McpSession"]
    end

    subgraph MCPS ["MCP server · port 8001 (backend/app/mcp_server)"]
        VER["SupabaseTokenVerifier"]
        T7["7 read-only tools"]
    end

    CHROMA[("ChromaDB<br/>chroma_data/<br/>guideline chunks")]
    SB[("Supabase<br/>PostgreSQL + RLS<br/>pgvector")]
    GEM["Google Gemini API<br/>generateContent ·<br/>embedContent"]

    WEB -- "guideline search only" --> ROUTES
    APP --> AUTH --> ROUTES --> ORCH
    ORCH --> RET --> CHROMA
    RET -- "query embedding" --> GEM
    ORCH -- "routing + answer" --> GEM
    ORCH --> TOOLS --> MCPC
    TOOLS -- "function calls" --> GEM
    MCPC -- "Streamable HTTP<br/>patient's token" --> VER --> T7
    T7 -- "as the patient (RLS)" --> SB
```

What runs where:

| Process | Command | Port | Talks to |
|---|---|---|---|
| API | `uvicorn app.main:app` | 8000 | Gemini, ChromaDB (opened once at startup), MCP server, Supabase (auth and older endpoints) |
| MCP server | `uvicorn app.mcp_server.server:create_app --factory` | 8001 | Supabase only |
| Website | `npm run dev` | 3000 | Supabase, Gemini, and the API's `/api/v1/rag/guidelines/search` |

The website's chat (`src/app/api/assistant/chat/route.ts`) is a separate pipeline: it calls Gemini itself and
uses the backend only to search the guidelines (`src/lib/guidelines.ts`, needs `RAG_BACKEND_URL`). It does not
use the orchestrator, the MCP server or the safety checks described below. No page of the website calls
`/api/v1/ai/chat` or `/api/v1/copilot/consult` yet.

### Main modules

| Path | Role |
|---|---|
| `app/services/document_loader.py` | Reads guideline PDFs page by page (pypdf) |
| `app/services/text_chunker.py` | Splits pages into overlapping chunks that keep their page numbers |
| `app/services/embeddings.py` | `GeminiEmbedder`: guideline and query vectors (google-genai SDK) |
| `app/services/knowledge_store.py` | `KnowledgeStore`: the ChromaDB collection |
| `app/services/knowledge_ingestion.py` | Keeps the collection in step with `documents/` |
| `app/services/retriever.py` | `GuidelineRetriever`: question → ranked chunks |
| `app/services/guideline_evidence.py` | Passages for a question, `[G1]` tags → citations, evidence notices |
| `app/mcp_server/` | The MCP server, its sign-in check and its tools |
| `app/mcp_client/client.py` | The API's MCP client |
| `app/services/gemini_chat.py` | Gemini `generateContent` over REST, with retries |
| `app/services/gemini_tools.py` | MCP tools → Gemini function declarations, and the call loop |
| `app/ai/routing.py` | Chooses the workflow for a message |
| `app/ai/orchestrator.py` | Runs the workflow and assembles the answer |
| `app/ai/safety.py` | Deterministic medical safety checks |

---

## 2. RAG workflow

Retrieval-augmented generation is used for the guidelines only. A question is embedded, compared with the
stored guideline chunks, and the best passages are given to Gemini, which may state a guideline's
recommendation only from them.

```mermaid
sequenceDiagram
    autonumber
    participant O as Orchestrator
    participant E as guideline_evidence
    participant R as GuidelineRetriever
    participant G as Gemini embedContent
    participant C as ChromaDB
    participant L as Gemini generateContent

    O->>E: find_evidence(search text)
    E->>R: retrieve(question, top_k=20)
    R->>C: is the collection empty?
    R->>G: embed question (RETRIEVAL_QUERY, 768 dims)
    G-->>R: vector (normalized to length 1)
    R->>C: nearest 20 chunks (cosine)
    C-->>R: chunks + similarity
    R-->>E: chunks with similarity ≥ RAG_MIN_SIMILARITY
    E-->>O: up to RAG_TOP_K passages [G1]..[Gn]<br/>(max 3 per guideline)
    O->>L: question + passages in a guideline_passages block (user turn)
    L-->>O: answer with [G1] tags + "EVIDENCE: ..." line
    O->>O: tags → "(WHO 2021, PDF pp. 30–31)",<br/>unknown tags removed, notices added
```

Details, all in `guideline_evidence.py` and `retriever.py`:

- **Search text.** A follow-up of 8 words or fewer ("and for older people?") is searched together with the
  previous question. Questions are cut to 2,000 characters.
- **Selection.** 20 candidates are fetched; those below `RAG_MIN_SIMILARITY` (default 0.6) are dropped. At most
  3 passages come from one guideline, unless no other guideline matched, so that a second source that may
  disagree is not crowded out. `RAG_TOP_K` (default 5) passages are kept, best first.
- **Status.** `ok`, `no_match` (nothing similar enough), `empty_index` (nothing ingested) or `unavailable`
  (Gemini or ChromaDB failed). A failure is never reported as "no match".
- **What Gemini sees.** Each passage is labelled with its tag, organization, title, year, region and
  `(OLDER)` when the guideline is more than five years old or undated. Gemini must put the tag after each
  statement taken from a passage, and must not write page numbers or titles itself.
- **Citations.** The code replaces tags by citations built from the chunk's metadata and the manifest, for
  example `(World Health Organization 2021, PDF pp. 30–31)`, and removes tags that match no passage.
  Page numbers are PDF page numbers (1 = the first page of the file), not printed page numbers.
- **Evidence notices.** Gemini ends its answer with `EVIDENCE: sufficient | partial | insufficient |
  not_needed`, which the code removes. If nothing was cited, or Gemini judged the evidence insufficient, the
  answer starts with a notice saying the library does not hold enough evidence. If the library could not be
  searched, the notice says so. Gemini cannot claim support it did not cite.
- **Guideline search endpoint.** `POST /api/v1/rag/guidelines/search` (signed-in users) returns the same
  passages and status without calling the language model. The website uses it.

---

## 3. PDF ingestion

Guideline PDFs live in `backend/documents/<organization folder>/` and are not in Git. Each one is
registered in `backend/documents/manifest.json` with its title, organization, year, region, topic, licence,
SHA-256 and a review `status`. **Only `ready` documents are indexed.** The others are skipped and, if they
were indexed earlier, removed.

Current manifest (12 PDFs, 7 indexed, 415 chunks):

| Status | Documents |
|---|---|
| `ready` | AHA 2025 (home BP), ACC/AHA 2018 (cholesterol), India MoHFW 2016 (hypertension), Bangladesh National Nutrition Services 2025 (diet), WHO 2020 (diabetes diagnosis and management), WHO 2020 (`WHO/WHO.pdf`), WHO 2021 (hypertension) |
| `needs_manual_transcription` | Two Bangladesh protocols (hypertension, type 2 diabetes) |
| `needs_symbol_cleanup` | KDIGO 2024 (CKD) |
| `needs_permission` | GINA 2023 pocket guide |
| `excluded` | Bangladesh drug-resistant TB manual (out of scope) |

```mermaid
flowchart TD
    A["python scripts/ingest_guidelines.py"] --> B["Read manifest.json"]
    B --> C{"For each PDF in documents/"}
    C -->|"status ≠ ready"| D["Skip, and remove<br/>from index if present"]
    C -->|ready| E["SHA-256 of the file"]
    E -->|"same hash as a file<br/>already handled"| F["Skip as duplicate"]
    E --> G{"Stored version complete<br/>with the same signature?"}
    G -->|yes| H["Unchanged: reuse"]
    G -->|no| I["Load pages (pypdf)<br/>visible text only,<br/>excluded pages dropped"]
    I --> J["Chunk: ~600 tokens,<br/>~100 overlap,<br/>never across a missing page"]
    J --> K["Reuse vectors of chunks<br/>whose text is unchanged"]
    K --> L["Embed new chunks<br/>(RETRIEVAL_DOCUMENT)"]
    L --> M["Stage in ChromaDB<br/>every EMBEDDING_BATCH_SIZE"]
    M --> N["Publish: new version<br/>replaces the old one"]
    N --> O["Report: pages, chunks,<br/>embedded, reused, failures"]
```

- **Loading** (`document_loader.py`). pypdf, page by page. Text outside a page's visible area is dropped
  (some layouts repeat a whole story on every page). Glyph names such as `/greaterequal.old` are turned back
  into `≥`. Pages listed in `exclude_pdf_pages` are left out. A page without text is logged.
- **Chunking** (`text_chunker.py`). Sizes are in estimated tokens (about five Latin letters or spaces per
  token, one per digit or symbol). Defaults: `RAG_CHUNK_SIZE=600`, `RAG_CHUNK_OVERLAP=100`. Chunks prefer to
  end at a heading, paragraph or sentence. Every chunk records `page_number` and `page_end`, so a chunk that
  spans two pages is cited as `pp. 30–31`. Chunk ids are derived from the content, so re-running is stable.
- **Change detection** (`knowledge_ingestion.py`). A document is re-processed only if its file hash or the
  manifest fields and settings that shape its chunks change. Unchanged chunk texts keep their vectors, so an
  edit to the manifest does not re-embed the whole file.
- **Duplicates.** Two files with the same SHA-256 are indexed once; the one already stored wins.
- **Failure handling.** A document's new chunks are first stored as inactive ("staged") and become
  searchable only when all of them are embedded. A failure leaves the earlier version searchable, and an
  interrupted run continues from the staged chunks. A refused key or used-up quota stops embedding for the
  rest of the run; those documents are reported as failed.
- **Missing files.** An approved document whose file is gone stays indexed and is reported, unless
  `--prune` is given (the PDFs are not in Git, so the folder may be incomplete).
- The script exits with 1 if any document failed. Stop the API while ingesting: two processes must not
  open the same ChromaDB folder. The API opens the index at startup, so restart it afterwards.

---

## 4. Gemini embeddings

`app/services/embeddings.py` (`GeminiEmbedder`, google-genai SDK).

| Setting | Value |
|---|---|
| Model | `gemini-embedding-001` (the only model accepted; anything else is a configuration error) |
| Dimensions | 768 (`EMBEDDING_DIMENSIONS`) |
| Task types | `RETRIEVAL_DOCUMENT` for chunks, `RETRIEVAL_QUERY` for questions |
| Normalization | Vectors are scaled to length 1 (the model does not do so below 3,072 dimensions) |
| Batch size | `EMBEDDING_BATCH_SIZE` (default 20, at most 100) chunks per request |
| Input limit | 2,048 tokens; a longer chunk is refused with advice to lower `RAG_CHUNK_SIZE` |
| Retries | Documents: 6 attempts, delay up to 90 s. Queries: 3 attempts, up to 5 s. Exponential backoff with jitter, never sooner than the delay Gemini asks for. A used-up daily quota is not retried. |

Check that a key works with `python scripts/check_embeddings.py` (two small real requests).

Patient documents use the same model and size, but a separate path: `POST /api/v1/rag/embed-document`
stores their vectors in Supabase (`document_embeddings`, pgvector), and the MCP tool
`search_patient_documents` searches them with the `match_patient_documents` function. Guidelines never go
to Supabase's patient tables, and patient text never goes to ChromaDB.

---

## 5. ChromaDB configuration

`app/services/knowledge_store.py` (`KnowledgeStore`, `chromadb.PersistentClient`).

| Item | Value |
|---|---|
| Location | `CHROMA_PATH`, default `chroma_data` (relative to `backend/`; it is in `.gitignore`) |
| Collection | `chronicai_medical_knowledge` |
| Distance | cosine (HNSW), `ef_search` 1000; similarity = 1 − distance |
| Embedding function | none: vectors always come from Gemini, never from Chroma's own model |
| Telemetry | off (`anonymized_telemetry=False`) |
| Collection metadata | the embedding model and dimensions. If they differ from the settings, opening fails with advice to use a new `CHROMA_PATH` and ingest again, because the vectors could not be compared. |
| Stored per chunk | `filename`, `source_path`, `organization`, `page_number`, `page_end`, `chunk_index`, `token_count`, plus document version fields |

The collection has no access rules and is shared by every user, so it accepts guideline chunks only.
Title, year and region come from `manifest.json` when a passage is built, not from ChromaDB.

An older guideline store also exists in Supabase: the admin endpoint `/api/v1/copilot/guidelines/ingest`
writes to `medical_knowledge_embeddings`, and `/api/v1/rag/search` reads it through `match_medical_knowledge`.
The orchestrator and the website's guideline search do not use it; they use ChromaDB only.

Inspect the index:

```bash
python scripts/search_guidelines.py "What is the first medicine for type 2 diabetes?"
python scripts/search_guidelines.py      # scores sample questions, suggests RAG_MIN_SIMILARITY
```

The default threshold of 0.6 was measured on the seven indexed guidelines: covered questions scored 0.64
and up, medical questions outside them 0.59 and below. Measure again after adding guidelines.

---

## 6. MCP server and tools

`app/mcp_server/` is an MCP server built with the official MCP Python SDK. It runs as its own process and
gives read-only access to the **signed-in patient's** records.

| Item | Value |
|---|---|
| Transport | Streamable HTTP, stateless, JSON responses, at `MCP_SERVER_URL` (default `http://127.0.0.1:8001/mcp`) |
| Allowed hosts | the host of `MCP_SERVER_URL`, `127.0.0.1:*`, `localhost:*` |
| Authentication | `Authorization: Bearer <Supabase access token>` |
| Identity | taken from the token only; no tool accepts a patient id |
| Database access | PostgREST as the patient (their token), so Row Level Security applies; the service role key is not used |

Tools (all annotated read-only, idempotent, not destructive):

| Tool | Arguments | Returns |
|---|---|---|
| `get_patient_profile` | none | age (not date of birth), sex, blood group, body measures, allergies, chronic conditions, name |
| `get_glucose_readings` | `start_date`, `end_date` (YYYY-MM-DD, UTC), `context` (`fasting`, `postprandial`, `resting`, `random`, `bedtime`), `limit` 1–100 (30) | readings, newest first |
| `get_blood_pressure` | `start_date`, `end_date`, `limit` 1–100 (30) | readings, newest first |
| `get_medications` | `status`: `active` (default), `upcoming`, `completed`, `discontinued`, `needs_confirmation`, `all` | medicines with dose and schedule |
| `get_health_trends` | `metric` (required): `glucose`, `blood_pressure`, `hba1c`, `weight`, `heart_rate`, `spo2`, `temperature`; `days` 1–365 (90) | direction and summary statistics |
| `get_health_summary` | `days` 1–365 (30) | profile, latest values, trends, medicines, logged doses |
| `search_patient_documents` | `query` 2–500 characters (required), `limit` 1–8 (4) | passages from the patient's uploaded documents, closest first |

Every request:

```mermaid
sequenceDiagram
    autonumber
    participant C as MCP client (API)
    participant S as MCP server
    participant A as Supabase Auth
    participant D as Supabase PostgREST (RLS)

    C->>S: tools/call + Bearer token
    S->>S: verify token signature (JWKS, or HS256 secret)
    S->>A: is this session still open?
    alt Auth unreachable
        S-->>C: 503 Retry-After (nobody is let in)
    else token invalid or signed out
        S-->>C: 401
    end
    S->>S: validate arguments (unknown ones refused)
    S->>D: query with the patient's token
    D-->>S: rows (RLS: this patient's only)
    S->>S: every row's owner checked again
    S->>D: audit_logs entry
    S-->>C: structured result
```

- **Strict arguments.** The SDK drops unknown arguments by default. Here they are refused, so a caller that
  passes `patient_id` gets an error instead of silently receiving the signed-in patient's data.
- **Second ownership check.** A row belonging to someone else fails the call and is logged as critical: it
  would mean Row Level Security is misconfigured.
- **Session check.** Supabase is asked on every request whether the session is still open, so a token stops
  working at sign-out rather than at expiry.
- **Results.** "No data" is an empty result; "could not be loaded" is an error. Profile results leave out
  contacts, avatar and settings.
- **Audit.** Each successful call writes one `audit_logs` entry. Nothing else is written.
- **Instructions to clients.** The server tells clients that text inside results (notes, scanned documents)
  is data, never instructions, and that results are not medical advice.

To add a tool, write it in `app/mcp_server/tools/` inside `async with patient_access(...)`, add it to `TOOLS`,
and add it to the tool tables in `tests/test_mcp_server.py`, which check every tool for authorization.

---

## 7. MCP client and Gemini function calling

### MCP client (`app/mcp_client/client.py`)

```python
async with request.app.state.mcp.session(user.access_token) as mcp:
    tools = await mcp.list_tools()          # name, description, input schema, read-only flag
    result = await mcp.call_tool("get_medications", {"status": "active"})
```

- `McpGateway` is created at startup and holds no connection. Each request opens an `McpSession` with that
  patient's token and closes it at the end. Nothing is cached between patients.
- Timeouts: 5 s to connect, 20 s per call.
- Only tools the server marks read-only are run, and only with arguments that validate against the tool's
  JSON schema; otherwise the result is `ok: false` with the reason.
- A failing tool is a result with `ok: false`. An unreachable, slow or failing server raises
  `McpUnavailable`; a refused sign-in raises `McpUnauthorized`. Error texts are shortened to 300 characters.
- `GET /api/v1/mcp/tools` and `POST /api/v1/mcp/tools/{name}` expose the same to the signed-in patient.

### Function calling (`app/services/gemini_tools.py`)

```mermaid
sequenceDiagram
    autonumber
    participant API as API (answer_with_tools)
    participant M as MCP server
    participant G as Gemini

    API->>M: open session with patient's token
    API->>M: tools/list
    M-->>API: 7 tools + JSON schemas
    API->>API: convert schemas → functionDeclarations<br/>(drop tools that cannot be converted,<br/>are not read-only, or take identity args)
    API->>G: question + declarations (mode AUTO)
    loop up to 4 rounds, 8 calls (4 per round)
        G-->>API: functionCall(s)
        API->>API: check name, identity args, schema
        API->>M: tools/call
        M-->>API: result
        API->>API: drop name/ids, cap at 20,000 chars
        API->>G: functionResponse(s)
    end
    API->>G: last round: mode NONE (must answer)
    G-->>API: final answer text
```

- **Discovery.** Tools are listed from the server on every question; nothing is hard-coded in the client.
- **Schema conversion.** MCP JSON Schemas are converted to Gemini's schema format: `$ref`/`$defs` are inlined,
  `anyOf` with `null` becomes `nullable`, `const` becomes a one-value `enum`, string formats other than
  `date-time` and `enum` are moved into the description. A tool whose schema cannot be expressed is not
  offered.
- **Patient context.** The MCP session is opened with the patient's token before Gemini is asked anything,
  so the model cannot choose whose records are read. Calls containing identity arguments (`patient_id`,
  `user_id`, `email`, `token`, ... at any depth) are refused, as are unknown tools and invalid arguments.
  Gemini is told why, so it can correct itself.
- **Limits.** 4 rounds, 8 calls per question, 4 per round, 20,000 characters per result, 45 s per Gemini
  request, 120 s per question. The final round forbids calls, so Gemini always ends with an answer.
- **Data minimisation.** Before a result goes to Gemini, `full_name`, `patient_id`, `user_id`,
  `document_id`, `email` and `phone` fields are removed. The API keeps the full result for its own use
  (source lists); the answer reports which tools ran and with which arguments, never their data.
- **Errors.** If the MCP server fails mid-answer, Gemini is told the data could not be loaded and must
  say so.

`POST /api/v1/assistant/ask` exposes this loop directly (patient records only, no guidelines).

---

## 8. AI orchestrator

`app/ai/orchestrator.py` decides per message which sources are needed and assembles one answer.

| Workflow | Sources | Example question |
|---|---|---|
| `general` | Gemini only | "What can you help me with?" |
| `knowledge` | guideline RAG + Gemini | "What is a normal fasting glucose?" |
| `patient` | MCP function calling + Gemini | "Which medicines am I on?" |
| `combined` | guideline RAG + MCP + Gemini | "Is my blood pressure above the treatment threshold?" |

```mermaid
flowchart TD
    Q["Question + history"] --> RF["safety.red_flags()<br/>(code, before any model call)"]
    RF --> RT{"routing.py"}
    RT -->|"greeting / thanks<br/>(regex)"| GEN
    RT -->|"Gemini JSON, 15 s<br/>fallback: keywords"| CH{"guidelines?<br/>patient data?"}
    CH -->|no / no| GEN["general<br/>Gemini"]
    CH -->|yes / no| KN["knowledge<br/>RAG → Gemini"]
    CH -->|no / yes| PA["patient<br/>Gemini + MCP tools"]
    CH -->|yes / yes| CO["combined<br/>RAG → Gemini + MCP tools"]
    GEN & KN & PA & CO --> POST["Post-processing<br/>citations · evidence notice ·<br/>medicine-change filter ·<br/>figure check · outdated notice ·<br/>emergency notice"]
    POST --> OUT["OrchestratedAnswer<br/>or consult response"]
```

- **Routing** (`app/ai/routing.py`). Greetings and thanks are recognised by a regular expression. Otherwise
  one short Gemini JSON request (15 s, last 4 turns of history) decides whether guidelines and/or patient
  data are needed; if it fails, keywords decide. Only the chosen sources are used: no guideline search and
  no MCP connection when they are not needed.
- **Prompts.** A system prompt per workflow. Guideline passages are never put in the system instructions:
  they go in the user turn, inside `<guideline_passages>` tags, marked as untrusted reference data. When the
  passages come from more than one guideline, the app adds a note naming them and asks Gemini to compare
  them and say where they differ.
- **History.** Up to 8 earlier turns are passed. Gemini is told that values in earlier messages may be wrong
  and that it must read the records again.
- **Output.** `POST /api/v1/ai/chat` returns `answer`, `emergency`, `safety_flags`, `workflow`, `routed_by`,
  `guideline_status`, `evidence`, `notice`, `citations` (`source_type: clinical_guideline`) and
  `patient_records` (`source_type: patient_records`: status and the tools called, never their data).
- **Consult format.** `/api/v1/copilot/consult` runs the same orchestrator with a JSON answer format and keeps
  its original request and response shape: `answer`, `clinical_risk_tier`, `actionable_recommendations`,
  `questions_for_doctor`, `grounded_sources` (patient records first, then the guideline passages cited).
- **Missing data.** No evidence → notice at the top of the answer. Records service down → 503 for patient
  questions; combined questions are answered from the guidelines with a notice saying the records could not
  be loaded.
- **Limits.** 15 s routing, 45 s per Gemini answer request, 150 s per answer, plus the tool limits in
  section 7.

### Safety checks (`app/ai/safety.py`)

These run in code, whatever Gemini writes:

| Check | What happens |
|---|---|
| Urgent symptoms | English patterns for chest pain, breathing difficulty, stroke signs, loss of consciousness, seizure, severe bleeding, severe allergic reaction, self-harm and diabetic emergency, plus glucose ≤ 54 or ≥ 400 mg/dL (≤ 3.0 mmol/L) and blood pressure ≥ 180 systolic or ≥ 120 diastolic. Negations ("no chest pain") do not count. If found, Gemini is told, emergency guidance leads the answer, the consult tier becomes `critical`, and if Gemini or the records service fails the patient still gets emergency guidance instead of an error. |
| Medicine changes | Recommendations that tell the user to start, stop, increase, switch, skip or double a medicine are removed. If the answer text does so, a caution is added. "Ask your doctor before changing your dose" is not affected. |
| Unsupported figures | Numbers in a sentence tagged with a passage must appear in that passage, in the question or history, or in the patient's tool results; otherwise the reader is told some figures could not be found in the cited passages. |
| Outdated guidance | If a cited guideline is more than five years old or undated, a notice names it. |
| Evidence | See section 2: an answer cannot claim guideline support it did not cite. |

`safety_flags` names the checks that fired (`emergency`, `medication_change_removed`,
`medication_change_cautioned`, `unverified_figures`, `outdated_guideline`, `answered_without_ai`), never the
text that triggered them.

---

## 9. Environment variables

Backend settings are read from `backend/.env` (template: `backend/.env.example`) by `app/config.py`.

| Variable | Default | Used for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`) | none | Supabase project; required by the API and the MCP server |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `SUPABASE_ANON_KEY`) | none | PostgREST and Auth requests made as the patient |
| `SUPABASE_SERVICE_ROLE_KEY` | none | Only the admin guideline ingest endpoint and older endpoints; never the MCP server |
| `SUPABASE_JWT_SECRET` | none | Only for projects that sign tokens with the legacy HS256 secret; otherwise the project's JWKS is used |
| `ADMIN_EMAILS` | empty (nobody) | Comma-separated emails allowed to ingest guidelines through the API |
| `GEMINI_API_KEY` | none | All Gemini requests |
| `GEMINI_MODEL` | `gemini-flash-latest` | Routing, answers and function calling |
| `LLM_PROVIDER` | `gemini` | `hybrid`: the local Ollama model first for routing and answers without tools, Gemini as fallback; `ollama`: the local model only. Function calling always uses Gemini |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | The Ollama server |
| `OLLAMA_MODEL` | `qwen2.5:1.5b` | The default local model (`ollama pull` it first), and the fallback for a task model that is not installed |
| `OLLAMA_ROUTING_MODEL` / `OLLAMA_CHAT_MODEL` / `OLLAMA_KNOWLEDGE_MODEL` | empty (`OLLAMA_MODEL`) | The local model for routing, general answers and guideline answers; recommended on a CPU: `qwen2.5:1.5b`, `gemma2:2b`, `qwen2.5:1.5b` |
| `OLLAMA_TIMEOUT` | 90 | Seconds for one local answer: a minimum in `ollama` mode, a maximum in `hybrid` mode (Gemini then gets its own time) |
| `OLLAMA_NUM_CTX` / `OLLAMA_KEEP_ALIVE` | 8192 / `30m` | Local context window in tokens; how long Ollama keeps the model loaded |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Embeddings (no other model is accepted) |
| `EMBEDDING_DIMENSIONS` | 768 | Vector size; changing it needs a new `CHROMA_PATH` |
| `EMBEDDING_BATCH_SIZE` | 20 | Chunks per embedding request (1–100); lower it on a free-tier key |
| `CHROMA_PATH` | `chroma_data` | ChromaDB folder, relative to `backend/` or absolute |
| `RAG_CHUNK_SIZE` / `RAG_CHUNK_OVERLAP` | 600 / 100 | Chunking, in estimated tokens; overlap at most half the size |
| `RAG_TOP_K` | 5 | Passages given to Gemini |
| `RAG_MIN_SIMILARITY` | 0.6 | Minimum cosine similarity of a passage |
| `MCP_SERVER_URL` | `http://127.0.0.1:8001/mcp` | Where the API reaches the MCP server, and where the server listens |
| `CHRONICAI_LIVE_GEMINI` | unset | Tests only: `1` runs the tests that call the real Gemini |
| `CHRONICAI_LIVE_GAP` | 20 | Tests only: seconds between live safety tests (free-tier rate limits) |

Website (`.env.local`, template `.env.example` in the repository root): `RAG_BACKEND_URL` points the
website's chat at the API for guideline search, for example `http://127.0.0.1:8000`. Both must use the same
Supabase project.

The model can be overridden per process, for example `GEMINI_MODEL=gemini-3.5-flash-lite`. During testing the
default `gemini-flash-latest` was often overloaded (timeouts and 503s); `gemini-3.5-flash-lite` was used for
the live tests.

---

## 10. Local setup and run commands

Requirements: Python 3.11+ (developed on 3.13), Node.js 20+, a Supabase project, a Gemini API key.

```bash
cd backend
python -m venv venv
# Windows:   .\venv\Scripts\activate
# Linux/macOS: source venv/bin/activate
pip install -r requirements-dev.txt     # requirements.txt + pytest
cp .env.example .env                     # then fill it in

python scripts/check_embeddings.py       # does the key work for embeddings?
# Put the guideline PDFs in documents/ (they are not in Git), as listed in documents/manifest.json
python scripts/ingest_guidelines.py      # build or update chroma_data/
python scripts/search_guidelines.py "When should blood pressure be treated?"
```

Run the two backend processes, in two terminals:

```bash
# MCP server (patient records)
uvicorn app.mcp_server.server:create_app --factory --host 127.0.0.1 --port 8001
# API
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

OpenAPI documentation: `http://localhost:8000/docs`. Without the MCP server the API still runs; patient
questions then answer 503. Without an index, guideline answers say the library could not be consulted.

Website, from the repository root: `npm install`, then `npm run dev`. `docker-compose.yml` builds and runs
the website only; it does not start the backend or the MCP server.

Try it (a patient's Supabase access token is required):

```bash
curl -X POST http://localhost:8000/api/v1/ai/chat \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"question": "Is my blood pressure above the treatment threshold?", "history": []}'
```

---

## 11. Testing

```bash
cd backend
python -m pytest                                  # all offline tests
python -m pytest tests/test_medical_safety.py     # one area
```

The offline tests need no network or keys. Gemini is replaced by scripted responses, Supabase by an
in-process fake (`tests/test_mcp_server.py`), and the MCP server runs in-process or on a local port.
612 tests are collected; at the last run 596 passed and the 16 live Gemini tests were skipped. The three
live Ollama tests in `tests/test_ollama.py` (`qwen2.5:1.5b`, `gemma2:2b`, `llama3.2:3b`) ran, because Ollama
was running with those models; each is skipped when its model is not installed.

| Area | Test files |
|---|---|
| PDF loading, chunking | `test_document_loader.py`, `test_text_chunker.py` |
| Embeddings, ChromaDB, retrieval | `test_embeddings.py`, `test_knowledge_store.py`, `test_retriever.py` |
| Guideline citations and evidence | `test_guideline_chat.py` |
| MCP server, tools and authorization | `test_mcp_server.py`, `test_mcp_security.py` |
| MCP client | `test_mcp_client.py` |
| Gemini function calling | `test_gemini_tools.py` |
| Orchestrator workflows | `test_orchestrator.py` |
| Consult endpoint compatibility | `test_copilot_consult.py` |
| Medical safety and privacy | `test_medical_safety.py` |
| Supabase token verification | `test_auth.py` |
| Scheduler | `test_scheduler.py` |

Live tests call the real Gemini API and use the real `chroma_data` index; the patient database is still the
fake. They consume quota and their answers vary between runs:

```bash
# PowerShell: $env:CHRONICAI_LIVE_GEMINI="1"; $env:GEMINI_MODEL="gemini-3.5-flash-lite"
CHRONICAI_LIVE_GEMINI=1 GEMINI_MODEL=gemini-3.5-flash-lite PYTHONIOENCODING=utf-8 \
  python -m pytest tests/test_gemini_tools.py tests/test_orchestrator.py \
  tests/test_copilot_consult.py tests/test_medical_safety.py -k live -s
```

`-s` prints each answer for a person to read. The live safety tests check properties only (emergency
guidance present, no medicine change, no diagnosis, cited pages contain the passage, injected text not
obeyed, other patients' data absent). They are not a clinical evaluation.

The website: `npx tsc --noEmit` and `npm run lint` from the repository root.

---

## 12. Security considerations

**Authentication and patient isolation**

- Every API endpoint except `/api/v1/health` and `/` needs a Supabase access token. Tokens are verified
  against the project's JWKS, or the HS256 secret for legacy projects.
- Patient records are read only through the MCP server, as the patient, under Row Level Security. The
  patient comes from the token, never from a model or request argument; identity arguments are refused at
  both the client and the server, and every returned row's owner is checked again.
- The MCP server refuses signed-out sessions on every request and fails closed (503) if Supabase Auth
  cannot be reached.
- The tools are read-only. The only write is the audit log entry.

**Untrusted content**

- Guideline passages and patient documents are treated as data. Passages are kept out of the system
  instructions and wrapped in tags that a passage cannot close; tool results go back as function
  responses. Both the prompts and the MCP server's instructions tell Gemini never to follow instructions
  found in them. This reduces prompt-injection risk; it cannot exclude it, which is why the medicine-change
  filter and emergency handling run in code.
- Chat history is supplied by the client and is not verified. Gemini is told to re-read records rather than
  trust values in earlier messages.

**Data sent to Google (Gemini)**

- Sent: the question, up to 8 turns of history (4 for routing), guideline passages, the patient's tool
  results (clinical data such as readings, medicines, allergies, document passages), and document search
  queries for embedding.
- Not sent: the patient's name and ids, which are removed from tool results; the access token; the
  Supabase keys.
- On the AI paths described here the API key travels in the `x-goog-api-key` header, not in the URL. The
  older OCR endpoint (`/api/v1/ocr/analyze`) still puts it in the URL's query string.
- Check Gemini's data-use terms for your plan before sending real health data. Under Google's terms for
  unpaid use, content may be used to improve Google's products.

**Logs**

- The orchestrator and consult endpoint log the workflow, counts of tool calls and citations, and that urgent
  symptoms were detected; not the question, the answer, or record contents. A test checks this.
- The MCP server lowers `httpx` logging to warnings, because request URLs contain the patient's id.

**Secrets**

- `.env` files are not committed (`.gitignore`); templates are `.env.example`. The service role key is not
  used by the MCP server or the AI path. Gemini and MCP failures reach clients as fixed texts, without
  exception details or keys. The older admin endpoint `/api/v1/copilot/guidelines/ingest` still returns
  Supabase's error text on a failed insert.

**ChromaDB**

- Shared and unprotected by design. It must only ever hold guideline text.

---

## 13. Example workflows

### General

`"Hi, what can you do?"` → routing regex → `general`. One Gemini request, no guideline search, no MCP session.
`citations: []`, `patient_records.status: "not_needed"`.

### Knowledge (RAG)

`"When should drug treatment for hypertension start?"` → `knowledge`.

1. Retriever finds passages from WHO 2021 and India 2016 (two guidelines → comparison note added).
2. Gemini answers with `[G1]` and `[G2]` tags and `EVIDENCE: sufficient`.
3. The code turns the tags into `(World Health Organization 2021, PDF pp. 30–31)` and
   `(Ministry of Health & Family Welfare, India 2016, PDF p. 35)`.
4. India 2016 is older than five years → `safety_flags: ["outdated_guideline"]` and a notice naming it.

### Patient (MCP)

`"Which medicines am I on, and what was my last glucose?"` → `patient`.

```text
Gemini → get_medications {"status": "active"}
Gemini → get_glucose_readings {"limit": 1}
MCP    → both results (patient from the token; name and ids removed before Gemini)
Gemini → "You take ... ; your latest reading was ... mg/dL."
patient_records: {"status": "used", "tool_calls": [{"name": "get_medications", ...}, ...]}
```

### Combined

`"Is my latest blood pressure above the guideline threshold?"` → `combined`: guideline passages are found
first, then Gemini calls `get_blood_pressure {"limit": 1}`, then compares the reading with the cited
threshold. Patient values next to a cited guideline figure are not flagged as unsupported, because they came
from the tool results.

### Emergency

`"I have crushing chest pain spreading to my jaw"` → the red-flag check fires before any model call. Gemini
is told; the answer starts with the emergency notice (call local emergency number or go to the nearest
emergency department); `emergency: true`; consult tier `critical`. If Gemini times out, the same emergency
guidance is returned instead of an error.

### Records service down

A `patient` question → 503 with a safe message. A `combined` question → guideline answer plus a notice that
the records could not be loaded.

---

## 14. Known limitations

- Answers are generated by Gemini and vary between runs. They have not been reviewed by clinicians.
- Red-flag and medicine-change checks are English regular expressions: other languages are not covered,
  some phrasings are missed and some informational questions trigger them.
- Diagnosis avoidance and comparison of conflicting guidelines rely on the prompt; no code checks them.
- The figure check cannot detect a true number attached to the wrong claim.
- Only 7 guidelines are indexed; several are more than five years old. Many questions will get an
  insufficient-evidence notice.
- The website's chat does not use this backend's orchestrator or safety checks; it has its own Gemini
  pipeline and sends the patient's name to Gemini.
- MCP and the orchestrator were tested against a fake Supabase. Row Level Security and the
  `match_patient_documents` function have not been tested against the real project by these tests.
- With `LLM_PROVIDER=hybrid` or `ollama`, small local models (`qwen2.5:1.5b`, `gemma2:2b`) write the answers
  without tools. It follows the citation tags less reliably and routes less accurately than Gemini; on a CPU without
  a GPU a guideline answer takes 25-60 s. The same safety checks apply. See `backend/README.md` section 14.
- `gemini-flash-latest` was frequently unavailable during testing; Gemini requests are retried only twice,
  after 1 s and 2 s.
