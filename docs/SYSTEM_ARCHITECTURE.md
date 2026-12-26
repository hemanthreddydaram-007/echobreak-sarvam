# EchoBreak — System Architecture

> **Status note:** This document describes the verified `v0.3.0` codebase on branch `feature/echobreak-v0.3-beta-testing`. Production Render/Vercel deployments currently still serve `main` (`v0.2.0`).

---

## 1. Project Overview and Problem Statement

**EchoBreak** is a multilingual speech-model reliability and acoustic-drift testing platform built for the **Sarvam End Hackathon — Special Track (Beta Testing)**.

Voice pipelines in Indian languages frequently degrade on numbers, currency amounts, PNR/OTP codes, AM/PM time markers, pronouns, acronyms, and code-mixed speech. Single-shot transcription checks miss compounding errors that emerge when generated speech is repeatedly transcribed and re-synthesized.

EchoBreak addresses this by running bounded **TTS → STT telephone loops**, comparing production models side by side, computing deterministic WER/CER and drift-category findings, isolating public demo runs from protected reviewer runs, and exporting reproducible evidence reports.

---

## 2. High-Level Architecture

```mermaid
flowchart LR
    Browser["User / Reviewer Browser"]
    Vercel["Next.js 16 Frontend (Vercel)"]
    FastAPI["FastAPI Backend (Render)"]
    Cache["Disk Cache (backend/cache/)"]
    Store["JSON History & Eval Stores (backend/data/)"]
    Baselines["Human Baselines (backend/baselines.json)"]
    Sarvam["Sarvam AI APIs"]

    Browser -->|"HTTPS UI"| Vercel
    Browser -->|"REST JSON / Bearer Auth"| FastAPI
    FastAPI --> Cache
    FastAPI --> Store
    FastAPI --> Baselines
    FastAPI -->|"Timeout-enforced SDK"| Sarvam
```

---

## 3. Frontend Architecture (Next.js)

Located in `web/`:
- **Framework:** Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript `^5`, Tailwind CSS `4.3.3`.
- **Entry page:** `web/app/page.tsx` manages operating mode (`demo` vs `reviewer`), in-memory admin token state (never persisted in `localStorage` or URLs), session state clearing on mode/token change (`clearSessionRunState()`), and 7-tab navigation.
- **API client:** `web/lib/api.ts` centralizes typed calls to backend endpoints using `NEXT_PUBLIC_API_URL`, sends `Authorization: Bearer <token>` exclusively on protected reviewer endpoints, and performs authenticated `fetch` + `Blob` downloads for exports.
- **Components:**
  - `web/components/DriftChart.tsx` — round-by-round WER/CER chart visualization.
  - `web/components/SuiteTable.tsx` — 11-locale / 19-preset suite browsing and execution.
  - `web/components/HistoryAndEval.tsx` — isolated demo/reviewer history, human evaluation form, and exports.
  - `web/components/StatusPanel.tsx` — live system/API/model status, cache pruning, and blocked preview state.

---

## 4. Backend Architecture (FastAPI)

Located in `backend/`:
- **`main.py`** — FastAPI application exposing **22 endpoints** (health/status, preset catalog, telephone loop, model comparison, bug check, baseline upload/list, LLM drift analysis, translation, isolated demo routes, and protected reviewer routes).
- **`sarvam_adapter.py`** — single integration layer around `sarvamai==0.1.52`, managing client initialization with fail-closed timeouts, speaker catalog/fallback warnings, secret redaction (`redact_text()`), redacted exception formatting (`format_redacted_exception()`), and model metadata.
- **`drift_eval.py`** — deterministic NLP/metrics module performing Unicode NFC normalization, Indic matra preservation, WER/CER computation via `jiwer`, cross-script pronoun checks, number/date/time/currency checks, and WAV metadata inspection.
- **`history_store.py`** — thread-safe atomic JSON persistence (`os.replace`) separating `demo_*.json` and `reviewer_*.json` stores, plus JSON/CSV (formula-injection neutralized)/Markdown exporters.
- **`cache_store.py`** — disk cache with SHA-256 keys, TTL and max-entry pruning, and a thread-safe `SlidingWindowRateLimiter`.
- **`live_validate.py`** — opt-in, budget-bounded CLI validator defaulting to zero-call dry-run mode unless `--confirm-live` is passed.

---

## 5. Sarvam AI Integration Architecture

