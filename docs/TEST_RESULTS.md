# EchoBreak — Test Results & Evidence Log

> All results below are strictly grounded in actual executed commands and verified records. Nothing is fabricated.

## 1. Local Automated Verification (2026-12-26)

### Evidence & Verification Classification (Strict Separation)
1. **Mocked Unit & Integration Tests:** **31 / 31 PASSED** locally (`backend/tests/test_echobreak.py`). *Mocks Sarvam SDK inside tests only.*
2. **Actual Sarvam Production API Tests (Local):** **BLOCKED** — `SARVAM_API_KEY` not configured locally (`backend/.env` absent). Prior Dec 25 runs are documented in Section 3 below.
3. **Official Sarvam Early Preview Model Tests:** **BLOCKED** — `PREVIEW_TTS_MODEL` blank until Sarvam emails the official model ID.
4. **Public Demo Evaluations:** Isolated in `demo_evaluations.json`, flagged `access_authenticated: false`, `reviewer_identity_verified: false`, `reviewer_verified: false`, `source: "public_demo_unverified"`.
5. **Authenticated Access (Shared Admin Token):** Verified via `Authorization: Bearer` header (`access_authenticated: true`, `source: "authenticated_shared_token"`).
6. **Individually Verified Reviewer Identity:** **NOT IMPLEMENTED** in v0.3.0 (`reviewer_identity_verified: false`, `reviewer_verified: false`).
7. **GitHub Actions CI (`.github/workflows/ci.yml`):** Verified passing on commit `73d78a2` — Run `51902937627` (`completed / success` on both jobs: https://github.com/hemanthreddydaram-007/echobreak-sarvam/actions/runs/51902937627).

### Backend Unit & Integration Suite
- **Command:** `backend\.venv\Scripts\python.exe -m unittest discover -s backend\tests -v`
- **Result:** **31 / 31 PASSED**
- **Key Security & Isolation Assertions Verified:**
  - Protected reviewer endpoints accept **exclusively** `Authorization: Bearer <token>`; legacy `X-EchoBreak-Token` alone or alongside an invalid Bearer token returns `401`; non-Bearer schemes return `401`; non-ASCII Bearer tokens return `False`/`401` rather than `500`.
  - Public users cannot read, evaluate, export, or delete reviewer records or prune caches even when `DEMO_MODE=true` (`401`).
  - `POST /api/baseline` with `save=true` rejects unauthenticated writes (`401`).
  - Demo endpoints (`/api/demo/*`) cannot cross into reviewer storage (`404` / zero leakage).
  - Protected reviewer endpoints fail closed (`403`) when `ADMIN_API_TOKEN` is unset.
  - Deletion is always rejected in demo scope (`PermissionError`).
  - Shared admin token sets `access_authenticated: true` while keeping `reviewer_identity_verified: false` and `reviewer_verified: false`.
  - JSON export response in backend test omits `ADMIN_API_TOKEN`; CSV export neutralizes formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`); demo exports are stamped `UNVERIFIED_PUBLIC_DEMO` / `UNVERIFIED PUBLIC DEMO EXPORT`. *(Note: frontend `fetch` + `Blob` export behavior is verified by code inspection and TypeScript build, not automated frontend unit tests.)*
  - `TRUSTED_PROXY_COUNT` defeats spoofed prepended `X-Forwarded-For` headers and malformed IPs.
  - Cache TTL expiry deletes expired files and `prune_cache` enforces `max_entries`.
  - `GET /health` returns HTTP `200` and `version: "0.3.0"`.
  - Unverified currency word expansion (`"rs 400"` → `"five hundred rupees"`) is flagged `severity: "warning"`, `is_harmless_candidate: false`.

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
| Backend Health | `https://echobreak-sarvam.onrender.com/health` | **PARTIAL** — initial check returned HTTP `200` (`v0.2.0`, `bulbul:v4-flash`, `bulbul:v3`); follow-up check timed out at 20s (free-tier cold start). |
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
