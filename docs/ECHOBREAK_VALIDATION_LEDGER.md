# EchoBreak — Central Validation Ledger

> **Updated:** 2026-12-26 (IST)  
> **Branch:** `feature/echobreak-v0.3-beta-testing` (HEAD: `ba4c42fe4ea77072ceaab093ddf0fd27178a11e8`)  
> **Rule:** Only statuses `NOT STARTED`, `IN PROGRESS`, `PASS`, `FAIL`, `BLOCKED`, `NOT TESTED`, `NEEDS USER APPROVAL` are used.

| Task ID | Agent | Phase | Status | Files Changed | Test Evidence | API Calls | Cost | Request IDs | Blockers |
| :--- | :--- | :---: | :---: | :--- | :--- | :---: | :--- | :--- | :--- |
| `T0-BASE` | Agent 0 | 0 | **PASS** | — | Git state & preset char counts verified | 0 | 0 | — | None |
| `T1-MAYURA` | Agent 1 | 1–2 | **PASS** (offline) | `backend/main.py`, `backend/sarvam_adapter.py`, `backend/tests/test_echobreak.py` | Strict `source_language_code`/`mode` validation + empty check + mocked tests | 0 | 0 | — | Live Phase A needs approval |
| `T2-LLM` | Agent 2 | 1–2 | **PASS** (offline) | `backend/sarvam_adapter.py`, `backend/live_validate.py`, `backend/tests/test_echobreak.py` | `analyze_drift_with_meta()` + `LLM_DIFF_FIXTURE` + empty check | 0 | 0 | — | Live Phase B needs approval |
| `T3-LOOP` | Agent 3 | 1–2 | **PASS** (offline) | `backend/live_validate.py`, `backend/tests/test_live_validate.py` | R1→R2→R3 propagation + stop conditions + budget tests | 0 | 0 | — | Live Phase C needs approval |
| `T4-MULTI` | Agent 4 | 1–2 | **PASS** (offline) | `docs/ELEVEN_LOCALE_MATRIX.md` | Verified 11 locales, 19 presets, 1,445 raw / 1,446 NFC (`bn` `U+09DF`) | 0 | 0 | — | Live Phase D1–D4 need approval |
| `T5-METRICS` | Agent 5 | 1–2 | **PASS** (offline) | `backend/drift_eval.py`, `backend/tests/test_echobreak.py` | Attached `7pm`, Indic currency words, NFC, cross-script pronouns | 0 | 0 | — | None (offline) |
| `T6-SEC` | Agent 6 | 1–2 | **PASS** (offline) | `backend/sarvam_adapter.py`, `backend/live_validate.py`, `backend/tests/test_live_validate.py` | Fail-closed timeout + shared regex `redact_text()` | 0 | 0 | — | None (offline) |
| `T7-UI` | Agent 7 | 1–2 | **PASS** (offline) | `web/app/page.tsx` | Synchronous state clear + `fetchEvaluations` error surfacing + `next build` | 0 | 0 | — | None (offline) |
| `T8-HUMAN` | Agent 8 | 1–2 | **BLOCKED** (data) | `docs/HUMAN_BASELINE_PROTOCOL.md`, `docs/HUMAN_EVALUATION_TEMPLATE.md`, `docs/ECHOBREAK_HUMAN_EVALUATION_PROTOCOL.md` | `backend/baselines.json` empty (`[]`) | 0 | 0 | — | Real consented recordings needed |
| `T9-PREV` | Agent 9 | 1–2 | **BLOCKED** | `docs/EARLY_PREVIEW_STATUS.md` | `PREVIEW_TTS_MODEL` unset | 0 | 0 | — | Official Sarvam model ID needed |
| `P1-TTS` | Prior Phase 1 | Live | **PASS** | — | HTTP `200`, `1659.7 ms`, `7.68s` WAV | 1 | ~₹0.098 est | `20261226_403ace91-41e0-4d27-9fba-e7343846e8f4` | Actual credit deduction unconfirmed |
| `P1-STT` | Prior Phase 1 | Live | **PASS** | — | HTTP `200`, `692.5 ms`, `temp_file_cleaned: true` | 1 | ~₹0.063 est | `20261226_d8d15f9a-0920-4a5e-b967-8d165e74925e` | Actual credit deduction unconfirmed |
| `P5-MAYURA` | Phase A | Live | **NEEDS USER APPROVAL** | — | 1 `mayura:v1` call planned | 0 | TBD | — | Budget gate + approval |
| `P6-LLM` | Phase B | Live | **NEEDS USER APPROVAL** | — | 1 `sarvam-105b` call planned (`LLM_DIFF_FIXTURE`) | 0 | TBD | — | Budget gate + approval |
| `P7-LOOP` | Phase C | Live | **NEEDS USER APPROVAL** | — | 2-round loop (`max_retries=0`, worst-case 4 calls) | 0 | TBD | — | Budget gate + approval |
| `P8-MULTI` | Phase D1–D4 | Live | **NEEDS USER APPROVAL** | — | 4 separate batches (793 / 310 / 226 / 116 raw chars) | 0 | TBD | — | Budget gate + approval |
