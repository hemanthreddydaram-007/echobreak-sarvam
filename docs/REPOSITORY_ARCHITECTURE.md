# EchoBreak — Repository Architecture

This document maps the actual repository layout on branch `feature/echobreak-v0.3-beta-testing`. Generated directories (`.git/`, `.venv/`, `node_modules/`, `.next/`, `__pycache__/`) and secret files (`.env`, `.env.local`) are excluded.

---

## 1. Repository Tree

```text
echobreak-sarvam/
├── .github/
│   └── workflows/
│       └── ci.yml                 # GitHub Actions CI (backend unittest + frontend tsc/build)
├── .gitignore                     # Blocks secrets, venvs, caches, data/*.json, node_modules, .next
├── README.md                      # Concise project overview, setup, commands, status, doc links
├── render.yaml                    # Render deployment blueprint (rootDir: backend)
├── backend/
│   ├── .env.example               # Backend environment variable template (no real values)
│   ├── baselines.json             # Human baseline store (currently empty: [])
│   ├── cache_store.py             # Disk cache (TTL/max-entries pruning) + SlidingWindowRateLimiter
│   ├── drift_eval.py              # WER/CER, NFC, 9-category drift taxonomy, WAV metadata parser
│   ├── history_store.py           # Atomic JSON stores (demo vs reviewer) + JSON/CSV/MD exporters
│   ├── live_validate.py           # Opt-in budget-bounded CLI validator (defaults to dry-run)
│   ├── main.py                    # FastAPI app (22 endpoints, auth, rate limits, redaction)
│   ├── requirements.lock          # Pinned 25-package lockfile (Python 3.12.7 / pip 24.2)
│   ├── requirements.txt           # Direct runtime dependencies
│   ├── sarvam_adapter.py          # Sarvam SDK adapter, speaker catalog, secret/log redaction
│   ├── smoke_test.py              # Minimal standalone TTS smoke helper (not run automatically)
│   ├── test_cases.json            # 19 multilingual presets across 11 Indian locales
│   └── tests/
│       ├── test_echobreak.py      # Access control, isolation, proxy, cache, API, drift, log tests
│       └── test_live_validate.py  # Telephone-loop, budget, timeout, redaction, STT guard tests
├── docs/                          # Architecture, audits, ledgers, protocols, and handover guides
│   └── README.md                  # Documentation navigation index
└── web/
    ├── .env.example               # Frontend environment variable template
    ├── .gitignore
    ├── AGENTS.md                  # Frontend-local notes
    ├── README.md                  # Default Next.js starter notes
    ├── eslint.config.mjs
    ├── next.config.ts
    ├── package.json               # Next.js 16.5.3, React 19.3.1, Tailwind 4.3.3, TS ^5
    ├── package-lock.json
    ├── tsconfig.json
    ├── app/
    │   ├── favicon.ico
    │   ├── globals.css
    │   ├── layout.tsx
    │   └── page.tsx               # Main 7-tab EchoBreak UI, demo/reviewer mode, in-memory token
    ├── components/
    │   ├── DriftChart.tsx         # Round-by-round WER/CER drift chart
    │   ├── HistoryAndEval.tsx     # Isolated history, human evaluation, Blob exports
    │   ├── StatusPanel.tsx        # System/API/model status & cache prune control
    │   └── SuiteTable.tsx         # 11-locale / 19-preset suite browser & runner
    ├── lib/
    │   └── api.ts                 # Typed REST client (Bearer header, authenticated Blob downloads)
    └── public/
        └── *.svg                  # Static SVG assets
```

---

## 2. Backend Module Responsibilities

| File | What it does | Called by | Depends on | Tests covering it |
|---|---|---|---|---|
| `backend/main.py` | FastAPI app with 22 endpoints, Pydantic validation, Bearer-only auth, demo/reviewer routing, redacted error logging | `uvicorn`, `TestClient`, frontend (`web/lib/api.ts`) | `sarvam_adapter`, `drift_eval`, `history_store`, `cache_store`, `test_cases.json`, `baselines.json` | `test_echobreak.py` (access control, isolation, API, logging, speaker fallback) |
| `backend/sarvam_adapter.py` | Initializes `SarvamAI` with fail-closed timeout; wraps TTS/STT/Translate/105B; manages `SPEAKER_CATALOG`, `get_speaker_locale_warning()`, `redact_text()`, `format_redacted_exception()` | `main.py`, `live_validate.py`, `smoke_test.py` | `sarvamai`, `python-dotenv`, stdlib | `test_echobreak.py`, `test_live_validate.py` |
| `backend/drift_eval.py` | NFC normalization, Indic matra preservation, `jiwer` WER/CER, 9-category drift checks, cross-script pronouns, attached time markers, currency warnings, WAV header parser | `main.py`, `live_validate.py` | `jiwer`, stdlib (`wave`, `unicodedata`, `re`) | `test_echobreak.py` (`DriftEvalTests`), `test_live_validate.py` |
| `backend/history_store.py` | Thread-safe atomic JSON persistence (`os.replace`) isolating `demo_*.json` vs `reviewer_*.json`; JSON, CSV (formula-safe), and Markdown exports | `main.py` | stdlib (`json`, `csv`, `os`, `threading`) | `test_echobreak.py` (`AccessControlAndIsolationTests`) |
| `backend/cache_store.py` | SHA-256 disk cache with TTL/max-entry pruning + `SlidingWindowRateLimiter` with `threading.Lock` and stale-IP eviction | `main.py` | stdlib (`hashlib`, `json`, `threading`, `time`) | `test_echobreak.py` (`ProxyAndRateLimitTests`, `CacheRetentionTests`) |
| `backend/live_validate.py` | CLI validator supporting `tts_v4`, `stt`, `translate`, `llm`, `telephone`; dry-run by default; enforces call budget, retries, non-WAV/30s/2MB STT guard, SHA-256 fingerprints | Operator CLI | `sarvam_adapter`, `drift_eval`, `sarvamai` | `test_live_validate.py` (15 mocked tests) |
| `backend/smoke_test.py` | Minimal standalone helper for a single TTS call | Manual operator execution | `sarvam_adapter` | Not part of automated suite (hits API if run directly) |
| `backend/test_cases.json` | 19 evaluation presets spanning all 11 Indian locales (`1,445` raw / `1,446` NFC chars) | `main.py` (`GET /api/cases`) | None | `test_echobreak.py` (`test_cases_expose_explicit_speaker_fallback_flags`) |
| `backend/baselines.json` | Human reference baseline records (`[]` currently empty) | `main.py` (`GET /api/baselines`, `POST /api/baseline`) | None | `test_echobreak.py` (`test_baseline_save_with_bearer_and_list`) |

