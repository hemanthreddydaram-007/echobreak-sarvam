# EchoBreak — Sarvam AI Beta Testing Submission README

**Track:** Sarvam Year-End Hackathon — Special Track: Beta Testers  
**Team:** Nested Loops  
**Live App (Vercel):** https://echobreak-sarvam.vercel.app  
**Backend API (Render):** https://echobreak-sarvam.onrender.com/docs  
**Demo Video (~75s):** https://drive.google.com/file/d/1V2ydFBva7WpeM4KuoRc-Sf8ezafXJcKO/view?usp=sharing  
**Repository:** https://github.com/hemanthreddydaram-007/echobreak-sarvam

## 1. What EchoBreak Does
EchoBreak is a multilingual speech-model reliability, model-comparison, and acoustic-drift QA platform built for Sarvam AI. It feeds Indian-language prompts through repeated `Bulbul TTS → Saaras v4 STT` loops, compares models side-by-side, detects factual vs formatting drift with word-level audio jump timestamps, records human evaluations separately from automated scores, and exports reproducible JSON/CSV/Markdown evidence reports.

## 2. Sarvam Products Tested (4)
- **Bulbul TTS:** `bulbul:v4-flash`, `bulbul:v3` (production); optional `PREVIEW_TTS_MODEL` adapter (currently `BLOCKED` awaiting official Early Preview ID).
- **Saaras STT:** `saaras:v4` (`mode="codemix"`, `timestamp_granularity="word"`).
- **Mayura Translate:** `mayura:v1` (prompt conversion + English back-translation meaning check).
- **Sarvam 105B LLM:** `sarvam-105b` (advisory drift diagnosis constrained to real API controls).

## 3. Documentation Index
- [Project Audit](PROJECT_AUDIT.md) — feature inventory, security findings, deployment checks, hackathon mapping.
- [Architecture](ARCHITECTURE.md) — system diagram, API contract, security controls.
- [Beta Testing Methodology](BETA_TESTING_METHODOLOGY.md) — evaluation pipeline & error taxonomy.
- [Test Results](TEST_RESULTS.md) — actual test outputs, live health checks, and verified findings.
- [Limitations](LIMITATIONS.md) — honest blockers and known constraints.
- [Demo Script](DEMO_SCRIPT.md) — 2-minute judge walkthrough.

## 4. What Was Actually Observed
1. **Time-marker drop & re-insertion (`te_codemix_roman`):** `"7:15 AM"` dropped `"AM"` in Round 1 and re-inserted it in Round 3 on `bulbul:v4-flash` + `saaras:v4`.
2. **Non-deterministic code-mix drift & WER inflation:** Script shifts (`mee → మీ` vs `me → EME`) and currency normalization (`Rs 400 → ₹400`) inflate raw WER even when audio is intelligible.
3. **LLM judge blind spot (`sarvam-105b`):** Previously misclassified dropping `"AM"` as harmless and flipped Telugu pronoun `"మీ"` (*your*) to `"నా"` (*my*).
4. **Saaras REST 30s limit:** Verified HTTP `400` on audio >30 seconds.

## 5. What Remains Incomplete / Blocked
- Official beta/preview model testing (`PREVIEW_TTS_MODEL` unset — awaiting Sarvam Early Preview email).
- Live end-to-end smoke tests across all remaining Indian-language presets require a valid `SARVAM_API_KEY`.
- Human baseline audio recordings (`backend/baselines.json` is empty).
- Redeploying `v0.3.0` backend and updated frontend to Render/Vercel after pushing.
