# EchoBreak — Project Audit

> **Audit Date:** 2026-12-26 (IST)  
> **Repository:** `https://github.com/hemanthreddydaram-007/echobreak-sarvam` (HEAD: `b6219fa`)  
> **Hackathon Track:** Sarvam Year-End Hackathon — Special Track: Beta Testers / Early Preview (Team: **Nested Loops**)  
> **Verification Rule:** No feature is marked `PASS` merely because code exists. Statuses reflect observed evidence only.

---

## 1. Existing Architecture Diagram

```mermaid
flowchart LR
    subgraph User["Browser (Tester / Judge)"]
        UI["Next.js 16.5.3 App Router\n(echobreak-sarvam.vercel.app)"]
    end

    subgraph Backend["FastAPI Backend v0.2.0 (echobreak-sarvam.onrender.com)"]
        API["main.py\n(/health, /api/cases, /api/telephone,\n/api/bug, /api/baseline, /api/baselines,\n/api/analyze, /api/translate)"]
        CACHE["cache_store.py\nSHA-256 Disk Cache + Sliding-Window Limiter"]
        ADAPTER["sarvam_adapter.py\nUnified SarvamAI SDK Adapter"]
        DATA["test_cases.json (19 presets)\nbaselines.json (0 entries)"]
    end

    subgraph Sarvam["Sarvam AI APIs"]
        TTS["Bulbul TTS\nbulbul:v4-flash / bulbul:v3\n(PREVIEW_TTS_MODEL unset)"]
        STT["Saaras STT\nsaaras:v4 (codemix + word timestamps)"]
        TR["Mayura Translate\nmayura:v1"]
        LLM["Sarvam 105B\nsarvam-105b"]
    end

    UI -->|HTTPS JSON| API
    API --> CACHE
    API --> DATA
    API --> ADAPTER
    ADAPTER --> TTS
    ADAPTER --> STT
    ADAPTER --> TR
    ADAPTER --> LLM
```

---

## 2. Frontend & Backend Feature Inventory

| Layer | Feature | Code Location | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- | :--- |
| Backend | Health & model listing (`GET /health`) | `backend/main.py` | **PASS** | Live Render returned HTTP `200`, `version: "0.2.0"`, `bulbul:v4-flash` & `bulbul:v3`. |
| Backend | Test case & speaker catalog (`GET /api/cases`) | `backend/main.py` | **PASS** | Live Render returned HTTP `200`, 19 presets across 11 locales (`en-IN` + 10 Indian languages). |
| Backend | Telephone-loop pipeline (`POST /api/telephone`) | `backend/main.py` | **PARTIAL** | Implemented & previously verified live on `te-IN` and `od-IN` per Gemini log; lacks test ID, timestamp, audio duration/byte metadata, structured error categorization, persistent history, and explicit request timeouts. |
| Backend | Multi-run flakiness verifier (`POST /api/bug`) | `backend/main.py` | **PARTIAL** | Implemented in backend with `build_bug_markdown`, but **not exposed anywhere in the frontend UI** and missing `stt_request_id` in run records / Markdown report. |
| Backend | Human audio baseline upload (`POST /api/baseline`, `GET /api/baselines`) | `backend/main.py` | **PARTIAL** | `GET /api/baselines` returned HTTP `200` with `0` baselines; no frontend UI for uploading or listening to human baselines. |
| Backend | Sarvam 105B drift diagnosis (`POST /api/analyze`) | `backend/main.py` | **PARTIAL** | Works per Gemini log, but known blind spot: misclassified dropped `"AM"` as harmless formatting and flipped `"మీ"` (*your*) to `"నా"` (*my*). |
| Backend | Mayura Translate (`POST /api/translate`) | `backend/main.py` | **PARTIAL** | Integrated for prompt translation and English back-translation; lacks input length validation matching Mayura's 1,000-char cap (silently truncates). |
| Backend | Model comparison endpoint (baseline vs candidate) | *Missing* | **FAIL** | No side-by-side comparison endpoint exists yet. |
| Backend | Persistent test run history | *Missing* | **FAIL** | Only ephemeral SHA-256 disk cache (`backend/cache/`, gitignored) exists; no structured run history store. |
| Backend | Human evaluation persistence | *Missing* | **FAIL** | No endpoint or schema for human ratings, error confirmations/rejections, or comments. |
| Backend | Structured report exports (JSON / CSV / Markdown / PDF) | *Missing* | **FAIL** | Only Markdown string returned inside `/api/bug` (not downloadable, no UI button). |
| Backend | Deterministic drift error taxonomy | `backend/main.py` | **PARTIAL** | Only computes `skipped` / `changed` / `extra` via `SequenceMatcher`; does not distinguish number/date changes, time-marker loss (`AM`/`PM`), pronoun flips, currency expansion, or script normalization. |
| Frontend | Single-screen Telephone Loop UI | `web/app/page.tsx` | **PASS** (deployment) | `https://echobreak-sarvam.vercel.app` returned HTTP `200`. Functional checks pending local build. |
| Frontend | Render cold-start retry (`fetchCases`) | `web/lib/api.ts` | **PARTIAL** | 4-retry backoff implemented for `GET /api/cases`; other endpoints lack timeouts and retry feedback. |
| Frontend | SVG WER/CER Drift Chart | `web/components/DriftChart.tsx` | **PARTIAL** | Renders single-run WER/CER lines; no multi-model comparison chart. |
| Frontend | Audio players & `@ timestamp` jump chips | `web/app/page.tsx` | **PARTIAL** | Works for per-round TTS audio; no side-by-side original vs candidate audio comparison. |
| Frontend | Multi-section beta-testing workspace (Dashboard, Run Test, Model Comparison, Multilingual Suite, Drift Analysis, Audio Comparison, Human Evaluation, Test History, Reports & Export, System/API Status) | *Missing* | **FAIL** | Currently a single page containing only the Telephone Loop screen. |

