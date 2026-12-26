# EchoBreak — Known Limitations & Blockers

1. **Beta / Preview Model Testing is `BLOCKED`:**
   - The repository does **not** have an official Sarvam Early Preview model ID yet (`PREVIEW_TTS_MODEL` is intentionally blank).
   - `bulbul:v4-flash` and `bulbul:v3` are production models, **not** the unreleased beta model. Do not label them as beta.

2. **Local Live API Execution Requires Credentials:**
   - Running live Sarvam TTS/STT/Translate/LLM tests locally requires setting `SARVAM_API_KEY` in `backend/.env`.

3. **Ephemeral Persistence on Render Free Tier:**
   - `backend/data/history.json`, `backend/data/evaluations.json`, and `backend/cache/` live on local disk. On Render's free tier, service restarts/redeploys reset local disk files unless backed by a persistent disk or external database.

4. **Incomplete Multilingual Live Verification:**
   - 19 presets exist across 11 locales, but not all 11 locales have recorded live pass evidence yet in this repository.

5. **Empty Human Baseline Audio Set:**
   - `backend/baselines.json` currently contains `[]`. Real human voice recordings uploaded via `POST /api/baseline` are needed to separate TTS defects from STT defects cleanly.

6. **Saaras Sync REST Audio Limit:**
   - `saaras:v4` synchronous REST rejects audio longer than **30 seconds** (batch API required for longer clips).

7. **WER/CER Are Surface Metrics:**
   - Even with EchoBreak's new error taxonomy flagging `script_normalization` and `currency_format` as harmless candidates, human listening remains the source of truth for pronunciation and intelligibility.

8. **Sarvam 105B Diagnosis Is Advisory:**
   - Automated LLM explanations can make factual or pronoun mistakes; human evaluations are always stored separately.
