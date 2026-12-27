# EchoBreak

**Multilingual speech-model reliability and acoustic-drift testing platform for Sarvam AI.**

Built for the **Sarvam End Hackathon — Special Track (Beta Testing)**.

> **Current status (`main`):** EchoBreak integrates **7 Sarvam products and 10 workspace tabs**, combining `v0.3.0` hardening, **Milestone 4** (`sarvam-prism` calibrated severity gate with `risk_reason` / category-probability rule `v2` + **3-Run Flakiness Verifier** UI), live **Dashboard** coverage refresh, and **Milestone 5** (**Sarvam Dictate** `POST /api/dictate-compare` + **Sarvam Document AI** `POST /api/doc-extract`). See [Validation Status](#16-validation-status-and-truthful-evidence).

## Sarvam Products Integrated (7)

| Product | Model / Endpoint | Role in EchoBreak |
| :--- | :--- | :--- |
| **Bulbul (TTS)** | `bulbul:v4-flash`, `bulbul:v3` | Multi-round speech synthesis with speaker, pace (0.5x–2.0x), and preprocessing toggles |
| **Saaras (STT)** | `saaras:v4` (`codemix`) | Transcription with word-level timestamps powering clickable audio jump chips |
| **Mayura (Translate)** | `mayura:v1` | One-click prompt translation into 10 Indian languages (native or Romanised) + automatic English back-translation of Round N |
| **Sarvam Prism (Decisions)** | `sarvam-prism` (`POST /api/prism`) | Calibrated System-1 severity gate scoring `critical_fact_loss`, `pronoun_or_role_flip`, `failure_category`, and severity alongside 105B (triggers `critical_risk` on `critical_fact_loss >= 0.5`, `pronoun_or_role_flip >= 0.5`, `major`/`critical` severity, or critical category probability `>= 0.65`) |
| **Sarvam 105B (LLM)** | `sarvam-105b` | Automated drift diagnosis separating real dropouts/mutations from harmless script flips |
| **Sarvam Dictate (STT v1)** | `dictate-v1` (`POST /api/dictate-compare`) | Side-by-side STT A/B benchmark vs. Saaras v4 on the same Bulbul WAV with custom PNR/OTP/domain vocabulary biasing |
| **Sarvam Document AI** | `sarvam-vision-v1` (`POST /api/doc-extract`) | PDF/PNG/JPEG (max 5 MB) OCR parse via `client.doc_ai` feeding extracted text straight into the drift loop |

---

## 1. Hackathon and Project Overview

EchoBreak evaluates how Sarvam AI speech and language models behave under repeated **TTS → STT telephone loops** across Indian languages, code-mixed utterances, numbers, currency, PNR/OTP codes, dates, acronyms, and time markers. It pairs deterministic drift rules with a **Sarvam Prism** calibrated System-1 severity gate (`POST /api/prism`), **Sarvam 105B** explanations, **Mayura** back-translations, and a **3-Run Flakiness Verifier** UI (`web/components/BugVerifier.tsx`) with Markdown copy/download export.

It separates **public demo runs** (isolated, unverified) from **protected reviewer runs** (Bearer-authenticated), keeps deterministic WER/CER metrics separate from auxiliary LLM explanations and human judgments, and exports reproducible JSON, CSV, and Markdown reports.

## 2. Problem Statement

Single-shot speech tests hide compounding errors that appear when synthesized audio is re-transcribed and re-synthesized in real voice workflows. Dropping a single token (`AM`/`PM`, digit, currency unit, or pronoun) can silently invert meaning while overall WER looks acceptable.

## 3. Key Features

- **Multi-round TTS → STT telephone loops** with per-round transcript propagation and WER/CER always scored against the original reference text.
- **Model comparison** between `bulbul:v4-flash` and `bulbul:v3` (plus optional env-configured `PREVIEW_TTS_MODEL` — currently **BLOCKED/unset**).
- **9-category drift detection** with Unicode NFC normalization, Indic matra preservation, cross-script pronoun checks, attached time markers (`7pm`/`7:15am`), and currency word-expansion warnings.
- **Public Demo vs Protected Reviewer isolation** with separate `demo_*.json` and `reviewer_*.json` stores, exclusive `Authorization: Bearer <ADMIN_API_TOKEN>` auth, and honest identity flags (`reviewer_identity_verified: false`, `reviewer_verified: false`).
- **Hardened backend**: fail-closed SDK timeout, shared `redact_text()` for HTTP responses and server logs (`format_redacted_exception()`), proxy-aware rate limiting, disk cache TTL/max-entry pruning, and formula-safe CSV exports.
- **Sarvam Prism calibrated severity gate (`POST /api/prism`)** scoring `critical_fact_loss`, `pronoun_or_role_flip`, `failure_category`, and 5-level `severity` alongside Sarvam 105B (with dedicated `"prism"` disk cache namespace).
- **3-Run Flakiness Verifier UI (`web/components/BugVerifier.tsx`)** showing `voice_suspect` verdict, recurring-failure consistency ratios & timestamps, per-run audio players, and one-click Copy/Download `.md` bug reports.
- **Zero-call live validator CLI** (`backend/live_validate.py`) that defaults to dry-run mode unless `--confirm-live` is passed.

## 4. System Architecture Overview

```mermaid
flowchart LR
    Browser["Browser"]
    Web["Next.js 16 UI (Vercel)"]
    API["FastAPI Backend (Render)"]
    Cache["Disk Cache (backend/cache/)"]
    Stores["Isolated JSON Stores (demo / reviewer)"]
    Sarvam["Sarvam AI APIs (Bulbul / Saaras / Mayura / Prism / 105B)"]

    Browser --> Web
    Browser -->|"REST JSON / Bearer Auth"| API
    API --> Cache
    API --> Stores
    API -->|"Timeout-enforced SDK"| Sarvam
```

For full diagrams (telephone loop, request lifecycle, auth/isolation, deployment), see [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md).

## 5. Technology Stack

- **Frontend:** Next.js `16.5.3`, React `19.3.1`, TypeScript `^5`, Tailwind CSS `4.3.3`
- **Backend:** FastAPI `0.115.6`, Uvicorn `0.32.1`, Python `3.12.7`, `sarvamai==0.1.52`, `jiwer==4.0.0`
- **CI/Hosting:** GitHub Actions (`.github/workflows/ci.yml`), Render (`render.yaml`), Vercel

## 6. Supported Languages (11 Locales) & 19 Presets

Total preset corpus: **1,445 raw / 1,446 NFC characters** (`bn-IN` contains 1 non-NFC char `U+09DF`).

| Locale | Language | Presets | `bulbul:v4-flash` Default | Cross-Locale Fallback? |
|---|---|---:|---|---|
| `en-IN` | English (India) | 3 | `simran_en_customer` | No |
| `hi-IN` | Hindi | 3 | `aparna_hi_customer` | No |
| `te-IN` | Telugu | 4 | `simran_en_customer` | Yes (explicitly flagged) |
| `ta-IN` | Tamil | 2 | `simran_en_customer` | Yes (explicitly flagged) |
| `bn-IN` | Bengali | 1 | `simran_en_customer` | Yes (explicitly flagged) |
| `mr-IN` | Marathi | 1 | `simran_en_customer` | Yes (explicitly flagged) |
| `gu-IN` | Gujarati | 1 | `simran_en_customer` | Yes (explicitly flagged) |
| `kn-IN` | Kannada | 1 | `simran_en_customer` | Yes (explicitly flagged) |
| `ml-IN` | Malayalam | 1 | `simran_en_customer` | Yes (explicitly flagged) |
| `pa-IN` | Punjabi | 1 | `simran_en_customer` | Yes (explicitly flagged) |
| `od-IN` | Odia | 1 | `simran_en_customer` | Yes (explicitly flagged) |

> `SPEAKER_CATALOG["bulbul:v4-flash"]` currently contains English, Hindi, and EN/HI speakers only. All 13 presets across the 9 other locales explicitly return `default_v4_is_fallback: true` and `speaker_fallback_note` from `GET /api/cases`.

## 7. Evaluation Methodology

1. Synthesize round input text via Bulbul TTS (`audios[0]` WAV).
2. Transcribe WAV via Saaras STT (`mode="codemix"`, word timestamps).
3. Feed round `r` STT transcript into round `r+1` TTS input.
4. Score **every round** against the **original reference text** using `jiwer` WER/CER and deterministic drift rules.
5. Keep human judgments and auxiliary Sarvam 105B explanations separate from deterministic metrics.

See [docs/BETA_TESTING_METHODOLOGY.md](docs/BETA_TESTING_METHODOLOGY.md).

## 8. Project Repository Structure

```text
echobreak-sarvam/
├── .github/workflows/ci.yml   # Backend unittest + frontend tsc/build CI
├── backend/                   # FastAPI API, Sarvam adapter, drift eval, CLI validator, tests
├── docs/                      # Architecture, audits, ledgers, protocols, handover docs
├── web/                       # Next.js 16 frontend (App Router, 10 tabs, 7 components)
└── render.yaml                # Render deployment configuration
```

Full module-by-module tree and dependency map: [docs/REPOSITORY_ARCHITECTURE.md](docs/REPOSITORY_ARCHITECTURE.md).

## 9. Installation and Setup

### Prerequisites
- Python `3.12`
- Node.js `22` (or compatible LTS) and `npm`

### Backend setup
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.lock
cp .env.example .env
```

### Frontend setup
```bash
cd web
npm ci
cp .env.example .env.local
```

## 10. Environment Configuration

Copy the example templates and populate values locally (never commit `.env` or `.env.local`).

**`backend/.env.example` variable names:**
`SARVAM_API_KEY`, `DEFAULT_TTS_MODEL`, `PREVIEW_TTS_MODEL`, `ALLOWED_ORIGINS`, `SARVAM_TIMEOUT_SECONDS`, `RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_WINDOW_SECONDS`, `TRUSTED_PROXY_COUNT`, `ADMIN_API_TOKEN`, `DEMO_MODE`, `CACHE_TTL_SECONDS`, `CACHE_MAX_ENTRIES`, `LOG_LEVEL`.

**`web/.env.example` variable names:**
`NEXT_PUBLIC_API_URL`.

## 11. Running Locally

### Backend
```bash
cd backend
uvicorn main:app --reload --port 8000
```
API docs are served at `http://127.0.0.1:8000/docs`.

### Frontend
```bash
cd web
npm run dev
```
Open `http://localhost:3000`.

## 12. Testing Instructions

```bash
# Backend unit & integration tests (offline, mocked — 59 tests)
cd backend
python -m unittest discover -s tests -v

# Zero-call live validator dry-run (no API credits spent)
python live_validate.py --checks tts_v4,stt,translate,llm,telephone --max-calls 2 --rounds 1 --timeout-s 10 --max-retries 0

# Frontend typecheck & production build
cd ../web
npx tsc --noEmit
npm run build
```

## 13. API Documentation and Authentication

- **Public & demo endpoints:** `/health`, `/api/status`, `/api/cases`, `/api/baselines`, `/api/demo/*` (strictly isolated, unverified demo data; no delete/prune).
- **Protected reviewer endpoints:** `/api/history*`, `/api/evaluations`, `/api/export/{test_id}`, `/api/baseline`, `/api/cache/prune` require **exclusively** `Authorization: Bearer <ADMIN_API_TOKEN>`. Legacy `X-EchoBreak-Token` returns `401`. If `ADMIN_API_TOKEN` is unset, protected endpoints fail closed with `403`.
- A shared admin token authenticates access only — it does **not** verify individual reviewer identity.

## 14. Deployment Information

- **Live Frontend (Vercel):** `https://echobreak-sarvam.vercel.app` (tracks `main` — 7 Sarvam products, 10 tabs)
- **Live Backend (Render):** `https://echobreak-sarvam.onrender.com/docs` (tracks `main` — 7 Sarvam products, `v0.3.0+`)

## 15. Current Limitations and Known Blockers

1. **`PREVIEW_TTS_MODEL` unset (`BLOCKED`):** Official Sarvam Early Preview model ID has not been supplied.
2. **Human baselines empty:** `backend/baselines.json` is currently `[]` (backend endpoints live; no baseline upload UI yet).
3. **Partial 11-locale live coverage:** Live E2E has verified `te_codemix_roman` (3-round + cache hit + Flakiness Verifier) and `od_codemix_native` (1-round) across Bulbul, Saaras, Mayura back-translation, Prism, and 105B. Remaining presets stay `NOT TESTED` live to conserve API credits.
4. **Cross-locale speaker fallback:** 9 non-EN/non-HI locales fall back to `simran_en_customer` on `bulbul:v4-flash`.
5. **Unmerged side branch:** `origin/feature/echobreak-v0.3-beta-testing` contains `fa56688` (Linux lockfile, D1–D4 CLI, preview blueprint) not merged into `main`.

## 16. Validation Status and Truthful Evidence

| Area | Status | Evidence |
|---|---|---|
| Backend offline suite | **PASS** | `59/59` mocked tests (`unittest`) + clean-room `requirements.lock` install |
| Zero-call validator dry-run | **PASS** | `calls_used: 0`, `api_key_configured: true`, `preview_tts_configured: false` |
| `bulbul:v4-flash` TTS | **VERIFIED LIVE** | 1 authorized call earlier (HTTP `200`, `1659.7 ms`, `7.68s` WAV) |
| `saaras:v4` STT | **VERIFIED LIVE** | 1 authorized call earlier (HTTP `200`, `692.5 ms`, temp file cleaned) |
| `sarvam-prism` Decisions | **VERIFIED LIVE** | 1 smoke call on `te_codemix_roman` `7:15 AM → 7:15` (`critical_fact_loss: 0.9613`, `time_or_date_error`, `563.9 ms`, `0` output tokens) |
| `mayura:v1` / `sarvam-105b` / 2-round loop / D1–D4 | **NOT TESTED** (live) | Offline mocked tests pass; live runs pending budget gate |
| Official Early Preview (`PREVIEW_TTS_MODEL`) | **BLOCKED** | Official model ID unset |
| Human baselines (`backend/baselines.json`) | **BLOCKED** | Empty (`[]`) |

## 17. Documentation Index

Start with [docs/README.md](docs/README.md), or jump directly to:
- [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md)
- [docs/REPOSITORY_ARCHITECTURE.md](docs/REPOSITORY_ARCHITECTURE.md)
- [docs/BACKEND_FINAL_READINESS.md](docs/BACKEND_FINAL_READINESS.md)
- [docs/FRONTEND_DEPARTMENT_HANDOVER.md](docs/FRONTEND_DEPARTMENT_HANDOVER.md)
- [docs/QA_TESTER_HANDOVER.md](docs/QA_TESTER_HANDOVER.md)

## 18. Contributing

1. Work on a feature branch off `main`.
2. Never commit `.env`, API keys, tokens, or generated audio/cache files.
3. Run the backend `unittest` suite and frontend `tsc --noEmit` + `npm run build` before opening a PR.
4. Keep claims grounded in executed tests and clearly label mocked vs live vs blocked status.

*(No `LICENSE` file is currently present in this repository.)*
