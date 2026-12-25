# EchoBreak

## Live Demo
- **Web App:** https://echobreak-sarvam.vercel.app
- **Backend API:** https://echobreak-sarvam.onrender.com/docs


Acoustic drift and telephone-loop QA harness for **Sarvam AI** speech and language models. EchoBreak feeds prompts through TTS -> STT across multiple rounds, tracks WER/CER and timestamped word diffs, stores human baselines, and uses an LLM judge to separate real acoustic/dropout bugs from harmless script or currency normalization.

## Sarvam Products Integrated
- **Bulbul (`bulbul:v4-flash`, `bulbul:v3`)** — Text-to-speech synthesis with speaker, pace, and preprocessing controls.
- **Saaras (`saaras:v4`)** — Speech-to-text transcription with word/timestamp alignment.
- **Sarvam 105B** — Drift diagnosis separating real dropouts/mutations from Romanised-to-native script conversion or currency expansion.

## Language & Preset Coverage
`backend/test_cases.json` covers **10+ Indian locales** (`en-IN`, `hi-IN`, `te-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`) across code-mixing, Romanised vs. native script, acronyms, banking/PNR entities, and preprocessing toggles.

## Repository Structure
- `backend/` — FastAPI server (`main.py`), Sarvam adapter (`sarvam_adapter.py`), disk hash cache (`cache_store.py`), presets (`test_cases.json`), and human baselines (`baselines.json`).
- `web/` — Next.js App Router frontend (`app/page.tsx`, `components/DriftChart.tsx`, `lib/api.ts`) with per-round audio players, clickable error timestamp chips, SVG WER/CER drift chart, and 105B diagnosis panel.

## Local Setup
- **Backend:** `cd backend` -> activate `.venv` -> `pip install -r requirements.txt` -> copy `.env.example` to `.env` -> `uvicorn main:app --reload --host 127.0.0.1 --port 8000`
- **Frontend:** `cd web` -> copy `.env.example` to `.env.local` -> `npm install` -> `npm run lint` -> `npm run dev`

## Reproducible Drift Finding
- **Case:** `te_codemix_roman` (`te-IN`, `bulbul:v4-flash`, `simran_en_customer`, `pace=1.0`, `enable_preprocessing=true`)
- **Result:** Multi-round drift (`mee` -> `me` in Round 1 @ `0.061s` -> `EME` in Rounds 2-3 @ `0.017s` / `0.016s`), `am ki` collapsing to `కి`, WER `0.353`, and CER rising from `0.280` to `0.290`.