| Product | Model IDs in Code | Purpose | Current Verification Status |
|---|---|---|---|
| **Bulbul TTS** | `bulbul:v4-flash`, `bulbul:v3` (optional `PREVIEW_TTS_MODEL`) | Synthesize speech audio (`audios[0]` base64 WAV) | `bulbul:v4-flash` **VERIFIED LIVE** (1 call, HTTP `200`, `1659.7 ms`); `PREVIEW_TTS_MODEL` **BLOCKED** (unset) |
| **Saaras STT** | `saaras:v4` | Transcribe WAV (`mode="codemix"`, word timestamps, 30s sync cap) | **VERIFIED LIVE** (1 call, HTTP `200`, `692.5 ms`) |
| **Mayura Translate** | `mayura:v1` | Translate text (`numerals_format="international"`, max 1,000 chars) | Offline mocked tests **PASS**; live **NOT TESTED** |
| **Sarvam 105B LLM** | `sarvam-105b` | Auxiliary drift summary (`analyze_drift_with_meta()`) | Offline mocked tests **PASS**; live **NOT TESTED** |

> **Speaker catalog note:** `SPEAKER_CATALOG["bulbul:v4-flash"]` contains English, Hindi, and EN/HI speakers only. The 13 presets across the 9 other locales (`te-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`) fall back to `simran_en_customer`. This fallback is explicitly flagged via `get_speaker_locale_warning()` and `GET /api/cases` (`default_v4_is_fallback: true`).

---

## 6. Telephone-Loop Evaluation Pipeline

```mermaid
sequenceDiagram
    participant Caller as Client / live_validate.py
    participant API as FastAPI / Sarvam Adapter
    participant TTS as Bulbul TTS
    participant STT as Saaras STT
    participant Eval as drift_eval.py

    Caller->>API: Submit original text, language, model, rounds
    Note over API: Round 1 input = original reference text
    loop For each round r = 1..N (while budget and audio valid)
        API->>TTS: Synthesize current_text
        TTS-->>API: base64 WAV + latency_ms + request_id
        API->>STT: Transcribe WAV (temp file removed in finally)
        STT-->>API: transcript + words + latency_ms + request_id
        API->>Eval: Compute WER/CER & drift findings vs ORIGINAL reference
        Eval-->>API: round metrics + error categories
        Note over API: Next round current_text = Round r transcript
    end
    API-->>Caller: Per-round results, warnings, SHA-256 fingerprints (CLI), metadata
```

---

## 7. Speech Quality and Language Drift Evaluation

`backend/drift_eval.py` computes deterministic diagnostics separate from auxiliary LLM commentary:
- Unicode **NFC** normalization preserving Indic matras and combining marks.
- Word-level token alignment and timestamp inspection.
- **9-category drift taxonomy:** word deletion, word insertion, word substitution, number/date change, currency change/word-expansion warning, time-marker loss (including attached markers such as `7pm`/`7:15am`), pronoun flip (including cross-script `CANONICAL_PRONOUNS` mapping), script normalization (flagged as harmless candidate when appropriate), and code-mixing/meaning changes.
- Auxiliary Sarvam 105B explanations (`POST /api/analyze`) never overwrite deterministic WER/CER or human evaluations.

---

## 8. WER/CER and Evaluation Metrics

- Computed via `jiwer` against the **original reference text** on every round of a telephone loop.
- Currency word expansion (e.g., `lakh`, `crore`, `रुपये`, `రూపాయలు`, `ரூபாய்`) raises `severity="warning"` with `is_harmless_candidate=False` rather than silently passing.
- `inspect_wav_metadata()` parses RIFF/WAVE header fields (`format`, `duration_seconds`, `sample_rate_hz`, `byte_size`). In `live_validate.py`, non-WAV, unparseable, `> 30.0s`, or `> 2 MB` audio is blocked before STT.

---

## 9. Human Evaluation and Baseline Architecture

- Human evaluation records are stored separately from automated run metrics in `demo_evaluations.json` / `reviewer_evaluations.json`.
- A shared `ADMIN_API_TOKEN` grants access authentication only; it does **not** prove individual reviewer identity. Therefore backend responses and exports report:
  - `access_authenticated`: whether Bearer auth succeeded.
  - `reviewer_identity_verified`: `false` (no individual IdP exists).
  - `reviewer_verified`: `false` (demo and shared-token submissions remain unverified).
- **Human baselines:** `GET /api/baselines` and Bearer-protected `POST /api/baseline` read/write `backend/baselines.json` under `_baselines_lock`. **Current status: `backend/baselines.json` is empty (`[]`).** No synthetic human recordings or ratings exist.

---

## 10. Authentication and Authorization

- Protected reviewer endpoints accept **exclusively** `Authorization: Bearer <ADMIN_API_TOKEN>`.
- Legacy `X-EchoBreak-Token` header is completely rejected (`401`).
- Token comparison uses constant-time UTF-8 bytes `hmac.compare_digest`.
- If `ADMIN_API_TOKEN` is unset on the server, protected reviewer endpoints **fail closed** with `403 Forbidden`.
- Frontend keeps the reviewer token in React memory only (never `localStorage`, URLs, logs, or exports).

---

## 11. Demo / Reviewer Data Isolation

