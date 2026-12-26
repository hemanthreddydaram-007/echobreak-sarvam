# EchoBreak — Master Validation Campaign Report

> **Date:** 2026-12-26 (IST)  
> **Repository:** `hemanthreddydaram-007/echobreak-sarvam`  
> **Branch:** `feature/echobreak-v0.3-beta-testing` (HEAD: `ba4c42fe4ea77072ceaab093ddf0fd27178a11e8`, uncommitted changes preserved)  
> **`main`:** Untouched at `b6219fa613e021a34031e84be734aa22300a1832`  
> **Status:** **`OFFLINE AUDIT COMPLETE — READY FOR PHASE AUTHORIZATION`**

---

## 1. Global Credit Budget & Execution Ledger

- **Reported total allocation:** `1,000` credits
- **Maximum permitted testing expenditure:** `750` credits
- **Protected reserve:** `250` credits
- **Budget gate status:** Actual remaining credit balance & Sarvam INR-to-credit conversion **require user-provided Indus dashboard verification** before any further billable phase is authorized.

| Phase | Product / Model | Purpose | Req Count | Retries | Est. Cost (INR ref, excl. GST) | Actual Credit Deduction | Request ID / Latency / Status |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| **Prior Phase 1** | Bulbul `bulbul:v4-flash` | TTS smoke check (`49` chars, `7.68s` WAV, `16000 Hz`, `245804` bytes) | 1 | 0 | ~₹0.098 | `UNKNOWN — DASHBOARD VERIFICATION REQUIRED` | `20261226_403ace91-41e0-4d27-9fba-e7343846e8f4` · `1659.7 ms` · HTTP `200` · **`VERIFIED LIVE`** |
| **Prior Phase 1** | Saaras `saaras:v4` | STT smoke check (reused Phase 1 WAV, `temp_file_cleaned: true`) | 1 | 0 | ~₹0.063 | `UNKNOWN — DASHBOARD VERIFICATION REQUIRED` | `20261226_d8d15f9a-0920-4a5e-b967-8d165e74925e` · `692.5 ms` · HTTP `200` · **`VERIFIED LIVE`** |
| **Phase A (Proposed)** | Mayura `mayura:v1` | 1 EN→HI code-mixed translation (`40–48` chars) | 1 | 0 | Verify billing rate | Pending authorization | **`NOT TESTED`** |
| **Phase B (Proposed)** | Sarvam `sarvam-105b` | 1 bounded drift-analysis probe (~260 chars, `max_tokens=160`) | 1 | 0 | Verify billing rate | Pending authorization | **`NOT TESTED`** |
| **Phase C (Proposed)** | Bulbul + Saaras | 2-round telephone loop (`max_retries=0`: **4** calls worst-case; `max_retries=1`: **8** calls worst-case) | 4–8 | 0–1 | Verify billing rate | Pending authorization | **`NOT TESTED`** |
| **Phase D1–D4 (Proposed)** | 11-locale batches | D1: `en,hi,te` (10 presets, 793 chars) · D2: `ta,kn,ml` (4, 310 chars) · D3: `bn,mr,od` (3, 226 raw / 227 NFC chars) · D4: `gu,pa` (2, 116 chars) | 19 TTS + 19 STT (1 round) | 0 | ~₹2.89 TTS ref (1 round, excl. GST) + STT | Pending authorization | **`NOT TESTED`** |
| **Preview TTS** | `PREVIEW_TTS_MODEL` | Official Early Preview benchmark | 0 | 0 | N/A | N/A | **`BLOCKED`** (model ID unset) |

*Total billable API calls executed during this offline campaign:* **`0`** (cumulative verified Phase 1 calls: **`2`**).

---

## 2. Parallel Agent Audit Summaries (All Read-Only, Zero Live Calls)

### Agent 1 — Mayura Translation (`mayura:v1`)
- Confirmed `numerals_format="international"`, 1,000-char enforcement, and `en-IN` coercion to `mode="formal"`.
- Gaps found: `source_language_code` and `mode` lack strict enum validation; `run_translate()` does not reject empty `translated_text`; `live_validate.py` calls `client.text.translate()` directly and does not inspect `translated_text` (empty output could mark `VERIFIED LIVE`). Zero dedicated mocked tests for `/api/translate` / `run_translate` yet.
- Phase A plan: 1 call (`--checks translate --max-calls 1 --max-retries 0`), asserting non-empty output, `"4829"` verbatim, and currency preservation (extend to include `"at 6 PM."` = 48 chars if testing time preservation).

### Agent 2 — Sarvam 105B LLM (`sarvam-105b`)
- Confirmed auxiliary-only role (`analyze_drift` never feeds `compute_metrics_and_diff`, `voice_suspect`, or human eval records).
- Gaps found: `analyze_drift()` drops `latency_ms`/`request_id`/token usage; `live_validate.py` standalone `--checks llm` compares `TTS_TEST_TEXT` to itself (no diff to detect!) and does not check non-empty `choices[0].message.content`.
- Phase B plan: 1 bounded probe (~260 chars, `max_tokens=160`) with intentional number/currency/PM/omission diffs.

