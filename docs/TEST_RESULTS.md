# EchoBreak — Test Results & Evidence Log

> All results below are strictly grounded in actual executed commands and verified records. Nothing is fabricated.

## 1. Local Automated Verification (2026-12-26)

### Test Classification (Strict Separation)
- **Mocked Unit & Integration Tests:** **23 / 23 PASSED** locally (`backend/tests/test_echobreak.py`). *Mocks Sarvam SDK inside tests only; verifies app logic, validation, auth, proxy parsing, cache retention, and exports.*
- **Real Sarvam API Smoke Tests (Local):** **BLOCKED** — `SARVAM_API_KEY` not configured in local environment (`backend/.env` absent).
- **Official Beta / Preview Model Tests:** **BLOCKED** — `PREVIEW_TTS_MODEL` intentionally left blank until Sarvam emails the official model ID.
- **GitHub Actions CI (`.github/workflows/ci.yml`):** **CONFIGURED / PENDING** — not yet reported as passed until an actual workflow run succeeds on GitHub.

### Backend Unit & Integration Suite
- **Command:** `backend\.venv\Scripts\python.exe -m unittest discover -s backend\tests -v`
- **Result:** **23 / 23 PASSED** in `0.266s`
- **Verified Behaviors:**
  - `normalize_for_metrics` preserves Indic vowel signs/matras.
  - `categorize_error` classifies `AM`/`PM` deletion as `time_marker_loss` (`critical`), numeric mutations as `number_or_date_change` (`critical`), pronoun flips (`మీ` → `నా`) as `pronoun_change` (`high`), `rs 400` → `₹400` as `currency_format` (`is_harmless_candidate=True`), and `mee` → `మీ` as `script_normalization` (`is_harmless_candidate=True`).
  - `inspect_wav_metadata` reads real RIFF/WAV headers (sample rate, channels, duration).
  - `/api/status` reports readiness without leaking `SARVAM_API_KEY` or `ADMIN_API_TOKEN`.
  - `/api/cases` returns 19 presets and honest 11-locale coverage (`NOT TESTED` until runs exist).
  - Invalid language codes and unknown/unconfigured model IDs are rejected with HTTP `422`.
  - Full `/api/telephone` → `/api/history` → `/api/evaluations` → `/api/export/{id}?format=json|csv|markdown` lifecycle passes.
  - `/api/compare` returns exact WER/CER/latency/drift deltas.
  - **Access control:** Missing/wrong token rejected with `401` on history, evaluations, exports, deletion, and cache prune; valid `Authorization: Bearer` / `X-EchoBreak-Token` succeeds and marks `reviewer_verified=true`; `DEMO_MODE=false` without token fails closed (`403`); `DEMO_MODE=true` disables `DELETE` (`403`), sets `X-EchoBreak-Demo-Mode: true`, and flags evaluations `reviewer_verified=false` (`unverified_demo_session`).
  - **Proxy & rate limiting:** `TRUSTED_PROXY_COUNT=0` ignores `X-Forwarded-For`; `TRUSTED_PROXY_COUNT=1` takes the rightmost hop and defeats spoofed prepended IPs; malformed IPs fall back to `request.client.host`; spoofed headers cannot bypass rate limiting (`429`).
  - **Cache retention:** Expired cache entries are deleted and return `None`; `prune_cache` enforces `max_entries`.

*Note: Unit tests mock the Sarvam SDK inside `backend/tests/test_echobreak.py` only; no production code contains mock responses.*

### Frontend Typecheck & Production Build (`web/`)
- **Command:** `cd web; npx tsc --noEmit; npm run build`
- **Result:** **PASS** (exit code `0`)
  - `npx tsc --noEmit`: 0 errors (fixed `LayoutProps<"/">` in `web/app/layout.tsx` to `{ children: React.ReactNode }`).
  - `next build` (Next.js 16.5.3 Turbopack): compiled in `3.8s`, TypeScript finished in `4.4s`, static prerender complete (`/` and `/_not-found`).

### Local Live Sarvam API Smoke Tests
- **Status:** **BLOCKED**
- **Reason:** `SARVAM_API_KEY` is not configured in this local environment (`backend/.env` absent, env var unset).

### Beta / Preview Model Testing (`PREVIEW_TTS_MODEL`)
- **Status:** **BLOCKED**
- **Reason:** Official Sarvam Early Preview model ID email has not been received yet; `PREVIEW_TTS_MODEL` remains intentionally blank.

## 2. Live Deployment Health Checks (2026-12-26)

| Service | URL | Result |
| :--- | :--- | :--- |
| Frontend (Vercel) | `https://echobreak-sarvam.vercel.app` | **PASS** (HTTP `200`) |
| Backend Docs (Render) | `https://echobreak-sarvam.onrender.com/docs` | **PASS** (HTTP `200`, 937 bytes) |
| Backend OpenAPI | `https://echobreak-sarvam.onrender.com/openapi.json` | **PASS** (HTTP `200`, v`0.2.0`) |
| Backend Health | `https://echobreak-sarvam.onrender.com/health` | **PASS** (`bulbul:v4-flash`, `bulbul:v3`) |
| Backend Cases | `https://echobreak-sarvam.onrender.com/api/cases` | **PASS** (19 cases, 11 locales) |
| Backend Baselines | `https://echobreak-sarvam.onrender.com/api/baselines` | **PASS** (HTTP `200`, `0` baselines) |

*Note: The live Render instance is still running `v0.2.0` until the updated `v0.3.0` branch is pushed and redeployed.*

## 3. Previously Observed Sarvam Model Findings (from Repo README & Dec 25 Gemini Log)

These findings were recorded during prior live runs on `bulbul:v4-flash` + `saaras:v4` + `sarvam-105b` and submitted via Sarvam's official Product Feedback form:

1. **Time-marker drop & re-insertion (`te_codemix_roman`):**
   - Input: `"Mee train ticket PNR 651209 confirm ayindi, platform number 4 daggara 7:15 AM ki reach avvandi."`
   - Observed: Round 1 dropped `"AM"` (`"7:15-కి"`, `tts_request_id: 20261225_02a60f54-0cd0-4806-a5f8-165a87cee854`), Round 2 stayed `"7:15 కి"`, Round 3 re-inserted `"AM"` (`"7:15 AM-కి"`).
2. **Non-deterministic code-mix drift & WER inflation (`saaras:v4`):**
   - Observed: Identical Romanised Telugu input shifted `mee → మీ` in one run vs `mee → me → EME` in another; Odia `rs 400 → ₹400` inflated raw WER (`0.182`) while remaining intelligible.
3. **LLM Judge Blind Spot (`sarvam-105b`):**
   - Observed: Prior prompt allowed `sarvam-105b` to misclassify dropping `"AM"` as harmless formatting and flip `"మీ"` (*your*) to `"నా"` (*my*). The updated prompt in `backend/sarvam_adapter.py` explicitly forbids both behaviors.
4. **Saaras Sync REST 30s Cap (Verified Live):**
   - Observed: Uploading >30s MP3 returned HTTP `400` (`request_id: 20261225_b34a7e68-571d-4b17-9306-9e805ee8fcbf`).

## 4. Multilingual Coverage Status (Honest)

- Presets exist for all **11 locales** (`en-IN`, `hi-IN`, `te-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`).
- Prior live end-to-end evidence exists for **`te-IN`** and **`od-IN`** (plus `en-IN` smoke tests).
- Remaining presets (`hi-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`) require live smoke-testing with a valid `SARVAM_API_KEY` before being claimed as `TESTED`.
