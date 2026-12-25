# EchoBreak

Acoustic drift and telephone-loop QA lab for **Sarvam AI** speech and language models. EchoBreak feeds real Indian-language prompts through multi-round TTS -> STT loops, logs word-level WER/CER and timestamped diffs, back-translates the final round into English for meaning checks, and uses an LLM judge to separate factual dropouts from harmless script normalization.

## Live Links
- **Web App (Vercel):** https://echobreak-sarvam.vercel.app
- **Demo Video (~75s):** https://drive.google.com/file/d/1V2ydFBva7WpeM4KuoRc-Sf8ezafXJcKO/view?usp=sharing
- **Backend API (Render):** https://echobreak-sarvam.onrender.com/docs

## Sarvam Products Integrated (4)
| Product | Model / Endpoint | Role in EchoBreak |
| :--- | :--- | :--- |
| **Bulbul (TTS)** | `bulbul:v4-flash`, `bulbul:v3` | Multi-round speech synthesis with speaker, pace (0.5x-2.0x), and preprocessing toggles |
| **Saaras (STT)** | `saaras:v4` (`codemix`) | Transcription with word-level timestamps powering clickable audio jump chips |
| **Mayura (Translate)** | `mayura:v1` | One-click prompt translation into 10 Indian languages (native or Romanised) + automatic English back-translation of Round N |
| **Sarvam 105B (LLM)** | `sarvam-105b` | Automated drift diagnosis separating real dropouts/mutations from harmless script flips |

## 10 Indian Languages + en-IN Coverage
`backend/test_cases.json` ships 19 ready-to-run presets covering **10 Indian languages** (`hi-IN`, `te-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`) plus `en-IN`, targeting code-mixing, Romanised vs. native scripts, PNRs, OTPs, currency, acronyms, and high-pace speech.

## Verified Findings (Reproducible Live)
1. **Time-marker drop & re-insertion (`te_codemix_roman`, `bulbul:v4-flash` + `saaras:v4`):** On `"Mee train ticket PNR 651209 confirm ayindi, platform number 4 daggara 7:15 AM ki reach avvandi."`, Round 1 dropped `"AM"` (`7:15`), Round 2 stayed without `"AM"`, and Round 3 re-inserted `"AM"` despite Round 2's text lacking it.
2. **Non-deterministic code-mix drift & WER inflation (`saaras:v4`):** Identical Romanised Telugu input shifted `mee -> me -> EME` in one run while converting to native Telugu script in another (inflating WER to `0.353 -> 0.294` even when audio remained intelligible).
3. **LLM judge blind spot (`sarvam-105b`):** When auditing the `7:15 AM` run, `sarvam-105b` misclassified dropping `"AM"` as harmless formatting and flipped the Telugu pronoun *"your"* to *"my"* in its suggested rewrite.

## Architecture & Repository Structure
- `backend/` -- FastAPI server (`main.py`), unified Sarvam SDK adapter (`sarvam_adapter.py`), disk hash cache (`cache_store.py` for 0-credit repeat runs), 11-locale presets (`test_cases.json`), and human baselines (`baselines.json`).
- `web/` -- Next.js App Router frontend (`app/page.tsx`, `components/DriftChart.tsx`, `lib/api.ts`) with per-round audio players, clickable `@ timestamp` jump chips, SVG WER/CER drift chart, Mayura controls + EN meaning check, and Sarvam 105B diagnosis.

## Local Setup
- **Backend:** `cd backend` -> activate `.venv` -> `pip install -r requirements.txt` -> copy `.env.example` to `.env` (set `SARVAM_API_KEY`) -> `uvicorn main:app --reload --host 127.0.0.1 --port 8000`
- **Frontend:** `cd web` -> copy `.env.example` to `.env.local` -> `npm install` -> `npm run dev`
