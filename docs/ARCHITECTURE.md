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
| `GET /api/history` / `/{test_id}` / `DELETE` | Persistent test run history (base64 audio stripped from compact history index) |
| `GET /api/evaluations` / `POST` | Human evaluations stored separately from automated findings |
| `GET /api/export/{test_id}?format=json\|csv\|markdown` | Downloadable evidence reports |

## Security & Reliability Controls

- **Zero secret leakage:** `SARVAM_API_KEY` exists only in backend environment; error messages redact the key value before returning sanitized responses.
- **Strict CORS:** Controlled via `ALLOWED_ORIGINS` (no wildcard with credentials).
- **Proxy-aware rate limiting:** Parses `X-Forwarded-For` cleanly for Render deployments.
- **Input validation:** Pydantic enforces allowed locales, allowed configured models, text length caps, and audio upload extensions.
- **Temp-file cleanup:** Audio uploads for STT are written to temporary files and removed in a `finally` block.
- **Zero-credit caching:** SHA-256 disk cache prevents burning hackathon credits on repeated demo runs.
