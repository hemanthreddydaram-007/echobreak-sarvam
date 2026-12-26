# EchoBreak — Eleven-Locale Validation Matrix

> **Date:** 2026-12-26 (IST)  
> **Preset Source:** `backend/test_cases.json` (19 presets across 11 locales)  
> **Rule:** Never mark an untested or blocked locale as `PASS`. Local live execution is **`BLOCKED`** until `SARVAM_API_KEY` is provided.

| Locale | Preset Count | Script Coverage | Speaker (`bulbul:v4-flash`) | Prior Live Evidence | Local Phase 2 Status | Key Gaps / Risks |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **`te-IN`** | 4 | Native + Roman | `simran_en_customer` | `PARTIALLY VERIFIED` (`te_codemix_roman` Dec 25 run, `tts_request_id: 20261225_02a60f54-0cd0-4806-a5f8-165a87cee854`) | **`BLOCKED`** | Cross-locale speaker; other 3 `te-IN` presets lack logged run evidence. |
| **`od-IN`** | 1 | Native only | `simran_en_customer` | `PARTIALLY VERIFIED` (`rs 400 -> ₹400`, WER `0.182`, no `request_id` recorded) | **`BLOCKED`** | Cross-locale speaker; missing Romanised pair; no pace > 1.0 test. |
| **`en-IN`** | 3 | Roman | `simran_en_customer`, `aparna_en_edtech` | `PARTIALLY VERIFIED` (prior smoke test referenced; no preset `request_id` logged) | **`BLOCKED`** | Only locale with `enable_preprocessing: false` preset. |
| **`hi-IN`** | 3 | Native + Roman | `aparna_hi_customer`, `shubh_enhi_companion`, `shubh_enhi_banking` | **`NOT TESTED`** | **`BLOCKED`** | No `enable_preprocessing: false` check. |
| **`ta-IN`** | 2 | Native + Roman | `simran_en_customer` | **`NOT TESTED`** | **`BLOCKED`** | Cross-locale speaker; no pace > 1.0 check. |
| **`bn-IN`** | 1 | Native only | `simran_en_customer` | **`NOT TESTED`** | **`BLOCKED`** | Cross-locale speaker; missing Romanised pair. |
| **`mr-IN`** | 1 | Native only | `simran_en_customer` | **`NOT TESTED`** | **`BLOCKED`** | Cross-locale speaker; missing Romanised pair. |
| **`gu-IN`** | 1 | Native only | `simran_en_customer` | **`NOT TESTED`** | **`BLOCKED`** | Cross-locale speaker; missing Romanised pair. |
| **`kn-IN`** | 1 | Native only | `simran_en_customer` | **`NOT TESTED`** | **`BLOCKED`** | Cross-locale speaker; missing Romanised pair. |
| **`ml-IN`** | 1 | Native only | `simran_en_customer` | **`NOT TESTED`** | **`BLOCKED`** | Cross-locale speaker; missing Romanised pair. |
| **`pa-IN`** | 1 | Native only | `simran_en_customer` | **`NOT TESTED`** | **`BLOCKED`** | Cross-locale speaker; missing Romanised pair. |

## Cross-Cutting Findings
1. **Speaker catalog asymmetry (`backend/sarvam_adapter.py`):** `SPEAKER_CATALOG["bulbul:v4-flash"]` lists only `_en_`, `_hi_`, and `_enhi_` speakers. All 9 non-EN/non-HI locales use `simran_en_customer` (13 of 19 presets).
2. **Script pairing gap:** Only `te-IN`, `hi-IN`, and `ta-IN` have both native and Romanised presets. The 7 `lang_expansion_*` locales (`bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`) are native-only.
3. **Preprocessing & pace coverage:** `enable_preprocessing: false` exists only for `en-IN`; elevated pace (`>1.0`) exists only for `en-IN`, `hi-IN`, and `te-IN`.
