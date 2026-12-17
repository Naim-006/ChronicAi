<div align="center">

# 🩺 ChronicAI · Lifelong Health Intelligence & Clinical Copilot 
### *Your Entire Medical Life. Synthesized, Grounded & Patient-First.*

[![Next.js 16](https://img.shields.io/badge/Next.js-16.4.6_App_Router-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19.0.0-61DAFB?style=for-the-badge&logo=react)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_Clinical_Backend-009688?style=for-the-badge&logo=fastapi)](https://fastapi.tiangolo.com/)
[![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP_Server-10B981?style=for-the-badge)](https://modelcontextprotocol.io/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_%2B_pgvector_%2B_RLS-3ECF8E?style=for-the-badge&logo=supabase)](https://supabase.com/)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-Vision_OCR_%26_Embeddings-8E75C2?style=for-the-badge&logo=google)](https://deepmind.google/technologies/gemini/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=for-the-badge&logo=tailwind-css)](https://tailwindcss.com/)

<p align="center">
  <b>Production-grade personal health intelligence platform unifying fragmented medical histories, bilingual handwritten prescription OCR, longitudinal biomarker analytics, a 3-portal clinical ecosystem (Patient, BMDC Doctor, Admin), dual-store RAG, and a patient-scoped Model Context Protocol (MCP) server.</b>
</p>

[Live App](https://chronic-ai.vercel.app) · [API & System Docs](https://chronic-ai.vercel.app/docs) · [Architecture](#-system-architecture) · [MCP & RAG Engine](#-mcp-server--dual-store-rag) · [Quickstart](#-getting-started)

---

</div>

## 📌 Problem & Motivation

Chronic conditions (diabetes, hypertension, cardiovascular disease, CKD) require continuous longitudinal tracking, yet patient care is often fragmented across:
1. **Paper-Based Silos**: Loose handwritten prescriptions (often mixed Bengali–English) and diagnostic PDFs scattered across clinics.
2. **Ungrounded Consumer AI**: Generic chatbots hallucinate medical advice or lack access to the patient's real lab values and medication history.
3. **Polypharmacy & Adherence Gaps**: Complex dosing schedules and missed drug–allergy contraindications.
4. **Disconnected Doctor Handovers**: Physicians lack concise, verified pre-visit clinical briefs during short consultations.

**ChronicAI solves this** with an end-to-end, patient-owned clinical operating system spanning a **Patient Portal**, **BMDC-Verified Doctor Portal**, and **Admin Governance Portal**.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    subgraph Portals ["Client Layer · Next.js 16 & React 19"]
        PATIENT["Patient Portal\n(Dashboard, Vault, Meds, Vitals, Copilot, QR Share)"]
        DOCTOR["BMDC Doctor Portal\n(Queue, QR Scan, Pre-Visit Briefs, Google OAuth)"]
        ADMIN["Admin Portal\n(Doctor Verification, Directory Crawler, Legal Docs)"]
        RT["Supabase Realtime\n(Live Notifications & Multi-Device Sync)"]
    end

    subgraph NextAPI ["Next.js 16 API Routes"]
        OCR["/api/records/analyze\n(Gemini Vision OCR + Biomarker Normalizer)"]
        COPILOT["/api/assistant/chat & /tts\n(Grounded Copilot + 12-Action CRUD + Edge TTS)"]
        SCRAPER["BD Doctor Directory Crawler\n(HTML & JSON-API Pagination + Diff-Upsert)"]
    end

    subgraph PyBackend ["Python Clinical Backend (FastAPI + MCP)"]
        ORCH["AI Orchestrator & Router\n(general | knowledge | patient | combined)"]
        CHROMA[("ChromaDB\nClinical Guidelines Vector Store")]
        GATEWAY["McpGateway Client\n(streamable_http_client)"]
        MCP["ChronicAI MCP Server (:8001/mcp)\n7 Read-Only Tools + SupabaseTokenVerifier"]
        SAFETY["Deterministic Safety Guardrails\n(red_flags, unsupported_figures, minimize_for_model)"]
    end

    subgraph Supabase ["Persistence & Security (Supabase)"]
        AUTH["Supabase Auth (Email + Google OAuth)"]
        DB[("PostgreSQL + pgvector + RLS\nhealth_profiles, medical_documents, extracted_records,\nmedications, medication_logs, health_metrics,\nappointments, clinical_notifications, document_chunks")]
        STORAGE["Supabase Storage\n(Medical Vault, Avatars, Legal PDFs)"]
    end

    PATIENT --> OCR --> DB
    PATIENT --> COPILOT --> DB
    ADMIN --> SCRAPER --> DB
    Portals <--> RT <--> DB
    Portals <--> AUTH
    Portals <--> STORAGE

    ORCH --> CHROMA
    ORCH --> SAFETY
    ORCH --> GATEWAY --> MCP --> DB
```

### AI backend: guideline RAG + MCP + Gemini

The FastAPI backend in [`backend/`](backend/) answers health questions from two separate sources: clinical
guideline PDFs (RAG over a local ChromaDB index) and the signed-in patient's own records (read only through an
MCP server, under Supabase Row Level Security). An orchestrator chooses per question which sources to use,
and Gemini reads patient records only by calling MCP tools.

```mermaid
flowchart LR
    C["Client<br/>(Supabase access token)"] --> API["FastAPI API :8000<br/>AI orchestrator + safety checks"]
    API -- "embed question" --> GEM["Gemini API"]
    API -- "routing, answer,<br/>function calls" --> GEM
    API -- "guideline search" --> CH[("ChromaDB<br/>guideline chunks")]
    API -- "MCP, patient's token" --> MCP["MCP server :8001<br/>7 read-only tools"]
    MCP -- "as the patient (RLS)" --> SB[("Supabase<br/>patient records")]
    WEB["Website chat"] -- "guideline search only" --> API
```

| Question | Workflow | Sources |
|---|---|---|
| "What can you help me with?" | general | Gemini |
| "What is a normal fasting glucose?" | knowledge | guidelines + Gemini, cited by organization, year and PDF page |
| "Which medicines am I on?" | patient | MCP tools + Gemini |
| "Is my blood pressure above the treatment threshold?" | combined | guidelines + MCP tools + Gemini |

Architecture, ingestion, embeddings, ChromaDB, MCP tools, function calling, configuration, tests and
security are documented in **[docs/RAG_MCP_ARCHITECTURE.md](docs/RAG_MCP_ARCHITECTURE.md)**.
The website's own chat still runs its own Gemini pipeline and uses the backend only for guideline search.

### Local LLM: Ollama + Gemini hybrid

ChronicAI can answer with a local model served by [Ollama](https://ollama.com), so that health questions
are answered on your own machine, offline and without sending them to a cloud API. One setting,
`LLM_PROVIDER`, read by both the website and the backend, chooses:

| `LLM_PROVIDER` | Behaviour |
|---|---|
| `gemini` (default) | Gemini only, exactly as before |
| `hybrid` | Local model first; Gemini takes over when Ollama is not running, lacks the model, errs or is too slow |
| `ollama` | Local model only; no cloud call for answers without tools |

- **Local models:** routing and the general and guideline (RAG) answers of the orchestrator, the
  website's assistant chat and the doctor's pre-visit brief (local, then Gemini, then the existing
  deterministic brief).
- **Always Gemini:** function calling over MCP (questions about the patient's own records), embeddings
  for the guideline search, OCR. A small local model is not reliable at multi-step tool calls.
- **Safety:** every local answer goes through the same safety checks, citation handling and emergency
  guidance. Changes to records requested through the website chat are carried out only when Gemini
  answered; a local answer says that nothing was changed.
- **Errors:** Ollama not running, model not installed, timeouts and invalid JSON are reported with a
  clear message, or (hybrid) passed to Gemini. After a connection failure Ollama is skipped for 30 s.
- **Visible:** `GET /api/v1/health` shows the provider, whether Ollama and the model are available,
  and the model each task will use. Orchestrator answers list `models_used` (for example
  `["ollama:qwen2.5:1.5b", "ollama:gemma2:2b"]`: routing, then the answer) and `routed_by: "ollama"`; the
  website chat's response has `model`, and the doctor brief `generatedBy`.

**Three local models, each on the task it does best.** Every task has its own setting; an empty one, or
a model that is not installed, uses `OLLAMA_MODEL`. Chosen by measuring ChronicAI's real prompts on a
4-core Ryzen 3 3200G without a GPU:

| Task | Setting | Model | Measured |
|---|---|---|---|
| Routing every message (short JSON) | `OLLAMA_ROUTING_MODEL` | Qwen 2.5 `qwen2.5:1.5b` | 1.8 s, 7 of 8 test questions routed right |
| General conversation | `OLLAMA_CHAT_MODEL` | Gemma 2 `gemma2:2b` | about 20 s; best instruction following (8 of 8 routed right, but 12 s each) |
| Guideline (RAG) answers, assistant chat | `OLLAMA_KNOWLEDGE_MODEL` | Qwen 2.5 `qwen2.5:1.5b` | 25-70 s; the only one that quoted guideline figures correctly |
| Doctor's pre-visit brief | `OLLAMA_SUMMARY_MODEL` | Llama 3 `llama3.2:3b` | 25-110 s; faithful, structured summaries (briefs are cached) |

Gemma 2 took over 2 minutes for a guideline answer and once called the diabetes threshold a normal
fasting glucose; Llama 3.2 routed 5 of 8 right. Larger models (`gemma2:9b`, `llama3:8b`, `qwen2.5:7b`) need a
GPU or far more time. On a GPU, any model can be set for any task. Setup:

```bash
ollama pull qwen2.5:1.5b && ollama pull gemma2:2b && ollama pull llama3.2:3b
# backend/.env:  LLM_PROVIDER=hybrid  OLLAMA_ROUTING_MODEL=qwen2.5:1.5b  OLLAMA_CHAT_MODEL=gemma2:2b  OLLAMA_KNOWLEDGE_MODEL=qwen2.5:1.5b
# .env.local:    LLM_PROVIDER=hybrid  OLLAMA_KNOWLEDGE_MODEL=qwen2.5:1.5b  OLLAMA_SUMMARY_MODEL=llama3.2:3b
```

Ollama keeps a used model in memory for 30 minutes and unloads the least recently used one when memory
runs short (all three together take about 7 GB).

---

## ⚡ Key Engineering Highlights

### 1. MCP Server & Dual-Store RAG
* **Custom Streamable HTTP MCP Server (`backend/app/mcp_server/server.py`)**: Built with the official Python MCP SDK (`mcp>=2.3.0`) exposing **7 read-only, patient-scoped tools**:
  `get_patient_profile`, `get_glucose_readings`, `get_blood_pressure`, `get_medications`, `get_health_trends`, `get_health_summary`, and `search_patient_documents`.
* **Per-Request Token Isolation**: `McpGateway` (`backend/app/mcp_client/client.py`) opens stateless Streamable HTTP sessions carrying the signed-in patient's Supabase Bearer JWT verified by `SupabaseTokenVerifier`.
* **Dual-Store RAG**:
  * **Patient Records (`Supabase pgvector`)**: 768-dim `gemini-embedding-001` embeddings over `document_chunks` with clickable source citations.
  * **Clinical Guidelines (`ChromaDB`)**: `PersistentClient` (`backend/app/services/knowledge_store.py`) indexing clinical guideline chunks (600-token chunks, 100-token overlap).
* **Deterministic Safety Guardrails (`backend/app/ai/safety.py`)**: Enforces `red_flags()` emergency triage, `medication_directives()` checks, `unsupported_figures()` numeric grounding, `outdated_notice()`, and `minimize_for_model()` identifier stripping.

### 2. Bilingual Multimodal OCR & Dynamic Biomarker Normalizer
* **Mixed Bengali–English Prescription OCR**: Extracts medications, dosages, frequencies, and lab biomarkers from photos and PDFs (`PyMuPDF`, `pypdf`, and Gemini Vision), with bidirectional Bengali/English instruction formatting (`formatMedInstruction`) and Human-in-the-Loop verification before saving.
* **23+ Biomarker Catalog (`src/lib/biomarkers/catalog.ts`)**: Normalizes synonymous lab names (`FBS`, `Fasting Glucose` &rarr; `fasting_glucose`), parses reference bounds (`parseReferenceBounds`), and supports custom user-added biomarkers and chronic care metrics.

### 3. Clinical Copilot with 12-Action Patient CRUD
* **Conversational Workspace (`/assistant`)**: Grounded in patient records and guidelines with conversation history persistence, voice input, Edge Neural TTS (`msedge-tts`), and `Plain` / `Clinical` depth modes (`en`, `bn`, `es`).
* **Agentic Action Execution (`src/lib/assistant/executePatientActions.ts`)**: Executes 12 patient-scoped actions (`add/update/delete_medication`, `log/delete_metric`, `add/update/delete_appointment`, `add/update/delete_condition`, `update_profile`) directly from natural language.

### 4. Three-Portal Isolation, 2-Mode QR Consent & Directory Crawler
* **Strict Portal Isolation**: Dedicated routes and auth guards for **Patient** (`/(dashboard)`), **Doctor** (`/(doctor)/doctor`), and **Admin** (`/admin`).
* **2-Mode Patient QR Consent**: Patients share records with BMDC-verified doctors via **Approval-Required** requests or **Instant QR** tokens, with one-click revoke-all.
* **Admin Governance & Doctor Scraper (`src/lib/bd-doctors-scraper.ts`)**: Multi-page HTML & JSON-API specialist crawler (`populardiagnostic.com` + custom hospital URLs) with diff-upsert into `directory_doctors`, plus patient/doctor directory management and legal document publishing.

### 5. Realtime Notifications & Adaptive UI
* **Live Alerting (`PortalNotificationBell.tsx`)**: Supabase Realtime (`useRealtimeTables`) delivers medication reminders, out-of-range critical vital alerts, and doctor access requests across Patient, Doctor, and Admin portals.
* **Theme & Responsive Craft**: Light/dark mode with View Transitions radial reveal, active-first medication lists with section dividers, live health regimen scoring, and mobile bottom-bar navigation.

---

## 📂 Project Structure

```text
chronicAi/
├── src/
│   ├── app/
│   │   ├── (auth)/                  # Patient & Doctor Login, Signup, Google OAuth callbacks
│   │   ├── (dashboard)/             # Patient Portal (dashboard, vault, medications, metrics,
│   │   │                            # chronic-care, assistant, appointments, doctors,
│   │   │                            # timeline, notifications, profile, summaries, settings)
│   │   ├── (doctor)/doctor/         # Doctor Portal (dashboard, queue, patients, consultations,
│   │   │                            # follow-ups, pending, profile, register)
│   │   ├── admin/                   # Admin Portal (verification, directory, patients, legal)
│   │   ├── api/                     # Next.js Route Handlers (records/analyze, rag/embed,
│   │   │                            # assistant/chat, assistant/tts, medications, admin, etc.)
│   │   ├── docs/                    # Live Interactive API & Architecture Documentation (/docs)
│   │   └── page.tsx                 # Landing Page
│   ├── components/                  # Layout rails, PortalNotificationBell, shared UI & widgets
│   ├── context/                     # AuthContext, LanguageContext (en/bn/es), ThemeContext
│   ├── hooks/                       # useRealtime.ts (Supabase Realtime subscriptions)
│   └── lib/                         # Supabase SSR/browser clients, biomarkers/catalog.ts,
│                                    # bd-doctors-scraper.ts, executePatientActions.ts
├── backend/
│   ├── app/
│   │   ├── ai/                      # orchestrator.py, routing.py, safety.py
│   │   ├── mcp_server/              # server.py (Streamable HTTP), access.py, 7 clinical tools
│   │   ├── mcp_client/              # client.py (McpGateway)
│   │   ├── routers/                 # FastAPI routers (rag.py, mcp.py, etc.)
│   │   ├── services/                # knowledge_store.py (ChromaDB), text_chunker.py
│   │   ├── schemas/                 # Pydantic v2 schemas
│   │   └── config.py                # Settings (Gemini, Supabase, ChromaDB, MCP_SERVER_URL)
│   └── requirements.txt
└── package.json
```

---

## 🚀 Getting Started

### Prerequisites
* **Node.js** `>= 20.0.0` & **npm** `>= 10.0.0`
* **Python** `>= 3.11` (for the optional FastAPI + MCP clinical backend)
* A **Supabase** project (PostgreSQL + `pgvector` + Auth + Storage + Realtime)
* A **Google Gemini** API key

### 1. Frontend & Next.js API Setup
```bash
git clone https://github.com/Naim-006/ChronicAi.git
cd ChronicAi
npm install
cp .env.example .env.local
```

Configure `.env.local`:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
GEMINI_API_KEY=your-gemini-api-key
# Optional local LLM through Ollama: gemini (default), hybrid or ollama. See "Local LLM" above.
LLM_PROVIDER=hybrid
OLLAMA_MODEL=qwen2.5:1.5b
OLLAMA_KNOWLEDGE_MODEL=qwen2.5:1.5b
OLLAMA_SUMMARY_MODEL=llama3.2:3b
# FastAPI backend, for guideline citations in the chat (optional)
RAG_BACKEND_URL=http://127.0.0.1:8000
# Comma-separated emails allowed into /admin (empty means nobody)
ADMIN_EMAILS=admin@example.com
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Run the Next.js app:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) (or [http://localhost:3000/docs](http://localhost:3000/docs) for live API documentation).

### 2. Python FastAPI & MCP Server Setup (Optional Clinical Backend)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt                     # requirements-dev.txt adds the test tools
cp .env.example .env                                # fill in Supabase and Gemini (and Ollama, optional)
python scripts/ingest_guidelines.py                 # index the guideline PDFs in documents/
uvicorn app.mcp_server.server:create_app --factory --port 8001   # terminal 1: MCP server
uvicorn app.main:app --host 0.0.0.0 --port 8000                  # terminal 2: AI API
```
Details: [backend/README.md](backend/README.md) and [docs/RAG_MCP_ARCHITECTURE.md](docs/RAG_MCP_ARCHITECTURE.md).

### 3. Type-Check & Production Build
```bash
npx tsc --noEmit
npm run build
```

---

## 🔒 Security & Privacy

* **Tenant Isolation**: PostgreSQL Row-Level Security (RLS) on patient EHR tables + strict 3-portal route separation (`patient`, `doctor`, `admin`).
* **Zero Key Leakage**: Service-role and Gemini keys are strictly server-side; storage objects use short-lived signed URLs.
* **MCP Guardrails**: All 7 MCP tools are strictly read-only (`read_only_hint=True`), bound to the authenticated user's Bearer JWT, and scrubbed of raw identifiers before LLM inference.
* **Non-Diagnostic Disclaimer**: Prominent, accessible clinical disclaimers in accordance with international medical software guidelines remind users that the system serves as an informational companion, not a substitute for clinical judgment.
* **Website Chat**: The website's chat (`src/app/api/assistant/chat/route.ts`) sends Gemini a profile summary that includes the patient's name; it does not yet use the backend's safety checks.
* **Not Clinically Validated**: Answers are generated by Gemini or a local Ollama model. The safety checks are tested software checks, not a clinical review.

---

## 👨‍💻 Author & License

**Naim Hossain** & Team ChronicAI — [GitHub](https://github.com/Naim-006/ChronicAi)  
Licensed under the **MIT License**.
