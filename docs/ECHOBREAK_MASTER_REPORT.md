# EchoBreak — Master Consolidated Report (v0.3.0)

**Event:** Sarvam Year-End Hackathon — Special Track: Beta Testers  
**Repository:** `https://github.com/hemanthreddydaram-007/echobreak-sarvam`  
**Branch:** `feature/echobreak-v0.3-beta-testing` (Base `main`: `b6219fa613e021a34031e84be734aa22300a1832`)  
**Previous Verified CI Run:** `51902937627` on `73d78a2` (`completed / success` on both jobs)  
**Live Deployments:** Vercel `https://echobreak-sarvam.vercel.app` (HTTP `200`) · Render `https://echobreak-sarvam.onrender.com/docs` (cold-start timeout on `/health` at 20s; prior check showed `v0.2.0`) · Demo Video: https://drive.google.com/file/d/1V2ydFBva7WpeM4KuoRc-Sf8ezafXJcKO/view?usp=sharing

> **Evidence Rule:** Every claim below uses exactly one of: `IMPLEMENTED`, `VERIFIED`, `PARTIALLY VERIFIED`, `BLOCKED`, `NOT IMPLEMENTED`. Mocked tests are strictly separated from live Sarvam API tests and official Early Preview model tests.

---

## 1. Problem Statement
Clean English TTS/STT demos hide real failures in Indian multilingual voice workflows: compound acoustic drift across repeated TTS→STT turns, non-deterministic drops of critical tokens (`AM`/`PM`, digits, PNRs, OTPs), and raw WER inflation from harmless Romanised-to-native script flips or currency formatting.

## 2. Project Vision
EchoBreak is a transparent, reproducible speech-model stress-testing and beta-evaluation lab for Sarvam AI — pairing automated multi-round drift loops, model comparison, categorized error detection, and human-in-the-loop verification with honest separation between automated scores, unverified demo data, and authenticated reviewer records.

## 3. Sarvam End Hackathon Special Track Relevance
- Integrates **4 Sarvam products** (`Bulbul TTS`, `Saaras v4 STT`, `Mayura Translate`, `Sarvam 105B LLM`). — `IMPLEMENTED`
- Provides a plug-in `PREVIEW_TTS_MODEL` adapter that remains honestly marked **`BLOCKED`** until Sarvam issues the official Early Preview model ID (never substitutes a production model as beta). — `VERIFIED` (mocked/config)
- Produces copyable Markdown/JSON/CSV bug reports with exact Sarvam `request_id` values and word-level `@ seconds` audio timestamps suitable for Sarvam's Product Feedback form. — `IMPLEMENTED`

## 4. Core Architecture
- **Frontend (`web/`):** Next.js `16.5.3` App Router + React `19.3.1` + Tailwind `4`, 7-tab workspace (`Dashboard`, `Run a Test`, `Model Comparison`, `Multilingual Suite`, `Drift & Audio Analysis`, `History/Eval/Reports`, `System/API Status`). — `VERIFIED` (typecheck + production build pass)
- **Backend (`backend/`):** FastAPI `0.3.0` (`main.py`, `sarvam_adapter.py`, `drift_eval.py`, `history_store.py`, `cache_store.py`). — `VERIFIED` (35/35 mocked unit & integration tests)
- **CI (`.github/workflows/ci.yml`):** Least-privilege `permissions: contents: read`, `concurrency` cancellation, `timeout-minutes: 10`, running backend `unittest` and frontend `tsc --noEmit` + `next build`. — `VERIFIED` (run `51902937627` on `73d78a2`; re-verify after final push)

