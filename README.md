<div align="center">

# 🩺 ChronicAI · Lifelong Health Intelligence & Clinical Copilot
### *Your Entire Medical Life. Synthesized, Grounded & Patient-First.*

[![Next.js 16](https://img.shields.io/badge/Next.js-16.4.6_App_Router-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19.0.0-61DAFB?style=for-the-badge&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0_Strict-blue?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_16_RLS-3ECF8E?style=for-the-badge&logo=supabase)](https://supabase.com/)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-Multimodal_Clinical_OCR-8E75C2?style=for-the-badge&logo=google)](https://deepmind.google/technologies/gemini/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4_Modern_Design-38B2AC?style=for-the-badge&logo=tailwind-css)](https://tailwindcss.com/)

<p align="center">
  <b>Production-grade personal health intelligence platform that unifies fragmented medical histories, deciphers multi-lingual handwritten prescriptions, tracks lifelong biomarkers, and delivers hallucination-resistant clinical copilot guidance grounded in real lab evidence.</b>
</p>

[Live Demo](https://chronic-ai.vercel.app) · [Key Architecture](#-system-architecture) · [Engineering Decisions](#-engineering-highlights--technical-decisions) · [Quickstart](#-getting-started) · [API Documentation](backend/README.md#-api-endpoints-summary)

---

</div>

## 📌 Problem & Motivation

Chronic conditions (cardiovascular disease, diabetes, hypertension, CKD, and recurring dermatological infections) account for **over 70% of global healthcare mortality**. Yet, patient management is plagued by:
1. **Paper-Based Fragmentation**: Patients carry loose prescriptions and faded laboratory printouts from disparate diagnostic centers.
2. **Ungrounded Consumer AI**: Generic LLMs hallucinate medical claims or issue frightening, alarmist population warnings to healthy young adults.
3. **Medication Non-Adherence**: Complex polypharmacy regimens (varying frequencies, topical vs oral, meal dependencies) lead to frequent therapeutic failure.
4. **Siloed Historical Trajectories**: Doctors rarely have access to longitudinal trendlines (e.g., Creatinine trajectory, HbA1c curves, or Platelet trends across years).

**ChronicAI solves this** through an end-to-end, human-in-the-loop clinical operating system designed for patients and clinicians alike.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    subgraph Client ["Client Layer · Next.js 16 & React 19"]
        UI["Modern Responsive UI / Mobile PWA\n(Tailwind CSS v4 + Lucide Icons)"]
        RT_HOOK["Reactive Hook: useRealtimeTables\n(PostgreSQL Replication Stream)"]
        I18N["Language Provider: en / bn / es\n(Realtime Dynamic Instruction Translation)"]
    end

    subgraph Ingestion ["Multimodal Ingestion & Human-In-The-Loop (HITL)"]
        CAM["Camera Scanner / PDF Ingestion"]
        GEMINI["Google Gemini Vision OCR Engine\n(Bilingual Doctor Script Extraction)"]
        VERIFY["Zod Schema Validation &\nHITL Verification Modal"]
    end

    subgraph Intelligence ["Clinical Copilot & Grounded RAG Engine"]
        RAG["Context Retrieval Engine\n(Grounded in Vault Documents & Biomarkers)"]
        SAFETY["Safety Guardrails & Triage Red-Flags\n(Emergency Interception, Non-Alarmist Phrasing)"]
        CALC["Calibrated Risk Stratification Engine\n(ACC/AHA ASCVD & KDIGO CKD Calculators)"]
    end

    subgraph Persistence ["Persistence & Storage Layer (Supabase)"]
        AUTH["Supabase Auth & Session Persistence"]
        DB[("PostgreSQL 16 · Row Level Security (RLS)\n- medical_documents\n- extracted_records\n- health_metrics\n- medications\n- appointments")]
        STORAGE["Encrypted Object Storage Bucket\n(Signed URLs for Medical Documents)"]
    end

    UI --> CAM --> GEMINI --> VERIFY --> DB
    UI <--> RT_HOOK <--> DB
    UI <--> RAG <--> SAFETY <--> DB
    UI --> CALC
    UI <--> AUTH
    UI <--> STORAGE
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

## ⚡ Engineering Highlights & Technical Decisions

### 1. Bilingual Multimodal Clinical OCR & Translation
* **Doctor Handwriting & Bilingual Ingestion**: Employs Google Gemini Vision to transcribe handwritten and printed prescriptions containing mixed English and Bengali instructions (e.g., *"১ + ০ + ১ ৭ দিন"*, *"খাওয়ার আধা ঘণ্টা আগে"*).
* **Smart Dynamic Regimen Translation**: Clinical instructions are parsed into normalized structured objects. When viewed in English mode, local timing instructions are dynamically translated into standard clinical terminology (*"Take 30 mins before meals · 6 Weeks"*); when in Bengali mode, native instructions are preserved.
* **Human-In-The-Loop (HITL) Verification**: Scanned records are never blindly committed. Users inspect, adjust dosages, and confirm extracted biomarkers before DB insertion.

### 2. Evidence-Based, Non-Alarmist Clinical Risk Stratification
* **Dynamic Patient Calibration**: Standard calculators (AHA/ACC 10-Yr ASCVD Risk, KDIGO eGFR CKD staging) typically default to alarming 45+ population baselines. ChronicAI automatically injects the patient's verified age (e.g. 21 y/o), measured Blood Pressure (122/78 mmHg), and Serum Creatinine (0.84 mg/dL).
* **Calibrated Guidance**: Delivers reassuring, evidence-based health guidance rather than anxiety-inducing generic warnings, linking each metric directly back to the original diagnostic vault report.

### 3. Defensive Multi-Tier Data Access & Supabase RLS
* **Strict Tenant Isolation**: PostgreSQL Row Level Security (RLS) ensures patients can strictly read and write only their own records (`auth.uid() = user_id`).
* **Zero Service Key Leakage**: Service role keys are restricted strictly to secure Server Actions and API Route handlers (`/api/medications/*`, `/api/appointments/*`, `/api/documents/*`), with zero client exposure.
* **Service Role Fallback Pattern**: Serverless API routes verify the requesting user's session JWT, perform authorization checks, and utilize admin fallback clients only when necessary for transactional integrity across audit logs and notifications.

### 4. Realtime Cross-Device State Synchronization
* **Event-Driven UI**: Built with a reactive `useRealtimeTables` hook connected to Supabase real-time replication channels.
* **Zero-Refresh Persistence**: Updating a medication's taken status or uploading a document from a mobile device instantaneously updates open dashboard tabs without manual page reloads.

### 5. Mobile-First Craftsmanship & Micro-Interactions
* **Curved Liquid-Wave Tab Bar**: Bespoke SVG path continuous dome with a 5px backdrop blur and separation border that floats flush to the screen bottom.
* **Intelligent Auto-Hiding**: Hides smoothly on downward scroll and reveals instantly on upward flick or reach-to-top.
* **Touch Gestures & Haptics**: Full horizontal swipe navigation across core tabs with spring physics and active indicators.

---

## 🧩 Core Capabilities & Features

| Module | Features & Capabilities |
|---|---|
| **Health Vault** | Secure multi-format document storage (PDFs, images) with automated categorization (`prescription`, `lab_report`, `imaging`), patient-friendly medical domain tags (Dermatology, Hematology, Nephrology), deep inspection modal, and original file downloads via encrypted signed URLs. |
| **Clinical Copilot** | Conversational medical intelligence grounded in the patient's real history, active prescriptions, and lab panels. Features red-flag emergency triage interception and mandatory citation linking. |
| **Medication Intelligence** | Active pharmaceutical schedule with 3-state adherence tracking (`Taken`, `Untaken`, `Snoozed`), daily adherence scoring, refill warnings, and drug class categorization. |
| **Screening & Risk Engine** | Personalized cardiovascular (ASCVD), renal (KDIGO eGFR), and hematology surveillance engines grounded in real diagnostic results. |
| **Longitudinal Analytics** | Multi-metric tracker for Blood Pressure, Blood Glucose, Serum Creatinine, and Platelet trends with clinical reference ranges and abnormal variance indicators. |
| **Consultations & Visits** | Full appointment lifecycle management with specialty tracking, consultation preparation notes with Copilot, rescheduling, and deletion modals. |
| **Profile & Chronic Care** | Unified patient medical passport containing blood group, emergency contacts, BMI metrics, chronic condition registries, and localized language preferences (`en`, `bn`, `es`). |

---

## 📂 Project Structure

```
chronicAi/
├── src/
│   ├── app/                                # Next.js 16 App Router Routes
│   │   ├── (auth)/                         # Login, Signup, Auth Callbacks
│   │   ├── (dashboard)/                    # Authenticated Patient Application
│   │   │   ├── appointments/               # Clinical Consultations & Doctor Booking
│   │   │   ├── assistant/                  # Clinical Copilot & Grounded RAG Chat
│   │   │   ├── chronic-care/               # Condition-Specific Care Regimens
│   │   │   ├── dashboard/                  # Unified Health Overview & Quick Actions
│   │   │   ├── medications/                # Pharmaceutical Regimen & Adherence Logging
│   │   │   ├── metrics/                    # Longitudinal Health Biometrics & Trends
│   │   │   ├── notifications/              # Clinical Alerts & Reminder Center
│   │   │   ├── profile/                    # Personal Medical Passport & Conditions
│   │   │   ├── screenings/                 # Calibrated Health Risk Calculators
│   │   │   ├── settings/                   # Theme, Depth, Language & Data Export
│   │   │   ├── timeline/                   # Chronological Longitudinal Trajectory
│   │   │   └── vault/                      # Medical Document Vault & Inspection
│   │   ├── api/                            # Secure Serverless Edge API Routes
│   │   │   ├── appointments/               # Update / Delete Consultation Handlers
│   │   │   ├── assistant/                  # RAG Clinical Stream & TTS Endpoints
│   │   │   ├── documents/                  # Document Modification & Storage Cleaners
│   │   │   ├── medications/                # High-Integrity Log & Adherence Handlers
│   │   │   ├── profile/                    # Patient Attribute Synchronization
│   │   │   └── rag/                        # Vector Embeddings & Context Retrievers
│   │   ├── layout.tsx                      # Root Application HTML & Theme Shell
│   │   └── page.tsx                        # High-Conversion Clinical Landing Page
│   ├── components/                         # Modular React Component Architecture
│   │   ├── layout/                         # DesktopNavRail, MobileTabBar, TopBar
│   │   ├── ui/                             # Buttons, Modals, Badges, Tabs
│   │   └── widgets/                        # Metric Charts, Waveforms, Status Strips
│   ├── context/                            # React Context Providers
│   │   ├── AuthContext.tsx                 # Supabase Session & Patient Identity
│   │   ├── LanguageContext.tsx             # Multi-Language Dictionary (en, bn, es)
│   │   └── ThemeContext.tsx                # Dark / Light Mode Provider
│   ├── hooks/                              # Custom React Hooks
│   │   └── useRealtime.ts                  # Reactive PostgreSQL Replication Hook
│   ├── lib/                                # Utilities & Third-Party Service Clients
│   │   ├── supabase/                       # Supabase SSR Client, Services & Storage
│   │   │   ├── client.ts                   # Browser-Side Client
│   │   │   ├── server.ts                   # Server-Side Cookie-Bound Client
│   │   │   ├── storage.ts                  # Signed URL & Bucket Storage Handlers
│   │   │   └── services/                   # Typed Domain Database Abstractions
│   │   └── utils.ts                        # Metric Formatter & Styling Helpers
│   └── types/                              # Strict TypeScript Definitions
│       ├── database.ts                     # Supabase Generated Database Schema
│       └── medical.ts                      # Clinical Enums, Documents & Regimens
├── backend/                                # FastAPI AI backend (see backend/README.md)
│   ├── app/ai/                             # Orchestrator, routing, medical safety checks
│   ├── app/mcp_server/                     # MCP server: read-only patient record tools
│   ├── app/mcp_client/                     # MCP client used by the API
│   ├── app/services/                       # RAG (loader, chunker, embeddings, ChromaDB, retriever), Gemini
│   ├── documents/                          # Guideline PDFs (not in Git) and manifest.json
│   ├── scripts/                            # ingest / search guidelines, check embeddings
│   └── tests/                              # pytest suite (offline, plus opt-in live Gemini tests)
├── docs/                                   # Technical documentation
├── public/                                 # Static Assets, Icons, Manifest
├── .env.example                            # Documented Environment Template
├── next.config.ts                          # Next.js Production Build Configuration
├── tailwind.config.ts                      # Tailwind Theme & Styling Definitions
└── tsconfig.json                           # Strict TypeScript Configuration
```

---

## 🚀 Getting Started

### Prerequisites
* [Node.js](https://nodejs.org/) `>= 20.0.0`
* [npm](https://www.npmjs.com/) `>= 10.0.0`
* A free [Supabase](https://supabase.com/) Account (PostgreSQL Database & Storage)
* A [Google AI Studio](https://aistudio.google.com/) API Key (for Gemini OCR & Copilot)

### 1. Clone & Install
```bash
git clone https://github.com/Naim-006/ChronicAi.git
cd ChronicAi
npm install
```

### 2. Environment Configuration
Create a `.env.local` file in the root directory:
```bash
cp .env.example .env.local
```
Fill in your credentials:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-admin-key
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

### 3. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### 4. AI Backend (guideline RAG, MCP, orchestrator)
Optional for the website, which then answers without guideline citations. Python 3.11+:
```bash
cd backend
python -m venv venv && source venv/bin/activate     # Windows: .\venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env                                 # fill in Supabase and Gemini
python scripts/ingest_guidelines.py                  # index the guideline PDFs in documents/
uvicorn app.mcp_server.server:create_app --factory --host 127.0.0.1 --port 8001   # terminal 1
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload                         # terminal 2
python -m pytest                                     # tests
```
Details: [backend/README.md](backend/README.md) and [docs/RAG_MCP_ARCHITECTURE.md](docs/RAG_MCP_ARCHITECTURE.md).
`docker compose` builds and runs the website only.

### 5. Production Build & Type-Check
```bash
npx tsc --noEmit     # Validates 100% strict TypeScript types
npm run build        # Compiles all 33 static & dynamic Next.js routes
```

---

## 🔒 Security, Privacy & Compliance Consciousness

* **Patient Data Isolation**: Row-Level Security (RLS) is enabled on all tables in PostgreSQL. No patient can query, read, or infer another user's health metrics.
* **Zero Credential Exposure**: Client-side bundles are completely stripped of administrative keys. Storage uploads and document views use short-lived, encrypted Signed URLs.
* **Non-Diagnostic Disclaimer**: Prominent, accessible clinical disclaimers in accordance with international medical software guidelines remind users that the system serves as an informational companion, not a substitute for clinical judgment.
* **AI Backend Isolation**: The backend's AI reads patient records only through a read-only MCP server that takes the patient from their access token, queries as that patient under RLS, refuses patient-id arguments and audits each call. The patient's name and ids are removed from records before they are sent to Gemini; clinical data (readings, medicines, allergies, document text) is sent. Guideline passages are treated as untrusted data. See [Security considerations](docs/RAG_MCP_ARCHITECTURE.md#12-security-considerations).
* **Website Chat**: The website's chat (`src/app/api/assistant/chat/route.ts`) sends Gemini a profile summary that includes the patient's name; it does not yet use the backend's safety checks.
* **Not Clinically Validated**: Answers are generated by Gemini. The safety checks are tested software checks, not a clinical review.

---

## 👨‍💻 Author & Contributions

**Naim Hossain**  
*Full-Stack Software Engineer & Clinical Systems Architect*  
* GitHub: [@Naim-006](https://github.com/Naim-006)  
* Repository: [https://github.com/Naim-006/ChronicAi.git](https://github.com/Naim-006/ChronicAi.git)

---

## 📄 License

This project is licensed under the **MIT License** — feel free to use, modify, and build upon this platform for educational, research, and non-commercial health advocacy purposes.
