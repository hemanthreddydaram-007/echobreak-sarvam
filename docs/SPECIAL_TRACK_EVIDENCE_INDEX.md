# EchoBreak — Special Track Evidence Index

| Claim | Evidence | Evidence Type | Status |
| :--- | :--- | :--- | :--- |
| Backend unit & integration suite (`43 / 43`) | `backend/tests/test_echobreak.py` + `backend/tests/test_live_validate.py` (`0.492s`) | **VERIFIED MOCKED** | **VERIFIED** |
| Dry-run live validator (`calls_used: 0`) | `live_validate.py --checks tts_v4,stt,translate,llm,telephone` | **DRY RUN** | **VERIFIED** |
| Bulbul TTS (`bulbul:v4-flash`, 49 chars, 7.68s WAV) | `20261226_403ace91-41e0-4d27-9fba-e7343846e8f4` · HTTP `200` · `1659.7 ms` | **VERIFIED LIVE** | **VERIFIED** |
| Saaras STT (`saaras:v4`, reused 7.68s WAV, cleaned) | `20261226_d8d15f9a-0920-4a5e-b967-8d165e74925e` · HTTP `200` · `692.5 ms` | **VERIFIED LIVE** | **VERIFIED** |
| Mayura Translate (`mayura:v1`) | Phase A 1-request plan ready; awaiting budget gate & approval | **NOT TESTED** | **BLOCKED** |
| Sarvam 105B LLM (`sarvam-105b`) | Phase B 1-request plan ready; awaiting budget gate & approval | **NOT TESTED** | **BLOCKED** |
| Telephone loop (live multi-round) | Propagation fixed & regression-tested; Phase C awaiting approval | **VERIFIED MOCKED** | **NOT TESTED** |
| Frontend TypeScript & production build | `npx tsc --noEmit` (0 errors) + `next build` (exit `0`, Next.js `16.5.3`) | Local | **VERIFIED** |
| Bearer-only auth & demo/reviewer isolation | `backend/main.py`, `backend/history_store.py`, regression tests | **VERIFIED MOCKED** | **VERIFIED** |
| Atomic JSON persistence & baseline lock | `history_store._write_json_list`, `main.py` `_baselines_lock` | **VERIFIED MOCKED** | **VERIFIED** |
| Unicode NFC, cross-script pronoun & currency fixes | `backend/drift_eval.py` + regression tests (`bn` `U+09DF` confirmed) | **VERIFIED MOCKED** | **VERIFIED** |
| Official Early Preview model (`PREVIEW_TTS_MODEL`) | Blank in `.env.example`, `sync: false` in `render.yaml` | Live preview | **BLOCKED** |
| 11-locale live matrix | 4-batch Phase D plan ready; awaiting budget gate & approval | Live | **BLOCKED** |
| Human baseline dataset | `backend/baselines.json` is `[]` (empty; protocol ready) | Human | **NOT COLLECTED** |
| Live Render/Vercel `v0.3.0` deployment | `main` still at `b6219fa` (`v0.2.0`); awaiting approval | Deployment | **PENDING APPROVAL** |
