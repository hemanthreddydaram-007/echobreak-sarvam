# EchoBreak — Special Track Evidence Index

| Claim | Evidence | Evidence Type | Status |
| :--- | :--- | :--- | :--- |
| Backend unit & integration suite (`38 / 38`) | `backend/tests/test_echobreak.py` + `backend/tests/test_live_validate.py` (`0.524s`) | Mocked / local | **VERIFIED** |
| Frontend TypeScript & production build | `npx tsc --noEmit` (0 errors) + `next build` (exit `0`, Next.js `16.5.3`) | Local | **VERIFIED** |
| Bearer-only auth & demo/reviewer isolation | `backend/main.py`, `backend/history_store.py`, regression tests | Mocked / local | **VERIFIED** |
| Atomic JSON persistence & baseline lock | `history_store._write_json_list`, `main.py` `_baselines_lock` | Code + mocked | **VERIFIED** |
| Unicode NFC, cross-script pronoun & currency fixes | `backend/drift_eval.py` + 3 new regression tests | Local unit | **VERIFIED** |
| Bounded live validation harness (`live_validate.py`) | Dry-run output (`calls_used: 0`, `BLOCKED`) + unit tests | Local dry-run | **VERIFIED** |
| Live Sarvam production API (local) | `SARVAM_API_KEY` absent (`backend/.env` missing) | Live | **BLOCKED** |
| Prior Dec 25 `te-IN` / `od-IN` / 30s cap findings | `docs/TEST_RESULTS.md` §3 (`request_id` recorded) | Historical live | **PARTIALLY VERIFIED** |
| Official Early Preview model (`PREVIEW_TTS_MODEL`) | Blank in `.env.example`, `sync: false` in `render.yaml` | Live preview | **BLOCKED** |
| 11-locale live matrix | 8 locales untested live (`hi`, `ta`, `bn`, `mr`, `gu`, `kn`, `ml`, `pa`) | Live | **BLOCKED** |
| Human baseline dataset | `backend/baselines.json` is `[]` (empty; protocol ready) | Human | **NOT COLLECTED** |
| Live Render/Vercel `v0.3.0` deployment | `main` still at `b6219fa` (`v0.2.0`); awaiting approval | Deployment | **PENDING APPROVAL** |