### Agent 3 — Telephone-Loop Validation
- **PASS:** Verified R1=`TTS_TEST_TEXT`, R2=R1 STT transcript, R3=R2 STT transcript; WER/CER always scored vs `TTS_TEST_TEXT` (`metric_basis: "original_reference"`); SHA-256 fingerprints only (zero raw audio/transcript leakage); stop conditions on TTS failure, STT failure, empty transcript, and call budget.
- Exact worst-case calls for 2-round Phase C (`checks=["telephone"]`, `rounds=2`): **4 requests** (`max_retries=0`) or **8 requests** (`max_retries=1`).

### Agent 4 — Multilingual Validation (11 Locales, 19 Presets, 1,445 Raw Chars)
- Confirmed `bulbul:v4-flash` speaker catalog has only `_en_`, `_hi_`, `_enhi_` speakers (13/19 presets fall back to `simran_en_customer`).
- **New finding:** `bn_codemix_native` contains **`U+09DF` (`BENGALI LETTER YYA`)**, a non-NFC character (81 raw chars → 82 NFC chars) — validating our NFC normalization fix.
- Entity gaps: dates in only 2 presets (`en`, `te`), time markers missing in 7 locales (`ta`, `mr`, `gu`, `kn`, `ml`, `pa`, `od`), no paise/decimals or lakh/crore grouping.
- Recommended 4 small batches: D1 (793 chars), D2 (310 chars), D3 (226 raw / 227 NFC chars), D4 (116 chars).

### Agent 5 — Metrics & Benchmark Audit (`drift_eval.py`)
- Verified NFC normalization, punctuation stripping (`P*`) preserving Indic matras (`Mn`/`Mc`), cross-script `CANONICAL_PRONOUNS` fix (`"mee"` → `"నా"` flagged `pronoun_change`/`high`), list-based multi-number currency fix, and hardened currency word-expansion warning.
- Remaining risks: timestamp index drift when punctuation splits tokens, non-pronoun pure Latin↔Indic swaps masked as `script_normalization`, English-only currency word list (`lakh`/`crore`/Indic words fall through to `critical`), and `TIME_MARKER_RE` missing attached `7pm`.

### Agent 6 — Security & SDK Audit
- `live_validate.py`: **PASS** — explicit `timeout` enforced (`sarvamai 0.1.52` → `httpx.Client`), fail-closed on `TypeError`, hard caps on calls/rounds/timeout/retries, regex secret redaction, temp WAV cleanup verified.
- Key gaps in `sarvam_adapter.py`: `get_client()` silently drops `timeout` on `TypeError` (should match `live_validate.py` fail-closed); `sanitize_error_message()` lacks regex redaction (`_BEARER_RE`/`_SUBKEY_RE`/`_SK_RE`); `SARVAM_TIMEOUT_SECONDS` is unclamped; `live_validate.py` truncates via `sanitize_error_message` before `redact_text` in 3 call sites and skips duration cap when `duration_seconds is None`.

### Agent 7 — Frontend & Evidence Audit
- Confirmed honest `PUBLIC DEMO — UNVERIFIED DATA` banner, `BLOCKED` preview badge, `token auth · identity unverified` badges, zero `localStorage`/cookie/URL token usage, and clean `parseError`.
- Gaps found: `handleClearToken` does not synchronously clear `history`/`evaluations` before demo refresh (stale reviewer records could remain visible if demo refresh fails); mode switching leaves prior `rounds`/`lastTestId` visible; `fetchEvaluations` errors are swallowed silently; Phase 1 live `VERIFIED LIVE` results and human baseline upload UI are not yet surfaced in the UI.

---

## 3. Offline Verification Executed (This Session)
- `py_compile live_validate.py sarvam_adapter.py drift_eval.py`: **PASS** (exit `0`).
- `unittest discover -s tests -v`: **`43 / 43 PASSED`** (`0.492s`). *(Mocked Sarvam SDK in tests only.)*
- Dry-run (`live_validate.py --checks tts_v4,stt,translate,llm,telephone --max-calls 2 --rounds 1 --timeout-s 10 --max-retries 0`): **`mode: "dry_run"`, `api_key_configured: true`, `preview_tts_configured: false`, `calls_used: 0`**.
- `git diff --check`: **Clean**.

## 4. Remaining Blockers & Next Action
1. **Budget gate:** Confirm actual remaining Indus credit balance and credit-to-INR conversion before authorizing any billable phase.
2. **Phase A/B/C/D authorizations:** Request explicit per-phase approval starting with **Phase A** (1 Mayura call) and **Phase B** (1 Sarvam 105B call with diff prompt).
3. **Official Early Preview (`PREVIEW_TTS_MODEL`):** Remains **`BLOCKED`** until Sarvam supplies the official model ID.
4. **Human baselines:** `backend/baselines.json` remains empty (`[]`).
5. **High-value offline follow-ups (optional before live Phases A–D):** Fail-closed `get_client()` timeout in `sarvam_adapter.py`, shared regex redaction, synchronous state clear on `handleClearToken`/`handleUnlockReviewer`, and checking non-empty `translated_text` / LLM content in `live_validate.py`.
