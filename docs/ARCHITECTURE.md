# EchoBreak — Architecture

## High-Level System Design

```mermaid
flowchart TB
    subgraph Client["Next.js 16.5.3 App Router (Vercel)"]
        DASH["Dashboard"]
        RUN["Run a Test (Telephone Loop + 3x Bug Verify)"]
        CMP["Model Comparison Arena"]
        SUITE["Multilingual Test Suite (19 presets / 11 locales)"]
        DRIFT["Drift Taxonomy & Audio Analysis"]
        HIST["History, Human Evaluation & Exports"]
        STAT["System / API Status"]
    end

    subgraph Backend["FastAPI v0.3.0 (Render / Local)"]
        MAIN["main.py\nValidation · CORS · Rate Limit · Sanitized Errors"]
        EVAL["drift_eval.py\nWER/CER · Error Taxonomy · WAV Metadata"]
        STORE["history_store.py\nHistory · Separate Human Evals · JSON/CSV/MD Export"]
        CACHE["cache_store.py\nSHA-256 Disk Cache · Sliding-Window Limiter"]
        ADAPT["sarvam_adapter.py\nUnified SarvamAI SDK Adapter + Preview Guard"]
    end

    subgraph Sarvam["Sarvam AI Platform"]
        BULBUL["Bulbul TTS\nbulbul:v4-flash / bulbul:v3\n(PREVIEW_TTS_MODEL optional)"]
        SAARAS["Saaras STT\nsaaras:v4 (codemix, word timestamps)"]
        MAYURA["Mayura Translate\nmayura:v1 (<= 1000 chars)"]
        LLM["Sarvam 105B LLM\nsarvam-105b"]
    end

    Client -->|REST JSON| MAIN
    MAIN --> EVAL
    MAIN --> STORE
    MAIN --> CACHE
    MAIN --> ADAPT
    ADAPT --> BULBUL
    ADAPT --> SAARAS
    ADAPT --> MAYURA
    ADAPT --> LLM
```

## Key API Endpoints (v0.3.0)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /health` | Basic liveness, API version, configured models |
| `GET /api/status` | Live Sarvam readiness, `PREVIEW_TTS_MODEL` status (`BLOCKED` if unset), CORS origins, rate limits (no secrets exposed) |
| `GET /api/cases` | 19 presets, model catalog with `tier`, speakers, and live `coverage` matrix across 11 locales |
| `POST /api/telephone` | Multi-round TTS → STT loop with UUID `test_id`, UTC timestamp, request IDs, WAV metadata, and categorized errors |
| `POST /api/compare` | Side-by-side baseline vs candidate model evaluation returning WER, CER, latency, and drift deltas |
| `POST /api/bug` | N-run flakiness verifier producing `voice_suspect` status and copyable Markdown bug report |
| `POST /api/baseline` | Upload human-spoken audio baseline (validated extension + 10 MB cap) for STT comparison |
| `GET /api/baselines` | List saved human baselines |
| `POST /api/analyze` | `sarvam-105b` automated drift diagnosis (constrained to real EchoBreak controls) |
| `POST /api/translate` | `mayura:v1` prompt translation and Round-N English back-translation (`max_length=1000`) |
| `POST /api/cache/prune` | Prune expired/overflow cache entries (requires `Authorization: Bearer`) |
| `GET /api/demo/history` / `/{test_id}` | Public demo history (isolated `demo_history.json`, `X-EchoBreak-Demo-Mode: true`) |
| `GET /api/demo/evaluations` / `POST` | Public demo evaluations (isolated `demo_evaluations.json`, always unverified) |
| `GET /api/demo/export/{test_id}?format=json\|csv\|markdown` | Unverified public demo export |
| `GET /api/history` / `/{test_id}` / `DELETE` | Protected reviewer history (`reviewer_history.json`, `Authorization: Bearer` only) |
| `GET /api/evaluations` / `POST` | Protected reviewer evaluations (`reviewer_evaluations.json`, `Authorization: Bearer` only) |
| `GET /api/export/{test_id}?format=json\|csv\|markdown` | Protected reviewer export (`Authorization: Bearer` only) |

## Security & Reliability Controls

- **Zero secret leakage:** `SARVAM_API_KEY` and `ADMIN_API_TOKEN` exist only in backend environment; `sanitize_error_message` redacts both before returning sanitized errors.
- **Strict Bearer-only auth:** Protected reviewer endpoints accept **exclusively** `Authorization: Bearer <ADMIN_API_TOKEN>` using UTF-8 constant-time `hmac.compare_digest`. Legacy `X-EchoBreak-Token` fallback is removed.
- **Storage isolation:** Public demo (`demo_*.json`) and protected reviewer (`reviewer_*.json`) stores are physically separated; demo cannot read, export, evaluate, or delete reviewer records.
- **Honest identity semantics:** A shared admin token sets `access_authenticated: true`, while `reviewer_identity_verified: false` and `reviewer_verified: false` remain honest until individual identity auth is implemented.
- **Strict CORS:** Controlled via `ALLOWED_ORIGINS` (`["Content-Type", "Authorization"]`).
- **Trusted-proxy rate limiting:** `TRUSTED_PROXY_COUNT` defaults to `0` (ignores `X-Forwarded-For`); set to `1` on Render to parse the rightmost hop with `ipaddress` validation.
- **Cache retention:** `CACHE_TTL_SECONDS=86400` and `CACHE_MAX_ENTRIES=100` with `threading.Lock`-protected pruning.
- **Temp-file cleanup:** Audio uploads for STT are written to temporary files and removed in a `finally` block.
- **Zero-credit caching:** SHA-256 disk cache prevents burning hackathon credits on repeated demo runs.
