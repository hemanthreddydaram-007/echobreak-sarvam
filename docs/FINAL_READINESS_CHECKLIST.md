# EchoBreak — Final Readiness Checklist

## Ready Today (`DEMO READY — LIVE VALIDATION BLOCKED`)
- [x] FastAPI `v0.3.0` backend with 4 Sarvam integrations (`bulbul`, `saaras:v4`, `mayura:v1`, `sarvam-105b`).
- [x] Next.js `16.5.3` 7-tab workspace passing `tsc --noEmit` and `next build`.
- [x] Exclusive `Authorization: Bearer` auth, fail-closed `403`, isolated `demo_*` / `reviewer_*` stores.
- [x] Atomic temp-file + `os.replace()` JSON writes and `threading.Lock` on baselines, history, cache, and rate limiter.
- [x] Unicode NFC normalization, cross-script pronoun flip detection, multi-number currency fix, speaker-mismatch warnings.
- [x] Bounded, dry-run-default `backend/live_validate.py` harness with secret redaction.
- [x] **`38 / 38`** backend unit & integration tests passing.
- [x] GitHub Actions CI configured with least-privilege permissions, concurrency cancel, and timeouts.
- [x] Honest docs separating mocked, historical live, and blocked items (zero fabricated data).
- [x] `main` untouched at `b6219fa613e021a34031e84be734aa22300a1832`.

## Remaining Before `SUBMISSION READY`
- [ ] Set `SARVAM_API_KEY` and run `backend/live_validate.py --confirm-live` + 8 remaining Indian locales.
- [ ] Configure official `PREVIEW_TTS_MODEL` ID once Sarvam emails it and run side-by-side comparison.
- [ ] Collect consented human baseline audio recordings (`backend/baselines.json` currently `[]`).
- [ ] Approve merge of `feature/echobreak-v0.3-beta-testing` into `main` and redeploy Render + Vercel to `v0.3.0`.
