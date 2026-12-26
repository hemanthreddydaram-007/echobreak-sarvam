# EchoBreak — Live Sarvam API Validation Results

> **Date:** 2026-12-26 (IST)  
> **Branch:** `feature/echobreak-v0.3-beta-testing`  
> **Harness:** `backend/live_validate.py` (bounded, credit-protected, defaults to `--dry-run`)

## Credential Check (No Secrets Exposed)
- `SARVAM_API_KEY` in environment: **absent** (`False`).
- `backend/.env` exists: **No** (`False`).
- `PREVIEW_TTS_MODEL` in environment: **absent** (`False`).
- Live billable API calls attempted in Phase 2: **0**.

## Integration Validation Matrix

| Integration | Model ID | Tier | Local Phase 2 Status | Prior Historical Evidence | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Bulbul TTS** | `bulbul:v4-flash` | production | **`BLOCKED`** | `PARTIALLY VERIFIED` (Dec 25 `te-IN` run, `tts_request_id: 20261225_02a60f54-0cd0-4806-a5f8-165a87cee854`) | Blocked locally by absent `SARVAM_API_KEY`. |
| **Bulbul TTS** | `bulbul:v3` | production | **`BLOCKED`** | **`NOT TESTED`** | No saved `bulbul:v3` live run evidence in repo. |
| **Bulbul TTS (Preview)** | `PREVIEW_TTS_MODEL` (unset) | beta_preview | **`BLOCKED`** | **`BLOCKED`** | Official Early Preview model ID not yet received. |
| **Saaras STT** | `saaras:v4` (`codemix`, `word` timestamps) | production | **`BLOCKED`** | `PARTIALLY VERIFIED` (Dec 25 `te-IN`/`od-IN` runs + >30s HTTP `400`, `request_id: 20261225_b34a7e68-571d-4b17-9306-9e805ee8fcbf`) | Blocked locally by absent `SARVAM_API_KEY`. |
| **Mayura Translate** | `mayura:v1` | production | **`BLOCKED`** | **`NOT TESTED`** (no logged `request_id` in repo) | Blocked locally by absent `SARVAM_API_KEY`. |
| **Sarvam 105B LLM** | `sarvam-105b` | production | **`BLOCKED`** | `PARTIALLY VERIFIED` (prior blind spot logged; updated prompt not yet re-tested live) | Blocked locally by absent `SARVAM_API_KEY`. |
| **Telephone Loop (E2E)** | `bulbul:v4-flash` → `saaras:v4` | production | **`BLOCKED`** | `PARTIALLY VERIFIED` (prior Dec 25 `te_codemix_roman` & `od_codemix_native`) | Blocked locally by absent `SARVAM_API_KEY`. |

## How to Run Live Validation Once Credentials Are Available
```bash
# 1. Inspect plan without spending credits (dry-run default)
backend\.venv\Scripts\python.exe backend\live_validate.py

# 2. Run bounded live check (max 8 calls, max 2 rounds, 20s timeout)
backend\.venv\Scripts\python.exe backend\live_validate.py --confirm-live --checks tts_v4,tts_v3,stt,translate,llm,telephone --max-calls 8 --rounds 2 --timeout-s 20 --output backend\data\live_validation_report.json
```

*Unit tests covering `live_validate.py` safety guards (`dry_run`, missing-key `BLOCKED`, `PREVIEW_TTS_MODEL` `BLOCKED`, secret redaction, 4xx non-retry) are classified **`VERIFIED MOCKED`** — they never make live Sarvam calls.*
