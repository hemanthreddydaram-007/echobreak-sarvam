# EchoBreak — Beta Testing Methodology

## Why Beta Testing Speech Models Needs Automation + Human Review

Single-pass playground checks miss three failure modes common in Indian multilingual speech AI:
1. **Compound acoustic drift:** Small pronunciation or normalization slips worsen when speech is transcribed and re-synthesized across rounds.
2. **Non-deterministic flakiness:** Identical inputs can succeed on run 1 and drop critical markers (like `AM`/`PM` or digits) on run 2.
3. **Metric inflation vs real errors:** Raw WER penalizes harmless Romanised-to-native script flips and currency expansions (`Rs 400` → `₹400`) equally alongside real factual errors (dropped `AM`, changed PNR, pronoun flips).

## Evaluation Pipeline

1. **Test Input Selection:** Choose from 19 presets across 11 locales (`en-IN`, `hi-IN`, `te-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`) covering code-mixing, Romanised vs native scripts, PNR/OTP/numbers, currency, acronyms, and high-speed speech.
2. **Multi-Round Telephone Loop (`POST /api/telephone`):**
   - `Text → Bulbul TTS → 16 kHz WAV → Saaras v4 STT (codemix, word timestamps) → next round`.
   - Captures exact Sarvam `request_id` values, real WAV header metadata (duration, sample rate, byte size), latency, WER, and CER per round.
3. **Baseline vs Candidate Comparison (`POST /api/compare`):**
   - Runs identical input, language, pace, preprocessing, and round count across baseline and candidate models.
   - Computes exact deltas for avg WER, avg CER, avg TTS latency, and Round 1 → Round N drift.
   - Production models (`bulbul:v4-flash`, `bulbul:v3`) are explicitly separated from unreleased beta models (`PREVIEW_TTS_MODEL`, currently `BLOCKED` until official ID is provided).
4. **3-Run Flakiness Verification (`POST /api/bug`):**
   - Runs 3 independent passes to distinguish deterministic failures (`3/3`) from flaky failures (`1/3` or `2/3`).
5. **Categorized Drift Taxonomy (`backend/drift_eval.py`):**
   - **Critical / High (factual):** `time_marker_loss`, `number_or_date_change`, `pronoun_change`, `word_deletion`.
   - **Warning:** `codemix_inconsistency`, `word_insertion`, `word_substitution`.
   - **Info / Harmless candidates:** `currency_format`, `script_normalization`.
6. **Semantic Back-Translation & LLM Diagnosis:**
   - Optional `mayura:v1` English back-translation checks whether meaning survived.
   - `sarvam-105b` provides concise cause analysis and next-test suggestions constrained to real API controls.
7. **Human-in-the-Loop Verification (Strictly Isolated Scopes):**
   - **Public demo evaluations (`/api/demo/evaluations`):** Stored in `demo_evaluations.json` with `access_authenticated: false`, `reviewer_identity_verified: false`, `reviewer_verified: false`, and `source: "public_demo_unverified"`.
   - **Protected reviewer evaluations (`/api/evaluations`):** Require `ADMIN_API_TOKEN` and are stored separately in `reviewer_evaluations.json` with `access_authenticated: true`, `reviewer_identity_verified: false`, `reviewer_verified: false`, and `source: "authenticated_shared_token"`.
   - **Identity distinction:** Possession of a shared admin token authenticates access only — it does **not** prove individual reviewer identity.
   - Human judgments are stored separately from automated metrics and **never overwrite** them.