## 5. Sarvam AI Integrations
| Product | Model ID(s) | Status |
| :--- | :--- | :--- |
| **Bulbul TTS** | `bulbul:v4-flash`, `bulbul:v3` (production); `PREVIEW_TTS_MODEL` optional | Production: `PARTIALLY VERIFIED` (prior Dec 25 runs on `te-IN`, `od-IN`, `en-IN`). Preview: **`BLOCKED`** (ID unset). |
| **Saaras STT** | `saaras:v4` (`mode="codemix"`, `timestamp_granularity="word"`) | `PARTIALLY VERIFIED` (prior Dec 25 live evidence including 30s REST cap HTTP `400`). |
| **Mayura Translate** | `mayura:v1` (`max_length=1000`, EN back-translation) | `IMPLEMENTED` (live local smoke test `BLOCKED` without `SARVAM_API_KEY`). |
| **Sarvam 105B LLM** | `sarvam-105b` (constrained 3-bullet drift prompt) | `IMPLEMENTED` (prior blind spot recorded; updated prompt awaits live re-test). |

## 6. Telephone-Loop Methodology
1. `text → Bulbul TTS (16 kHz WAV) → Saaras v4 STT (codemix, word timestamps) → next round` (1–5 rounds).
2. Records `test_id` (UUID), UTC timestamp, model/tier, speaker, pace, preprocessing, `tts_request_id`, `stt_request_id`, real WAV header metadata, latency, WER/CER, and warnings.
3. Optional 3-run flakiness verifier (`POST /api/bug`) separates deterministic (`3/3`) vs flaky (`1/3`, `2/3`) failures. — `IMPLEMENTED`

## 7. Evaluation Metrics & Error Taxonomy (`backend/drift_eval.py`)
- Normalized WER/CER via `jiwer` (preserves Indic vowel signs/matras `Mn`/`Mc`, strips Unicode punctuation `P*`). — `VERIFIED` (unit tests)
- 9 error categories separating critical/high factual errors (`time_marker_loss`, `number_or_date_change`, `pronoun_change`, `word_deletion`) from `codemix_inconsistency`, `word_insertion`, `word_substitution`, and harmless candidates (`script_normalization`, exact-digit `currency_format`). Unverified currency word expansions are now flagged `severity: "warning"`, `is_harmless_candidate: false`. — `VERIFIED` (unit tests)

## 8. Advanced Features
- **Model Comparison (`POST /api/compare`):** Side-by-side baseline vs candidate deltas (`avg_wer`, `avg_cer`, `avg_tts_latency_ms`, `wer_drift_r1_to_rn`). — `VERIFIED` (mocked test)
- **Multilingual Test Suite (`backend/test_cases.json`):** 19 presets across 11 locales (`en-IN`, `hi-IN`, `te-IN`, `ta-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`). — `PARTIALLY VERIFIED` (8 locales unverified live).
- **Human Evaluation:** Stored strictly separately from automated metrics. — `VERIFIED` (mocked test)
- **Exports:** JSON, CSV (formula-injection neutralized), Markdown, and Print/PDF via authenticated `fetch` + `Blob`. — `IMPLEMENTED` / `PARTIALLY VERIFIED` (backend tested; frontend verified by build & inspection)

## 9. Security Architecture
- **Bearer-only auth:** Protected reviewer endpoints accept **exclusively** `Authorization: Bearer <ADMIN_API_TOKEN>` with UTF-8 constant-time `hmac.compare_digest`. Legacy `X-EchoBreak-Token` fallback removed. — `VERIFIED` (regression tests)
- **Fail-closed:** Returns `403` when `ADMIN_API_TOKEN` is unset; `401` on missing/invalid/non-Bearer/non-ASCII tokens. — `VERIFIED`
- **Isolated storage:** `demo_*.json` (`/api/demo/*`) physically separated from `reviewer_*.json` (protected routes); demo delete always raises `PermissionError`. — `VERIFIED`
- **Honest identity semantics:** Shared admin token sets `access_authenticated: true`, while `reviewer_identity_verified: false` and `reviewer_verified: false`. Individual SSO/OAuth is `NOT IMPLEMENTED`. — `VERIFIED`
- **Trusted-proxy rate limiting:** `TRUSTED_PROXY_COUNT` defaults to `0` (`1` on Render), rightmost hop + `ipaddress` validation, stale-IP eviction. — `VERIFIED`
- **Cache retention & upload safety:** `CACHE_TTL_SECONDS=86400`, `CACHE_MAX_ENTRIES=100`, `threading.Lock`-protected pruning, `POST /api/baseline` bounded read & `save=true` protected, `sanitize_error_message` redacts both `SARVAM_API_KEY` and `ADMIN_API_TOKEN`. — `VERIFIED`
- **Frontend token safety:** In-memory React state only (never `localStorage`, URLs, query params, logs, or exports). — `VERIFIED` (code inspection + grep scan)

