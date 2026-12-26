# EchoBreak — Telephone-Loop Fix & Safety Audit Report

> **Date:** 2026-12-26 (IST)  
> **Branch:** `feature/echobreak-v0.3-beta-testing`  
> **HEAD (unchanged — no commit/push performed):** `ba4c42fe4ea77072ceaab093ddf0fd27178a11e8`  
> **Final Status:** **`READY FOR EXPLICIT LIVE-TEST APPROVAL`**

---

## 1. Initial Bug and Root Cause
In `backend/live_validate.py`, `_run_tts_check(check_id, model_id, tier)` hardcoded `text=TTS_TEST_TEXT` and `input_chars=len(TTS_TEST_TEXT)`. Although the telephone loop updated `current = heard` after each Saaras STT pass, it never passed `current` into `_run_tts_check()`. As a result, every round re-synthesized the original `TTS_TEST_TEXT` instead of propagating the previous round's transcript. Additionally, `telephone_summary` omitted per-round metrics, `metric_basis`, and early-stopping status when 0 rounds succeeded.

## 2. Files Modified / Created
- **Modified:** `backend/live_validate.py`
- **Modified:** `backend/tests/test_live_validate.py`
- **Created:** `docs/ECHOBREAK_TELEPHONE_LOOP_FIX_REPORT.md`

*(No commit, push, merge, branch switch, or deployment was performed. `backend/.env` was never read, printed, or modified.)*

## 3. Implementation Details
1. Refactored `_run_tts_check(check_id, model_id, tier, input_text: str = TTS_TEST_TEXT)` to send `text=input_text` and record `input_chars=len(input_text)` while preserving default `TTS_TEST_TEXT` behavior for standalone TTS checks.
2. Updated the telephone loop in `run_validation()`:
   - Round 1 input = `TTS_TEST_TEXT`.
   - Round `r` passes `input_text=current` (the actual STT transcript from round `r - 1`).
   - Stops immediately on TTS failure, STT failure, exhausted call budget, or empty/whitespace-only transcript.
   - Computes `wer_vs_original` and `cer_vs_original` strictly against `TTS_TEST_TEXT` for every completed round.
   - Stores only `input_sha256_8`, `heard_sha256_8`, character counts, error counts, and metrics — never raw transcripts, raw base64 audio, or secrets.
   - Always populates `telephone_summary` with `metric_basis: "original_reference"`, `original_reference_sha256_8`, `rounds_requested`, `rounds_completed`, `rounds`, `wer_r1`, `wer_rn`, `wer_drift_r1_to_rn`, and `stopped_early_reason`.
3. Switched `_run_tts_check` error messages to `redact_text(str(exc))` for consistent regex redaction of Bearer tokens, subscription keys, `sk-*` patterns, and env secrets.

## 4. Regression Test Results
- **Command:** `cd backend; .\.venv\Scripts\python.exe -m py_compile live_validate.py tests\test_live_validate.py; .\.venv\Scripts\python.exe -m unittest discover -s tests -v`
- **Result:** **`43 / 43 PASSED`** in `0.589s` *(all Sarvam SDK calls mocked; zero network requests, zero API charges)*.
- **New telephone-loop tests in `backend/tests/test_live_validate.py`:**
  1. `test_telephone_loop_propagates_transcripts_across_3_rounds_and_scores_vs_original` (proves standalone `tts_v4` uses `TTS_TEST_TEXT`, R1 uses `TTS_TEST_TEXT`, R2 uses R1 transcript, R3 uses R2 transcript, WER/CER match original reference, and raw transcripts/audio/keys are absent from serialized report).
  2. `test_telephone_loop_stops_on_empty_transcript`.
  3. `test_telephone_loop_stops_on_tts_failure`.
  4. `test_telephone_loop_stops_on_stt_failure`.
  5. `test_telephone_loop_respects_call_budget`.
- `git diff --check`: clean.

## 5. Dry-Run Verification Results
- **Command:** `.\.venv\Scripts\python.exe live_validate.py --checks tts_v4,stt,translate,llm,telephone --max-calls 2 --rounds 1 --timeout-s 10 --max-retries 0`
- **Observed Output:**
  - `mode`: `"dry_run"`
  - `api_key_configured`: `true`
  - `preview_tts_configured`: `false`
  - `calls_used`: `0`
  - All 5 checks reported `outcome: "dry_run"`, `verification_status: "NOT TESTED"`.
  - No network calls and zero secret exposure.

## 6. SDK Timeout Audit (`sarvamai 0.1.52`)
- Verified via `inspect.signature(SarvamAI.__init__)` and `inspect.getsource(SarvamAI.__init__)`:
  - `SarvamAI` explicitly accepts `timeout: Optional[float] = None`.
  - When omitted, SDK defaults to `60s`; when supplied (`timeout=safe_timeout`, clamped to `[1.0, 30.0]`), it constructs `httpx.Client(timeout=_defaulted_timeout, ...)`, enforcing timeout across all sync HTTP operations.
  - `live_validate.py` fails closed (`outcome: "blocked"`) if `SarvamAI(..., timeout=...)` raises `TypeError`.

## 7. API Budget & Safety Audit
- `safe_max_calls` clamped to `[1, 12]`; `safe_rounds` clamped to `[1, 3]`; `safe_timeout` clamped to `[1.0, 30.0]`; `safe_retries` clamped to `[0, 1]`.
- Every attempt (including retries) increments `budget["used"]` inside `_call_with_budget()` before invoking the SDK; once `used >= max`, no further network call is made.
- Retries skip `400`, `401`, `403`, `404`, `422`.
- STT enforces `<= 30.0s` duration and `<= 2 MB` size caps; temp WAV file is deleted in `finally` with `temp_file_cleaned` recorded.
- Error messages are redacted and truncated to 260 chars.

## 8. Remaining Blockers
- **Live testing not yet authorized:** Do not pass `--confirm-live` until the user explicitly approves.
- **Official Early Preview (`PREVIEW_TTS_MODEL`):** **`BLOCKED`** — unset (`preview_tts_configured: false`); do not substitute `bulbul:v4-flash` or `bulbul:v3`.
- **Human baselines:** `backend/baselines.json` remains empty (`[]`).
- **Commit/push/merge/deploy:** Not performed (per instructions).

## 9. Git Branch and HEAD
- **Branch:** `feature/echobreak-v0.3-beta-testing`
- **HEAD:** `ba4c42fe4ea77072ceaab093ddf0fd27178a11e8`
- **Uncommitted working-tree edits:** `backend/live_validate.py`, `backend/tests/test_live_validate.py`, `docs/ECHOBREAK_TELEPHONE_LOOP_FIX_REPORT.md`.

## 10. Exact Next Recommended Action
Wait for explicit user approval to run a single bounded live check (for example, `.\.venv\Scripts\python.exe live_validate.py --confirm-live --checks tts_v4,stt,translate,llm,telephone --max-calls 8 --rounds 2 --timeout-s 20 --max-retries 0`), keeping `tts_preview` marked `BLOCKED` until Sarvam provides the official `PREVIEW_TTS_MODEL` ID.
