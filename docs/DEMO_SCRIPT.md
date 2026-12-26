# EchoBreak — 2-Minute Demo Script (Judge Walkthrough)

**Total Target:** ~120 seconds

## 0:00 – 0:25 | The Problem
- "Most voice apps sound fine on clean English sentences, but break on real Indian code-mixed speech: PNRs, OTPs, currency, Romanised Telugu/Hindi, and fast delivery."
- "For Sarvam's Beta Testing track, we built **EchoBreak** — a live, reproducible QA & drift-testing lab across **4 Sarvam products**: Bulbul, Saaras v4, Mayura, and Sarvam 105B."

## 0:25 – 1:15 | Live Demo (Real Failure + Timestamp Jump + Taxonomy)
- Open **Run a Test** → select `te_codemix_roman` (`te-IN`).
- Show input: `"Mee train ticket PNR 651209 confirm ayindi, platform number 4 daggara 7:15 AM ki reach avvandi."`
- Click **Run Drift Loop** (show cache hit / live API badge honestly).
- Play Round 1 audio and click the timestamped chip showing **`time_marker_loss`: `am` dropped** (`@ ~9.8s`).
- Switch to **Drift & Audio Analysis** → show how EchoBreak separates critical factual errors (`time_marker_loss`, `number_or_date_change`, `pronoun_change`) from harmless `script_normalization` and `currency_format` diffs.
- Switch to **Model Comparison** → show baseline (`bulbul:v3`) vs candidate (`bulbul:v4-flash`) WER/CER/latency deltas side-by-side (and honestly note `PREVIEW_TTS_MODEL` shows `BLOCKED` until official beta access arrives).

## 1:15 – 1:45 | Reproducibility, Human Eval & Exports
- Click **Verify Flakiness (3x)** → show recurring `[2/3]` / `[3/3]` findings.
- Open **History, Eval & Reports** → submit a human evaluation verdict (`confirmed_real`, pronunciation & intelligibility ratings) kept strictly separate from automated judgments.
- Download **JSON / CSV / Markdown** evidence report ready for Sarvam's engineering team.

## 1:45 – 2:00 | Honest Status & Next Steps
- Open **System / API Status** showing live readiness across all 4 Sarvam products, transparent `BLOCKED` state for the preview model ID, and exact coverage across 11 locales.
- "Once Sarvam issues the Early Preview model ID, dropping it into `PREVIEW_TTS_MODEL` enables immediate side-by-side beta benchmarking with zero code changes."