```mermaid
flowchart TD
    Req["Incoming HTTP Request"]
    AuthCheck{"Protected Reviewer Route?"}
    PublicDemo["/api/demo/* routes"]
    TokenCheck{"ADMIN_API_TOKEN set?"}
    BearerCheck{"Valid Authorization: Bearer?"}
    Fail403["403 Forbidden (fail closed)"]
    Fail401["401 Unauthorized"]
    DemoStore["backend/data/demo_*.json (unverified, no delete)"]
    ReviewerStore["backend/data/reviewer_*.json (access_authenticated=true)"]

    Req --> AuthCheck
    AuthCheck -- "No (Demo)" --> PublicDemo --> DemoStore
    AuthCheck -- "Yes (Reviewer)" --> TokenCheck
    TokenCheck -- "No" --> Fail403
    TokenCheck -- "Yes" --> BearerCheck
    BearerCheck -- "No / Legacy Header" --> Fail401
    BearerCheck -- "Yes" --> ReviewerStore
```

---

## 12. Caching, Persistence, and Rate Limiting

```mermaid
flowchart TD
    In["POST /api/* Request"]
    Validate["Pydantic Request Validation"]
    RateLimit["SlidingWindowRateLimiter (TRUSTED_PROXY_COUNT)"]
    CacheCheck{"use_cache & hit & unexpired?"}
    Hit["Return cached JSON (cached=true)"]
    Call["Call sarvam_adapter (timeout clamped 1-120s)"]
    Persist["Atomic write (os.replace) to isolated JSON store"]
    CacheSave["Store in backend/cache/ (TTL + max entries)"]
    Err["format_redacted_exception -> logger.error + sanitized HTTP 502"]

    In --> Validate --> RateLimit --> CacheCheck
    CacheCheck -- "Yes" --> Hit
    CacheCheck -- "No" --> Call
    Call -- "OK" --> CacheSave --> Persist
    Call -- "Exception" --> Err
```

- **Rate limiting:** Uses `SlidingWindowRateLimiter` with `threading.Lock` and stale-IP eviction. Honors `X-Forwarded-For` rightmost trusted hop only when `TRUSTED_PROXY_COUNT > 0`.
- **Disk cache:** Stores SHA-256-keyed JSON entries (including base64 WAV audio) in `backend/cache/` with TTL (`CACHE_TTL_SECONDS`) and max-entry pruning (`CACHE_MAX_ENTRIES`).

---

## 13. Error Handling, Timeouts, and Secret Redaction

- **Fail-closed timeouts:** `sarvam_adapter.get_client()` clamps `SARVAM_TIMEOUT_SECONDS` to `[1.0, 120.0]` and raises `RuntimeError` if the installed `sarvamai` SDK raises `TypeError` on `timeout=...`.
- **Shared redaction:** `redact_text()` strips `Bearer ...`, `api_subscription_key=...`, `sk-*` patterns, and configured `SARVAM_API_KEY` / `ADMIN_API_TOKEN` values **before** truncating to 260 characters.
- **HTTP responses:** Use `sanitize_error_message(exc)` (delegates to `redact_text()`).
- **Server logs:** All 6 backend error handlers use `logger.error("...: %s", format_redacted_exception(e))`, preserving stack frames without logging raw exception messages. Zero `logger.exception(` calls remain in `backend/*.py`.
- **Temp files:** `run_stt_bytes()` removes temporary audio files in a `finally` block and logs only `os.path.basename(tmp_path)` if cleanup fails.

---

## 14. Export and Reporting Architecture

- Supported export formats: **JSON**, **CSV** (formula-injection neutralized against leading `=`, `+`, `-`, `@`), and **Markdown**.
- Demo exports (`GET /api/demo/export/{test_id}`) read strictly from demo storage and label records unverified.
- Reviewer exports (`GET /api/export/{test_id}`) require `Authorization: Bearer` and are downloaded via authenticated `fetch` + `Blob` in the frontend (never unauthenticated anchor links).

---

## 15. Deployment Architecture (v0.2.0 Deployed vs v0.3.0 Undeployed)

```mermaid
flowchart TB
    subgraph Deployed["Currently Live (main — v0.2.0)"]
        VLive["Vercel: echobreak-sarvam.vercel.app"]
        RLive["Render: echobreak-sarvam.onrender.com"]
        VLive --> RLive
    end

    subgraph Pending["Feature Branch (not yet deployed — v0.3.0)"]
        Branch["feature/echobreak-v0.3-beta-testing"]
        CI["GitHub Actions: Backend 59 Tests + Frontend Build"]
        Branch --> CI
    end
```

- **Live today:** Render (`https://echobreak-sarvam.onrender.com/docs`) and Vercel (`https://echobreak-sarvam.vercel.app`) reflect `main` (`v0.2.0`).
- **Undeployed:** All `v0.3.0` work on `feature/echobreak-v0.3-beta-testing` has not been merged or deployed. Render config is defined in `render.yaml` (`rootDir: backend`, `TRUSTED_PROXY_COUNT: "1"`, `DEMO_MODE: "true"`).