---

## 3. Frontend Module Responsibilities

| File | What it does | Depends on |
|---|---|---|
| `web/app/page.tsx` | Main 7-tab interface, mode toggle (`demo` vs `reviewer`), in-memory admin token, `clearSessionRunState()` | `web/lib/api.ts`, all components in `web/components/` |
| `web/lib/api.ts` | Typed fetch wrapper pointing at `NEXT_PUBLIC_API_URL`; sends `Authorization: Bearer` on reviewer routes; downloads exports as authenticated `Blob` | Browser `fetch` API |
| `web/components/DriftChart.tsx` | Visualizes per-round WER/CER degradation | React |
| `web/components/SuiteTable.tsx` | Displays and triggers the 11-locale / 19-preset suite | React, `api.ts` types |
| `web/components/HistoryAndEval.tsx` | Shows isolated demo/reviewer history, human evaluation form, and export buttons | React, `api.ts` |
| `web/components/StatusPanel.tsx` | Displays `/api/status`, model tiers, blocked `PREVIEW_TTS_MODEL` state, and cache pruning | React, `api.ts` |

---

## 4. Configuration & Dependency Files

- `backend/requirements.txt` — direct runtime dependencies (no blind upgrades).
- `backend/requirements.lock` — pinned 25-package lockfile generated from Python `3.12.7` / `pip 24.2` (`colorama` scoped to `win32`). Verified in a clean-room venv (`pip check` clean, 59/59 tests pass).
- `render.yaml` — Render Web Service blueprint (`rootDir: backend`, `healthCheckPath: /health`, `TRUSTED_PROXY_COUNT: "1"`).
- `.github/workflows/ci.yml` — runs `unittest discover -s backend/tests -v` (Python 3.12) and `npx tsc --noEmit` + `npm run build` (Node 22) on `main`, `feature/**`, and PRs to `main`.
- `web/package.json` / `web/package-lock.json` — frontend dependencies and scripts (`dev`, `build`, `start`, `lint`).

---

## 5. Environment Variable Responsibilities (Names Only)

### Backend (`backend/.env.example`)
- `SARVAM_API_KEY` — Sarvam Indus API subscription key (required only for live calls).
- `DEFAULT_TTS_MODEL` — default production TTS model (`bulbul:v4-flash`).
- `PREVIEW_TTS_MODEL` — optional official Sarvam Early Preview model ID (leave blank until provided).
- `ALLOWED_ORIGINS` — comma-separated CORS origins.
- `SARVAM_TIMEOUT_SECONDS` — SDK timeout clamped to `[1.0, 120.0]` seconds.
- `RATE_LIMIT_MAX_REQUESTS` / `RATE_LIMIT_WINDOW_SECONDS` — sliding-window rate limit configuration.
- `TRUSTED_PROXY_COUNT` — `0` locally, `1` behind Render.
- `ADMIN_API_TOKEN` — shared Bearer secret protecting reviewer endpoints (fail closed if unset).
- `DEMO_MODE` — enables isolated unverified demo routes.
- `CACHE_TTL_SECONDS` / `CACHE_MAX_ENTRIES` — disk cache retention limits.
- `LOG_LEVEL` — Python logging level.

### Frontend (`web/.env.example`)
- `NEXT_PUBLIC_API_URL` — base URL of the FastAPI backend.

---

## 6. Generated & Ignored Files (`.gitignore`)

- Secrets: `.env`, `.env.*` (except `.env.example`), `backend/.env`, `web/.env.local`.
- Python: `.venv/`, `venv/`, `__pycache__/`, `*.pyc`.
- Runtime data: `backend/cache/` (contains base64 WAV audio), `backend/data/*.json` (demo/reviewer stores).
- Node/Next.js: `web/node_modules/`, `web/.next/`, `web/out/`.

---

## 7. Main Entry Points & Commands

| Task | Command |
|---|---|
| Run backend locally | `cd backend && uvicorn main:app --reload --port 8000` |
| Run frontend locally | `cd web && npm run dev` |
| Run backend tests | `cd backend && python -m unittest discover -s tests -v` |
| Zero-call validator dry-run | `cd backend && python live_validate.py --checks tts_v4,stt,translate,llm,telephone --max-calls 2 --rounds 1 --timeout-s 10 --max-retries 0` |
| Frontend typecheck & build | `cd web && npx tsc --noEmit && npm run build` |
