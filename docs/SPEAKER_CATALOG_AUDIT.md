# EchoBreak — Speaker Catalog Audit (Phase 2)

> **Date:** 2026-12-26 (IST)  
> **Source:** `backend/sarvam_adapter.py`, `backend/test_cases.json`

## Current Catalog Inventory
- **`bulbul:v4-flash` (10 speakers):** `simran_en_customer`, `sanchita_en_companion`, `aparna_en_edtech`, `aparna_hi_customer`, `shubh_enhi_companion`, `shubh_enhi_banking`, `shubh_hi_ecomm`, `roopa_hi_companion`, `ashok_hi_news`, `shubh_enhi_ads`.
- **`bulbul:v3` (8 speakers):** `shubh`, `priya`, `ishita`, `neha`, `ratan`, `rohan`, `mani`, `roopa`.
- **`PREVIEW_TTS_MODEL`:** Blank (`BLOCKED`). No speaker IDs invented.

## Mitigated Fallback Risk
- All 9 non-EN/non-HI locales (`te-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`) fall back to `simran_en_customer` (`_en_`-tagged) because no regional-tagged speaker IDs are listed in `SPEAKER_CATALOG["bulbul:v4-flash"]`.
- **Fix applied in `backend/main.py`:** `_collect_warnings()` now emits an explicit warning whenever an `_en_`-tagged speaker is used on a non-EN/non-HI locale, and `POST /api/compare` now warns whenever `baseline_speaker != candidate_speaker`.
- **No speaker IDs were invented.** Live accent/compatibility verification remains `BLOCKED` without `SARVAM_API_KEY`.
