# EchoBreak — Central Credit Budget Ledger

> **Updated:** 2026-12-26 (IST)  
> **Status:** **BUDGET GATE ACTIVE — NO FURTHER LIVE CALLS WITHOUT DASHBOARD CONFIRMATION & EXPLICIT PHASE APPROVAL**

## Global Credit Parameters
- **Reported starting balance:** `1,000` credits
- **Maximum permitted testing expenditure:** `750` credits
- **Protected reserve (never consume):** `250` credits
- **Actual current remaining balance:** **`UNKNOWN — DASHBOARD VERIFICATION REQUIRED`**
- **INR-to-credit conversion:** **`UNKNOWN — DO NOT ASSUME 1 INR = 1 CREDIT`**

## Executed Live Calls Ledger

| Date (UTC) | Phase | Product / Model | Calls | Retries | Input | Est. Pay-as-You-Go (excl. GST) | Actual Credit Deduction | Request ID |
| :--- | :--- | :--- | :---: | :---: | :--- | :---: | :--- | :--- |
| `2026-12-26` | Prior Phase 1 | Bulbul `bulbul:v4-flash` | 1 | 0 | 49 chars (`TTS_TEST_TEXT`) | ~₹0.098 | `UNKNOWN — DASHBOARD VERIFICATION REQUIRED` | `20261226_403ace91-41e0-4d27-9fba-e7343846e8f4` |
| `2026-12-26` | Prior Phase 1 | Saaras `saaras:v4` | 1 | 0 | 7.68s WAV (reused) | ~₹0.063 | `UNKNOWN — DASHBOARD VERIFICATION REQUIRED` | `20261226_d8d15f9a-0920-4a5e-b967-8d165e74925e` |
| **Total** | — | — | **2** | **0** | — | **~₹0.16** | **`UNKNOWN`** | — |

## Planned Phases (Pending Budget Gate & Separate Approvals)

| Phase | Scope | Max Calls (`max_retries=0`) | Verified Chars | Approval Status |
| :--- | :--- | :---: | :---: | :--- |
| **Phase A** | 1 `mayura:v1` EN→HI translation | 1 | 40 (`48` w/ time) | `NEEDS USER APPROVAL` |
| **Phase B** | 1 `sarvam-105b` diff probe (`LLM_DIFF_FIXTURE`) | 1 | ~260 (`max_tokens=160`) | `NEEDS USER APPROVAL` |
| **Phase C** | 2-round telephone loop (`bulbul:v4-flash` + `saaras:v4`) | 4 | 49 (R1) + R1 output | `NEEDS USER APPROVAL` |
| **Phase D1** | `en-IN`, `hi-IN`, `te-IN` (10 presets, 1 round) | 10 TTS + 10 STT | 793 raw / 793 NFC | `NEEDS USER APPROVAL` |
| **Phase D2** | `ta-IN`, `kn-IN`, `ml-IN` (4 presets, 1 round) | 4 TTS + 4 STT | 310 raw / 310 NFC | `NEEDS USER APPROVAL` |
| **Phase D3** | `bn-IN`, `mr-IN`, `od-IN` (3 presets, 1 round) | 3 TTS + 3 STT | 226 raw / 227 NFC | `NEEDS USER APPROVAL` |
| **Phase D4** | `gu-IN`, `pa-IN` (2 presets, 1 round) | 2 TTS + 2 STT | 116 raw / 116 NFC | `NEEDS USER APPROVAL` |
