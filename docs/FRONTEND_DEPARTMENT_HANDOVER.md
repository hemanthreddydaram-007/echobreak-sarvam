# EchoBreak — Frontend Department Handover

> **Date:** 2026-12-26 (IST)  
> **Branch:** `feature/echobreak-v0.3-beta-testing` (`HEAD`: `ba4c42fe4ea77072ceaab093ddf0fd27178a11e8`)  
> **Frontend Stack:** Next.js `16.5.3` (App Router + Turbopack), React `19.3.1`, Tailwind CSS `4`  
> **Build Status:** **PASS** (`npx tsc --noEmit` 0 errors, `npm run build` exit `0`)

---

## 1. Local Setup & Environment
```bash
cd web
npm install
# Create web/.env.local with:
# NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
npm run dev
```
Production frontend URL (currently serving `main` / `v0.2.0` until merge/redeploy): `https://echobreak-sarvam.vercel.app`.

## 2. Architecture & Key Files
- `web/app/layout.tsx` — Root layout loading `Geist` / `Geist_Mono` fonts.
- `web/app/globals.css` — Tailwind v4 import and `--font-geist-sans` body binding.
- `web/app/page.tsx` — 7-tab client workspace (`dashboard`, `runner`, `compare`, `suite`, `drift`, `history`, `status`), in-memory `adminToken` state, `clearSessionRunState()`, and error banners.
- `web/lib/api.ts` — Typed REST client for all backend endpoints, `getAuthHeaders()`, and authenticated `fetch` + `Blob` export helper `downloadExport()`.
- `web/components/DriftChart.tsx` — SVG WER/CER line chart (supports optional comparison overlay).
- `web/components/SuiteTable.tsx` — 19-preset / 11-locale table with filters and coverage cards.
- `web/components/HistoryAndEval.tsx` — History table, export buttons, human evaluation form, judgments list, Markdown report copy/print.
- `web/components/StatusPanel.tsx` — Live `/api/status` product matrix, CORS, access control, and cache retention stats.

## 3. Complete Backend API Contract (`v0.3.0`)

| Endpoint | Method | Auth | Request / Response Highlights |
| :--- | :--- | :--- | :--- |
| `/health` | `GET` | Public | `{ status, version: "0.3.0", default_tts_model, preview_tts_configured, models[] }` |
| `/api/status` | `GET` | Public | Readiness flags (no secrets), `allowed_origins`, `rate_limit`, `access_control`, `cache`, `products[]` |
| `/api/cases` | `GET` | Optional `Bearer` | `{ cases[], models[], speakers{}, coverage[] }` (switches coverage scope to `reviewer` when authenticated) |
| `/api/telephone` | `POST` | Public (saves to `demo` or `reviewer`) | `{ text (1..500), language, model, speaker?, pace (0.5..2.0), enable_preprocessing, rounds (1..5), use_cache, case_id? }` → `{ test_id, timestamp, rounds[], warnings[], cached, storage_scope, access_authenticated }` |
| `/api/compare` | `POST` | Public (saves to `demo` or `reviewer`) | `{ text, language, baseline_model, candidate_model, baseline_speaker?, candidate_speaker?, pace, enable_preprocessing, rounds, use_cache }` → `{ baseline, candidate, deltas, warnings[] }` |
| `/api/bug` | `POST` | Public (saves to `demo` or `reviewer`) | `{ text, language, model, speaker?, pace, enable_preprocessing, runs (1..5), use_cache, case_id? }` → `{ voice_suspect, bugs[], report (Markdown), runs[] }` |
| `/api/translate` | `POST` | Public | `{ text (1..1000), target_language_code, source_language_code ("auto" or locale), mode ("formal"\|"modern-colloquial"\|"classic-colloquial"\|"code-mixed"), output_script?, use_cache }` → `{ translated_text, latency_ms, request_id, cached }` |
| `/api/analyze` | `POST` | Public | `{ original (1..500), heard (1..5 strings), use_cache }` → `{ text, cached }` |
| `/api/baseline` | `POST` | `Bearer` required if `save=true` | Multipart: `text (<=500)`, `language`, `case_id?`, `save`, `audio (<=10 MB, .wav/.mp3/.m4a/.ogg/.flac/.webm)` |
| `/api/baselines` | `GET` | Public | `{ baselines: [] }` (currently empty) |
| `/api/demo/history` | `GET` | Demo (`DEMO_MODE=true`) | Isolated `demo_history.json` list + `X-EchoBreak-Demo-Mode: true` |
| `/api/demo/history/{id}` | `GET` | Demo | Single demo run + demo evaluations |
| `/api/demo/evaluations` | `GET` / `POST` | Demo | Always `access_authenticated: false`, `reviewer_identity_verified: false`, `reviewer_verified: false` |
| `/api/demo/export/{id}` | `GET` | Demo | `?format=json\|csv\|markdown` — stamped `UNVERIFIED PUBLIC DEMO EXPORT` |
| `/api/history` | `GET` | `Bearer` only | Isolated `reviewer_history.json` list |
| `/api/history/{id}` | `GET` / `DELETE` | `Bearer` only | Read or delete reviewer run (`401` on invalid/missing token, `403` when `ADMIN_API_TOKEN` unset) |
| `/api/evaluations` | `GET` / `POST` | `Bearer` only | `access_authenticated: true`, `reviewer_identity_verified: false`, `reviewer_verified: false` |
| `/api/export/{id}` | `GET` | `Bearer` only | `?format=json\|csv\|markdown` — use `downloadExport()` Blob fetch |
| `/api/cache/prune` | `POST` | `Bearer` only | Prunes expired/overflow disk cache entries |

## 4. Authentication & Demo/Reviewer Behavior
- **Header format:** Protected reviewer endpoints accept **exclusively** `Authorization: Bearer <ADMIN_API_TOKEN>`. Legacy `X-EchoBreak-Token` is rejected (`401`).
- **Token storage:** Keep in React `useState` **in memory only**. Never store in `localStorage`, `sessionStorage`, cookies, URLs, or logs. Refreshing the page locks the UI back to Public Demo Mode.
- **Mode switching:** Both `handleUnlockReviewer()` and `handleClearToken()` call `clearSessionRunState()`. `handleClearToken()` synchronously clears `history`, `evaluations`, and `selectedTestId` **before** fetching demo data.
- **Exports:** Always call `downloadExport(testId, format, accessMode, adminToken)` — never place tokens in `<a href>` URLs.
- **Banner:** Keep **`PUBLIC DEMO — UNVERIFIED DATA`** visible whenever `accessMode === "demo"`.

## 5. Error States & Known Limitations
- `401` — Missing/invalid/non-Bearer token. Show message in `authStatusMsg` (`role="alert"`), clear token, do not auto-retry.
- `403` — `ADMIN_API_TOKEN` not configured on backend (fail-closed) or `DEMO_MODE=false`.
- `422` — Invalid language, model, translation mode, or field bounds.
- `429` — Rate limit exceeded (25 uncached req/60s per IP). Prompt user to wait or enable disk cache.
- `502` — Upstream Sarvam API error (backend already sanitizes & redacts secrets).
- **Known limitations:** No frontend unit/E2E test runner yet; no human baseline audio upload UI yet; `fetchCases` does not yet pass `adminToken` for reviewer-scoped coverage; Render free-tier cold starts take ~20–30s; `PREVIEW_TTS_MODEL` stays `BLOCKED` until Sarvam issues the official ID.