---

## 3. Sarvam API Integration Inventory

| Product | Model ID | Adapter Function | Configured Status | Testing Status |
| :--- | :--- | :--- | :--- | :--- |
| **Bulbul TTS** | `bulbul:v4-flash` | `run_tts` | Production default | **PARTIAL** — Verified live on `te-IN` & `od-IN` per Gemini log; remaining Indian languages not all live-tested. |
| **Bulbul TTS** | `bulbul:v3` | `run_tts` | Baseline option | **NOT TESTED** — No saved baseline run evidence in repo. |
| **Bulbul TTS (Beta/Preview)** | `PREVIEW_TTS_MODEL` (env) | `get_available_models` | Blank in `.env.example` | **BLOCKED** — Official Early Preview model ID/email not yet received from Sarvam. |
| **Saaras STT** | `saaras:v4` (`mode="codemix"`, `timestamp_granularity="word"`) | `run_stt`, `run_stt_bytes` | Production | **PARTIAL** — Word timestamps working per Gemini log; 30s REST cap verified live (HTTP 400). |
| **Mayura Translate** | `mayura:v1` | `run_translate` | Production | **PARTIAL** — Wired in frontend & backend; silent truncation at 1,000 chars. |
| **Sarvam 105B LLM** | `sarvam-105b` | `analyze_drift` | Production | **PARTIAL** — Known reasoning error on `7:15 AM` drop & pronoun flip. |

---

## 4. Working Features (Verified with Evidence)

1. Live Vercel frontend responds HTTP `200` at `https://echobreak-sarvam.vercel.app`.
2. Live Render backend responds HTTP `200` at `/docs`, `/openapi.json`, `/health`, `/api/cases`, `/api/baselines`.
3. `backend/test_cases.json` contains **19 multilingual presets** across **11 locales**: `en-IN`, `hi-IN`, `te-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`.
4. SHA-256 disk caching and per-IP sliding-window rate limiter implemented in `backend/cache_store.py`.
5. Temporary audio file cleanup (`finally: os.remove(tmp_path)`) present in `backend/sarvam_adapter.py`.
6. `.gitignore` correctly excludes `.env`, `backend/.env`, `web/.env.local`, and `backend/cache/`.

---

## 5. Broken or Incomplete Features

