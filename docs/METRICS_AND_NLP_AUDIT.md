# EchoBreak — Metrics & NLP Audit (Phase 3)

> **Date:** 2026-12-26 (IST)  
> **Source:** `backend/drift_eval.py`, `backend/tests/test_echobreak.py`

## Verified Fixes Applied
1. **Unicode NFC normalization:** `normalize_for_metrics()` now applies `unicodedata.normalize("NFC", text).lower()` before stripping Unicode punctuation (`P*`), preserving Indic vowel signs/matras (`Mn`/`Mc`). Verified by `test_nfc_normalization_for_indic`.
2. **Cross-script pronoun flips:** Replaced isolated per-script sets with `CANONICAL_PRONOUNS` mapping EN/TE/HI/TA native and Romanised pronouns to shared grammatical roles (`1sg_poss`, `2sg_poss`, `1pl_poss`, etc.). Cross-script flips like `"mee"` → `"నా"` now classify as `pronoun_change` (`severity: "high"`, `is_harmless_candidate: false`) before `script_normalization`. Verified by `test_cross_script_pronoun_flip_is_high_severity`.
3. **Multi-number currency comparison:** Changed `"".join(DIGIT_RE.findall(...))` to list equality (`DIGIT_RE.findall(exp) == DIGIT_RE.findall(hrd)`) so `"rs 1 20"` and `"rs 12 0"` are no longer conflated. Verified by `test_multi_number_currency_not_conflated`.
4. **Currency word-expansion warning (retained):** Unverified word expansions (`"rs 400"` → `"five hundred rupees"`) remain `severity: "warning"`, `is_harmless_candidate: false`.

## Remaining Known Metric Limitations
- Timestamp lookup (`words_meta[j1]`) can drift if punctuation splits a raw word into multiple normalized tokens.
- Pure Latin ↔ Indic substitutions that are not in `CANONICAL_PRONOUNS` still classify as `script_normalization` (`is_harmless_candidate: true`) without phonetic verification.
- Automated metrics are strictly separated from human evaluations and never overwritten.
