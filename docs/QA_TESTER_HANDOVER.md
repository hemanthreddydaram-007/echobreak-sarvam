# EchoBreak — QA / Testing Department Handover

> **Date:** 2026-12-26 (IST)  
> **Branch:** `feature/echobreak-v0.3-beta-testing` (`HEAD`: `ba4c42fe4ea77072ceaab093ddf0fd27178a11e8`)  
> **Automated Test Status:** **`52 / 52 PASSED`** (mocked Sarvam SDK inside tests only; `0.575s`)

---

## 1. Environment Setup
```powershell
# Backend
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt httpx
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

# Frontend
cd web
npm install
npx tsc --noEmit
npm run build
```
*(Never commit `backend/.env` or `web/.env.local`. Never share or paste `SARVAM_API_KEY` into bug reports.)*

## 2. Test Fixtures & Verified Character Counts (`backend/test_cases.json`)
- **Total:** 19 presets across 11 locales — **1,445 raw chars / 1,446 NFC chars**.
- **Phase D1 (`en-IN`, `hi-IN`, `te-IN`):** 10 presets, **793 chars**.
- **Phase D2 (`ta-IN`, `kn-IN`, `ml-IN`):** 4 presets, **310 chars**.
- **Phase D3 (`bn-IN`, `mr-IN`, `od-IN`):** 3 presets, **226 raw / 227 NFC chars** (`bn_codemix_native` contains non-NFC `U+09DF`).
- **Phase D4 (`gu-IN`, `pa-IN`):** 2 presets, **116 chars**.
- **Human baselines (`backend/baselines.json`):** Empty (`[]`). Do **not** populate with synthetic audio/ratings.

## 3. Automated Regression Suite Inventory (52 Tests)
- `DriftEvalTests` (14 tests): NFC normalization, Indic matra preservation (`Mn`/`Mc`), `time_marker_loss` (including attached `7pm`), `number_or_date_change`, `pronoun_change` (same-script & cross-script `"mee"` → `"నా"`), `script_normalization`, `currency_format` (exact digits vs unverified English/Indic word expansion vs multi-number list separation), real WAV header parsing.
- `ApiIntegrationTests` (7 tests): `/health` (`v0.3.0`) & `/api/status` secret non-leakage, `/api/cases` coverage matrix, invalid locale/model `422`, `/api/translate` validation & redacted `502`, `analyze_drift_with_meta()` metadata capture, full demo telephone→history→eval→export flow, `/api/compare` deltas + speaker-mismatch warning.
- `AccessControlAndIsolationTests` (11 tests): Bearer-only auth (rejects legacy `X-EchoBreak-Token`, `Basic`, non-ASCII Bearer), fail-closed `403` when token unset, demo/reviewer store isolation, demo delete always raises `PermissionError`, `POST /api/baseline` `save=true` requires auth, CSV formula-injection escaping, honest `reviewer_identity_verified: false`.
- `ProxyAndRateLimitTests` (4 tests): `TRUSTED_PROXY_COUNT=0` ignores `X-Forwarded-For`, rightmost hop defeats spoofing, malformed IP fallback, spoofed XFF returns `429`.
- `CacheRetentionTests` (4 tests): TTL expiry, `max_entries` pruning, stale-IP eviction thread safety, dual-secret error redaction.
- `LiveValidateTests` (12 tests): Missing-key `BLOCKED`, default `dry_run`, regex secret redaction, 4xx non-retry, 3-round transcript propagation (R1→R2→R3), original-reference WER/CER, empty/TTS/STT stop conditions, call budget cap, fail-closed `get_client()` timeout, empty `mayura:v1` / `sarvam-105b` rejection, `LLM_DIFF_FIXTURE` check.

## 4. Safe Dry-Run & Approved Live Validation Commands
```powershell
# Non-billable dry-run (always safe, 0 API calls)
cd backend
.\.venv\Scripts\python.exe live_validate.py --checks tts_v4,stt,translate,llm,telephone --max-calls 2 --rounds 1 --timeout-s 10 --max-retries 0

# ONLY after confirming Indus credit balance & explicit phase approval:
# Phase A (Mayura, 1 call, 0 retries)
.\.venv\Scripts\python.exe live_validate.py --confirm-live --checks translate --max-calls 1 --max-retries 0 --timeout-s 20

# Phase B (Sarvam 105B diff probe, 1 call, 0 retries)
.\.venv\Scripts\python.exe live_validate.py --confirm-live --checks llm --max-calls 1 --max-retries 0 --timeout-s 20

# Phase C (2-round telephone loop, max 4 calls, 0 retries)
.\.venv\Scripts\python.exe live_validate.py --confirm-live --checks telephone --max-calls 4 --rounds 2 --max-retries 0 --timeout-s 20
```

## 5. Manual QA Checklist (When Live/Deployed)
- Confirm `PUBLIC DEMO — UNVERIFIED DATA` banner appears by default and disappears only after valid Bearer unlock.
- Confirm pressing `Enter` in token input unlocks reviewer mode; wrong token shows red error (`role="alert"`).
- Confirm clicking `Clear Token / Lock` clears history, evaluations, rounds, and `lastTestId` immediately.
- Confirm `JSON`, `CSV`, and `MD` downloads work via Blob fetch (no token in browser URL bar).
- Confirm `PREVIEW_TTS_MODEL` shows `BLOCKED` until Sarvam issues the official model ID.
- Follow [HUMAN_BASELINE_PROTOCOL.md](HUMAN_BASELINE_PROTOCOL.md) for any real participant audio recordings.

## 6. Verified Evidence References
- Live Phase 1 Bulbul `bulbul:v4-flash`: `20261226_403ace91-41e0-4d27-9fba-e7343846e8f4` (`1659.7 ms`, HTTP `200`, `7.68s` WAV).
- Live Phase 1 Saaras `saaras:v4`: `20261226_d8d15f9a-0920-4a5e-b967-8d165e74925e` (`692.5 ms`, HTTP `200`, `temp_file_cleaned: true`).
- Central ledgers: [ECHOBREAK_VALIDATION_LEDGER.md](ECHOBREAK_VALIDATION_LEDGER.md), [ECHOBREAK_BUDGET_LEDGER.md](ECHOBREAK_BUDGET_LEDGER.md), [SPECIAL_TRACK_EVIDENCE_INDEX.md](SPECIAL_TRACK_EVIDENCE_INDEX.md).
