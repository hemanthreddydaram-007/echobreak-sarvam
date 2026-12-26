# EchoBreak — Master Execution Baseline (Phase 0)

> **Date:** 2026-12-26 (IST)  
> **Repository:** `https://github.com/hemanthreddydaram-007/echobreak-sarvam`

## Starting Git State
- **Branch:** `feature/echobreak-v0.3-beta-testing`
- **HEAD:** `d7b7919a7a4845cc56461beac542deab671086c8` (`d7b7919`)
- **`main` / `origin/main`:** `b6219fa613e021a34031e84be734aa22300a1832` (untouched)
- **Working tree:** Clean

## Environment & External Dependencies
- `SARVAM_API_KEY`: **absent** (`False`; `backend/.env` does not exist) → live Sarvam API testing **`BLOCKED`**.
- `PREVIEW_TTS_MODEL`: **absent** (`False`; blank in `.env.example`, `sync: false` in `render.yaml`) → official Early Preview testing **`BLOCKED`**.
- `backend/baselines.json`: **empty (`[]`)** → genuine human baseline audio recordings not yet collected.

## Baseline Engineering Evidence (Pre-Changes)
- **Backend mocked unit/integration tests:** `35 / 35 PASSED` (`backend/tests/test_echobreak.py` + `backend/tests/test_live_validate.py`).
- **Frontend build:** `npx tsc --noEmit` (0 errors) + `next build` (exit `0`, Next.js `16.5.3` Turbopack).
- **GitHub Actions CI:** Run `51907421609` on `d7b7919` — both jobs `completed / success`.
- **Live deployments:** Vercel HTTP `200`; Render still on `v0.2.0` (cold-start timeout observed on follow-up `/health` check).

## Confirmed Technical Gaps Targeted in This Execution
1. **Speaker compatibility warnings (Phase 2):** No warning emitted when non-EN/non-HI locales fall back to `_en_`-tagged speaker (`simran_en_customer`) or when `/api/compare` compares different speakers across models.
2. **Unicode NFC normalization (Phase 3):** `normalize_for_metrics()` lacked `unicodedata.normalize("NFC", ...)`, risking inflated WER/CER on canonically equivalent decomposed Indic sequences.
3. **Cross-script pronoun flip detection (Phase 3):** `"mee"` → `"నా"` fell through to `script_normalization` (`is_harmless_candidate=True`) instead of `pronoun_change` (`high`).
4. **Multi-number currency comparison (Phase 3):** `"".join(DIGIT_RE.findall(...))` conflated `"rs 1 20"` and `"rs 12 0"`.
5. **Atomic persistence & baseline lock (Phase 4):** `history_store._write_json_list` and `POST /api/baseline` wrote directly without temp-file + `os.replace()`; `BASELINES_FILE` lacked a `threading.Lock` and `Form` length caps; `POST /api/compare` dropped `baseline_rounds` from saved history.
