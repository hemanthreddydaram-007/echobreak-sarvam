# EchoBreak — Known Limitations & Blockers

1. **Beta / Preview Model Testing is `BLOCKED`:**
   - The repository does **not** have an official Sarvam Early Preview model ID yet (`PREVIEW_TTS_MODEL` is intentionally blank).
   - `bulbul:v4-flash` and `bulbul:v3` are production models, **not** the unreleased beta model. Do not label them as beta.

2. **Local Live API Execution Requires Credentials:**
   - Running live Sarvam TTS/STT/Translate/LLM tests locally requires setting `SARVAM_API_KEY` in `backend/.env`.

3. **Ephemeral Persistence on Render Free Tier:**
   - `backend/data/demo_history.json`, `backend/data/demo_evaluations.json`, `backend/data/reviewer_history.json`, `backend/data/reviewer_evaluations.json`, and `backend/cache/` live on local disk. On Render's free tier, service restarts/redeploys reset local disk files unless backed by a persistent disk or external database.

4. **Incomplete Multilingual Live Verification:**
   - 19 presets exist across 11 locales, but not all 11 locales have recorded live pass evidence yet in this repository.

5. **Empty Human Baseline Audio Set:**
   - `backend/baselines.json` currently contains `[]`. Real human voice recordings uploaded via `POST /api/baseline` are needed to separate TTS defects from STT defects cleanly.

6. **Saaras Sync REST Audio Limit:**
   - `saaras:v4` synchronous REST rejects audio longer than **30 seconds** (batch API required for longer clips).

7. **WER/CER Are Surface Metrics:**
   - Even with EchoBreak's new error taxonomy flagging `script_normalization` and `currency_format` as harmless candidates, human listening remains the source of truth for pronunciation and intelligibility.

8. **Sarvam 105B Diagnosis Is Advisory:**
   - Automated LLM explanations can make factual or pronoun mistakes; human evaluations are always stored separately.

9. **Access Control & Reviewer Identity Integrity:**
   - **Public Demo Mode (`DEMO_MODE=true`):** Uses strictly isolated files (`backend/data/demo_history.json` and `backend/data/demo_evaluations.json`) via `/api/demo/*` endpoints with `X-EchoBreak-Demo-Mode: true`. Public demo users **cannot** read, export, evaluate, or delete protected reviewer records, and cannot prune caches.
   - **Protected Reviewer Mode (`ADMIN_API_TOKEN` set):** Every protected endpoint (`/api/history`, `/api/history/{id}`, `/api/evaluations`, `/api/export/{id}`, `DELETE /api/history/{id}`, `POST /api/cache/prune`) accepts **exclusively** `Authorization: Bearer <token>` (constant-time `hmac.compare_digest`), even when `DEMO_MODE=true`. Legacy `X-EchoBreak-Token` header fallback has been removed. If `ADMIN_API_TOKEN` is unset, protected reviewer endpoints fail closed (`403`).
   - **Identity limitation:** A shared `ADMIN_API_TOKEN` proves secret possession only (`access_authenticated: true`); it does **not** verify an individual reviewer's identity (`reviewer_identity_verified: false`, `reviewer_verified: false`). Individual SSO/OAuth/OIDC identity verification is out of scope for v0.3.0.
   - **Frontend token storage:** Entered in memory only (React state). Page refresh clears the token. Never stored in `localStorage`, URLs, query parameters, logs, or exports. Exports use authenticated `fetch` + `Blob` downloads.

10. **Audio & Test-Data Retention Policy:**
    - `backend/cache/*.json` stores SHA-256 keyed base64 WAV audio to conserve credits; entries expire automatically via `CACHE_TTL_SECONDS` (default `86400s` = 24h) and are capped by `CACHE_MAX_ENTRIES` (default `100`).
    - `backend/history_store.py` strips base64 `audio` blobs before writing `demo_history.json` and `reviewer_history.json`.
    - `backend/sarvam_adapter.py` writes uploaded STT bytes to a temporary file and deletes it immediately in `finally`.
    - `backend/baselines.json` stores text/metrics/request IDs only (no base64 audio).
    - Do not commit `backend/cache/` or `backend/data/*.json` (all gitignored).

11. **Trusted Proxy Handling:**
    - `TRUSTED_PROXY_COUNT` defaults to `0` (ignores `X-Forwarded-For` completely). On Render (`render.yaml`), `TRUSTED_PROXY_COUNT=1` parses the rightmost trusted hop and validates IP syntax to prevent spoofing.

12. **CI Workflow Status:**
    - `.github/workflows/ci.yml` runs backend `unittest` and frontend `tsc --noEmit` + `next build`. Run `51902937627` on commit `73d78a2` completed with `success` on both jobs (https://github.com/hemanthreddydaram-007/echobreak-sarvam/actions/runs/51902937627). Check the latest run after each subsequent push.