## 10. Testing Methodology & Evidence
- **Mocked backend suite:** `backend\.venv\Scripts\python.exe -m unittest discover -s backend\tests -v` → **`35 / 35 PASSED`**. — `VERIFIED`
- **Frontend typecheck & build:** `npx tsc --noEmit` (0 errors) + `next build` (exit `0`). — `VERIFIED`
- **Frontend unit/E2E tests:** `NOT IMPLEMENTED`.
- **Live Sarvam production API (local):** `BLOCKED` (`SARVAM_API_KEY` not configured locally).
- **Official Early Preview model:** `BLOCKED` (`PREVIEW_TTS_MODEL` unset).

## 11. Deployment & Demo Status
- **Vercel (`echobreak-sarvam.vercel.app`):** HTTP `200` (`PARTIALLY VERIFIED` — serves `main`, not yet `v0.3.0`).
- **Render (`echobreak-sarvam.onrender.com`):** Free-tier cold-start timeout on `/health` after 20s; prior check served `v0.2.0` (`PARTIALLY VERIFIED` — pending approval to merge/redeploy `v0.3.0`).

## 12. Known Limitations & Remaining Blockers
1. `PREVIEW_TTS_MODEL` unset — official Early Preview beta testing is **`BLOCKED`**.
2. `SARVAM_API_KEY` absent locally — live smoke tests across 8 remaining Indian languages and updated `sarvam-105b` prompt re-test are **`BLOCKED`**.
3. `backend/baselines.json` is empty (`[]`) — human baseline audio uploads have no frontend UI yet (`NOT IMPLEMENTED`).
4. Individual reviewer identity (SSO/OAuth/OIDC) is **`NOT IMPLEMENTED`**.
5. Render free-tier disk is ephemeral across restarts/redeploys.
6. Live Render/Vercel deployments remain on `v0.2.0` until `feature/echobreak-v0.3-beta-testing` is merged and deployed.

## 13. Phase 2 Evidence & Protocol Documents
- [Live Sarvam API Results](LIVE_SARVAM_API_RESULTS.md) — exact credential status (`SARVAM_API_KEY` absent → **`BLOCKED`**), bounded harness usage (`backend/live_validate.py`).
- [Eleven-Locale Matrix](ELEVEN_LOCALE_MATRIX.md) — 11-locale / 19-preset inventory with speaker-catalog asymmetry risks.
- [Early Preview Status](EARLY_PREVIEW_STATUS.md) — `PREVIEW_TTS_MODEL` confirmed blank (`BLOCKED`), exact onboarding steps once issued.
- [Human Baseline Protocol](HUMAN_BASELINE_PROTOCOL.md) — consent, recording specs, speaker metadata, and 1–5 scoring rubric.
- [Human Evaluation Template](HUMAN_EVALUATION_TEMPLATE.md) — empty `NOT_COLLECTED` schema (zero fabricated recordings/ratings).

## 14. Final Verdict Justification
**`DEMO READY`** — EchoBreak v0.3.0 has hardened security, physically isolated demo/reviewer storage, Bearer-only auth, honest reviewer-identity flags, thread-safe rate limiting & cache locking, a bounded `live_validate.py` harness, Phase 2 evidence/protocol docs, 35/35 passing mocked backend tests, clean Next.js production build, and passing GitHub Actions CI. It is **not** marked `SUBMISSION READY` because official Early Preview testing (`PREVIEW_TTS_MODEL`), local live Sarvam API testing across all 11 locales (`SARVAM_API_KEY`), genuine human baseline recordings (`backend/baselines.json` is `[]`), and `v0.3.0` deployment remain blocked/incomplete.