1. **No Model Comparison workflow** (backend endpoint or frontend UI) for comparing baseline vs candidate models side-by-side.
2. **No reproducible Test Run record** (missing UUID `test_id`, UTC timestamp, audio duration/size metadata, model tier/version metadata, `stt_request_id` in `/api/bug`, structured warnings/errors).
3. **No structured Drift Error Categorization** — `SequenceMatcher` only emits `skipped`/`changed`/`extra`; cannot distinguish critical factual errors (`AM`/`PM` drop, PNR/OTP/number mutation, pronoun flip) from harmless script conversion or currency expansion (`Rs 400` → `₹400`).
4. **No Human Evaluation workflow** — testers cannot mark errors real vs harmless, rate pronunciation/intelligibility, add notes, or confirm/reject automated findings.
5. **No persistent Test History** or **downloadable CSV/JSON/Markdown exports**.
6. **Backend `POST /api/bug` and `POST /api/baseline` are unused by the frontend.**
7. **Frontend lacks multi-section navigation** (Dashboard, Comparison, Multilingual Suite, Drift Analysis, Audio Comparison, Human Eval, History, Reports, System/API Status).
8. **`web/app/layout.tsx` metadata** still contains `"Generated by EchoBreak — Sarvam TTS/STT Drift Lab"`.
9. **Local `web/.env.example`** is referenced in `README.md` (`cd web -> copy .env.example to .env.local`) but **does not exist** in the repo.
10. **Silent truncation in `run_translate`** (`text[:1000]`) instead of explicit Pydantic validation.

---

## 6. Missing Features for Beta Testing Track

1. Explicit **production vs beta/preview** model classification with safe `BLOCKED` status when `PREVIEW_TTS_MODEL` is unset (never fabricating a preview ID).
2. Side-by-side **baseline vs candidate comparison** recording latency deltas, WER/CER deltas, drift deltas, and exact request IDs.
3. **Human-in-the-loop judgment layer** kept strictly separate from automated LLM/rule judgments.
4. **Structured error taxonomy** catching: `time_marker_loss`, `number_or_date_change`, `currency_format`, `pronoun_change`, `script_normalization`, `codemix_inconsistency`, `word_deletion`, `word_insertion`, `word_substitution`.
5. **Coverage matrix** honestly distinguishing which languages/presets have actual recorded test runs vs `NOT TESTED`.
6. **Downloadable evidence bundles** (JSON, CSV, printable Markdown/HTML report) suitable for Sarvam's Product Feedback form.

---

## 7. Security Issues

| Severity | Finding | Location | Remediation |
| :--- | :--- | :--- | :--- |
| **High** | `allow_origins=["*"]` combined with `allow_credentials=True` in CORS middleware. | `backend/main.py:33-39` | Configure explicit `ALLOWED_ORIGINS` env var (defaulting to local dev + `https://echobreak-sarvam.vercel.app`) and restrict credentials when wildcard is used. |
| **Medium** | No validation of `language` code or `model` ID against allowed lists in request models; arbitrary strings forwarded to Sarvam API. | `backend/main.py` | Validate `language` against 11 supported locales and `model` against configured model catalog. |
| **Medium** | `TranslateRequest.text` lacks `max_length` validation (`max_length=1000`), and `AnalyzeRequest` lacks list/length caps. | `backend/main.py:64-67,439-445` | Add Pydantic `Field` bounds to prevent abuse / unexpected credit burn. |
| **Medium** | Rate limiter trusts `request.client.host` directly without handling `X-Forwarded-For` cleanly behind Render proxy (all users may share proxy IP or bypass). | `backend/main.py:70-76` | **RESOLVED in v0.3.0** — `TRUSTED_PROXY_COUNT` defaults to `0` (ignores `X-Forwarded-For`), set to `1` on Render, parses rightmost hop with `ipaddress` validation. Covered by regression tests. |
| **Medium** | History, evaluations, exports, and deletion lacked access control and storage isolation. | `backend/main.py`, `backend/history_store.py` | **RESOLVED in v0.3.0** — Split into physically isolated `demo_*.json` (`/api/demo/*`) and `reviewer_*.json` (strictly requires `ADMIN_API_TOKEN`, fails closed `403` when unset). Shared token sets `access_authenticated=true`, `reviewer_identity_verified=false`, `reviewer_verified=false`. Frontend uses in-memory token + authenticated `fetch` Blob downloads. |
| **Medium** | Disk cache stored base64 WAV audio with no TTL or cap. | `backend/cache_store.py` | **RESOLVED in v0.3.0** — Added `CACHE_TTL_SECONDS` (default 24h), `CACHE_MAX_ENTRIES` (default 100), auto-pruning, and admin-only `POST /api/cache/prune`. |
| **Medium** | Raw exception strings (`f"Sarvam API error: {e}"`) returned directly to client — risk of leaking internal paths or SDK details. | `backend/main.py` | Log full detail server-side; return sanitized error messages with a correlation/test ID. |
| **Low** | Missing HTTP timeout / upload extension allowlist on `POST /api/baseline`. | `backend/main.py:366-391`, `backend/sarvam_adapter.py` | Validate allowed audio extensions (`.wav`, `.mp3`, `.m4a`, `.ogg`, `.flac`, `.webm`), add `SARVAM_TIMEOUT_SECONDS` config. |
| **Info** | No secrets committed in repository; `.gitignore` properly excludes `.env` files. | `.gitignore` | Keep clean; add `web/.env.example` with only `NEXT_PUBLIC_API_URL`. |

---

## 8. Deployment Issues

1. **Render free-tier cold starts** (~20-30s on first request).
2. **No `render.yaml` or `Procfile` in repo** — deployment settings are configured manually outside version control.
3. **Missing `web/.env.example`** despite `README.md` instructing users to copy it.
4. **No persistent disk configured for `backend/cache/` or test history** on Render free tier — restarts wipe cached runs and saved baselines/history unless external storage or committed snapshots are used.

---

## 9. Testing Gaps

1. **Zero automated backend tests** (`pytest` / `unittest`) in the repository — only a manual `backend/smoke_test.py` script.
2. **Zero frontend tests** or CI workflow (`.github/workflows/`).
3. **Local `SARVAM_API_KEY` not configured** in this environment — live Sarvam API calls cannot be executed locally right now (`BLOCKED`).
4. **6 Indian-language presets** (`bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`) plus `hi-IN` and `ta-IN` lack recorded end-to-end verification in the repo (`NOT TESTED`).
5. **Human baselines (`backend/baselines.json`) is empty (`[]`).**
6. **Beta/preview model testing is `BLOCKED`** pending Sarvam's Early Preview model ID email.

---

## 10. Hackathon Requirement Mapping

| Requirement | Current State | Action Plan |
| :--- | :--- | :--- |
| Public GitHub repo + README + setup steps | **PASS** (missing `web/.env.example`) | Add `web/.env.example`, update docs & submission bundle. |
| Live frontend & backend deployment | **PASS** (Vercel 200, Render 200) | Verify health after upgrades; document Render cold starts. |
| 3+ Sarvam products integrated | **PASS** (4: Bulbul, Saaras, Mayura, Sarvam 105B) | Maintain honest status; prepare safe preview adapter. |
| Actual beta/preview model testing | **BLOCKED** (`PREVIEW_TTS_MODEL` unset) | Keep configurable adapter + honest `BLOCKED` badge; never fabricate ID. |
| Model comparison (baseline vs candidate) | **FAIL** | Implement `POST /api/compare` + Arena UI (P1). |
| Reproducible test execution & history | **PARTIAL** | Add UUID `test_id`, UTC timestamp, audio metadata, persistent `history_store.py` (P0). |
| Multilingual coverage across 11 locales | **PARTIAL** (presets exist, not all tested) | Add suite metadata, category filters, Romanised vs native pairing, honest run status (P2). |
| Deterministic drift taxonomy | **PARTIAL** | Upgrade `compute_metrics_and_diff` with semantic/entity/script categorization (P2). |
| Human evaluation workflow | **FAIL** | Add `POST /api/evaluations` + UI separate from automated findings (P3). |
| Downloadable CSV / JSON / Markdown reports | **FAIL** | Add export endpoints & UI download buttons (P3). |
| Full submission docs (`docs/*.md`) | **FAIL** | Generate all 7 required docs grounded in real evidence (P4). |
