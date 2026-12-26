# EchoBreak v0.3.0 — Blocker Remediation & Team Preview Readiness Report

**Date:** 2026-12-26 (IST)  
**Repository:** `https://github.com/hemanthreddydaram-007/echobreak-sarvam.git`  
**Branch:** `feature/echobreak-v0.3-beta-testing`  
**Committed HEAD:** `6cc52d374f5a7f9e3eae89e715822bf3a85ba256` (all changes below are **uncommitted**)  
**`origin/main` observed:** `539f8fde0b1c87eff8cc50cb4d92b1335f4fd1ae` *(note: moved externally from expected `b6219fa613e021a34031e84be734aa22300a1832`; untouched by this run)*

---

## 1. Starting Git State
- **Status:** `PASS`
- Local repository root: `C:\Users\surya\Downloads\saravam`
- Local branch: `feature/echobreak-v0.3-beta-testing`
- Local HEAD == remote `origin/feature/echobreak-v0.3-beta-testing` == `6cc52d374f5a7f9e3eae89e715822bf3a85ba256`
- Initial `git status --short`: clean (empty)
- `origin/main` observation: `539f8fde0b1c87eff8cc50cb4d92b1335f4fd1ae` (differs from prompt's historical baseline `b6219fa`; NOT modified or merged)

---

## 2. Confirmed Source Issues Fixed
1. **`_run_tts_check()` false-PASS risk (`backend/live_validate.py`):** Previously marked `VERIFIED LIVE` whenever base64 audio was non-empty, even if WAV metadata was invalid/oversized. Fixed via shared `_is_valid_wav_meta()` (`format == "wav"`, `0 < duration_seconds <= 30.0`, `byte_size <= 2 MB`); invalid audio returns `None`, `verification_status="NOT TESTED"`, `error_type="InvalidAudioError"`.
2. **`_run_stt_check()` false-PASS risk (`backend/live_validate.py`):** Previously marked `VERIFIED LIVE` on empty/whitespace transcripts. Fixed to require `bool(transcript.strip())`; empty responses return `None`, `verification_status="NOT TESTED"`, `outcome="error"`, `error_type="EmptyOutputError"`.
3. **Telephone-loop stop reason:** Updated `run_validation()` telephone loop to map `EmptyOutputError` from `_run_stt_check()` to `stopped_early_reason="empty_transcript"` (instead of generic `"stt_failed"`).
4. **Missing D1–D4 CLI batch runner (`backend/live_validate.py`):** Added `LOCALE_BATCHES` and `run_locale_batch()` + `--batch D1|D2|D3|D4` CLI flag reading actual fixtures from `backend/test_cases.json`, defaulting `max_retries=0`, enforcing per-batch call ceilings, stopping on first failure/budget exhaustion, never auto-advancing, and disclosing cross-locale speaker fallbacks.
5. **`PYTHON_DOTENV_DISABLED=1` guard:** Guarded `load_dotenv()` in both `backend/live_validate.py` and `backend/sarvam_adapter.py` so offline tests/dry-runs never load local `.env`.
6. **Production blueprint name collision (`render.yaml`):** Left `render.yaml` (`name: echobreak-sarvam`) untouched; created isolated `render.preview.yaml` (`name: echobreak-sarvam-v030-preview`, `branch: feature/echobreak-v0.3-beta-testing`, `--require-hashes -r requirements.linux.lock`).
7. **CI lockfile alignment (`.github/workflows/ci.yml`):** Updated backend job to install via `pip install --require-hashes -r backend/requirements.linux.lock`, run `python -m pip check`, and run tests with `PYTHON_DOTENV_DISABLED: "1"`.

---

## 3. Code & Config Changes Made (Uncommitted)
- `backend/live_validate.py`
- `backend/sarvam_adapter.py`
- `backend/tests/test_live_validate.py`
- `backend/requirements.linux.lock` *(new — 63,456 bytes, SHA-256 hash-pinned Linux Python 3.12 lockfile generated via `uv pip compile --generate-hashes --no-upgrade`)*
- `render.preview.yaml` *(new — isolated preview blueprint)*
- `.github/workflows/ci.yml`
- `README.md`, `docs/README.md`, `docs/ECHOBREAK_V030_BLOCKER_REMEDIATION_REPORT.md` *(new)*

---

## 4. New Regression Tests (Mocked-Tested)
In `backend/tests/test_live_validate.py`:
- Updated `test_stt_rejects_unparseable_non_wav_audio` to also assert `tts_rec` is `NOT TESTED` / `InvalidAudioError` (not `VERIFIED LIVE`).
- Added `test_stt_rejects_empty_transcript_not_verified_live`.
- Added `test_locale_batches_d1_to_d4_dry_run_counts_and_fallbacks`.
- Added `test_locale_batch_stops_on_budget_exhaustion_and_empty_transcript`.

---

## 5. Offline Verification Evidence (`PYTHON_DOTENV_DISABLED=1`)

| Check | Evidence Class | Status | Exact Result |
|---|---|---|---|
| `python -m py_compile` (9 backend `.py` files) | Offline check | `PASS` | Exit `0` |
| `python -m unittest discover -s tests -q` | Mocked-tested | `PASS` | `Ran 62 tests in 0.316s — OK` (`UNITTEST_EXIT=0`) |
| Standard validator dry-run | Dry-run-tested | `PASS` | `mode: dry_run`, `api_key_configured: false`, `preview_tts_configured: false`, `calls_used: 0` |
| `D1` dry-run (`en-IN`, `hi-IN`, `te-IN`) | Dry-run-tested | `PASS` | `fixtures=10 raw=793 nfc=793 worst_calls=20 calls_used=0` |
| `D2` dry-run (`ta-IN`, `kn-IN`, `ml-IN`) | Dry-run-tested | `PASS` | `fixtures=4 raw=310 nfc=310 worst_calls=8 calls_used=0` |
| `D3` dry-run (`bn-IN`, `mr-IN`, `od-IN`) | Dry-run-tested | `PASS` | `fixtures=3 raw=226 nfc=227 worst_calls=6 calls_used=0` |
| `D4` dry-run (`gu-IN`, `pa-IN`) | Dry-run-tested | `PASS` | `fixtures=2 raw=116 nfc=116 worst_calls=4 calls_used=0` |
| Frontend `npx tsc --noEmit` | Offline check | `PASS` | Exit `0` |
| Frontend `npm run build` | Offline check | `PASS` | Exit `0` (Next.js `16.5.3` Turbopack) |

---

## 6. Linux Dependency Lock Status
- **Status:** `PARTIAL` (`BLOCKED` for local Linux install verification)
- Generated genuine SHA-256 hash-pinned `backend/requirements.linux.lock` matching exact verified versions (plus `uvloop==0.24.0`, excluding Windows-only `colorama`).
- `.github/workflows/ci.yml` and `render.preview.yaml` now reference `pip install --require-hashes -r backend/requirements.linux.lock`.
- **Not yet executed on Linux:** Docker is not installed locally; clean Linux installation + `pip check` will execute automatically on `ubuntu-latest` once changes are approved for commit & push.

---

## 7. Preview Deployment Status
- **Status:** `BLOCKED`
- No deployment CLI (`gh`, `vercel`, `render`) or authenticated dashboard session is available in this environment.
- Production `render.yaml` (`name: echobreak-sarvam`) was NOT modified.
- Use `render.preview.yaml` (`name: echobreak-sarvam-v030-preview`) manually in Render Dashboard and branch Preview Deployment in Vercel (with preview-only `NEXT_PUBLIC_API_URL` and `ALLOWED_ORIGINS`, never assigning the production domain).

---

## 8. Live API & Credit Budget Status
- **Calls used this run:** **`0`** (zero credits spent).
- **Previously verified live (historical):** 1 `bulbul:v4-flash` TTS + 1 `saaras:v4` STT (`~₹0.16` est. excl. GST). Actual credit deduction remains **UNKNOWN** until Indus dashboard verification.
- **Phase A (`mayura:v1`, 1 call, 0 retries, ≤₹2 est. excl. GST):** `NEEDS USER APPROVAL` (not executed in this run; preflight requires dashboard balance & INR-to-credit conversion check).
- **Phases B (`sarvam-105b`), C (2-round loop), D1–D4 (19 presets):** `NOT TESTED` live / `NEEDS USER APPROVAL`.
- **Global credit guardrail:** 750 credits max ceiling; 250 credits protected reserve. Never assume 1 credit = ₹1.

---

## 9. Remaining External Blockers
| Blocker | Status | Required Action |
|---|---|---|
| Live Phase A (`mayura:v1`, 1 call) | `NEEDS USER APPROVAL` | Verify Indus dashboard balance & authorize execution |
| Live Phases B, C, D1–D4 | `NEEDS USER APPROVAL` | Authorize individually after Phase A |
| `PREVIEW_TTS_MODEL` | `BLOCKED` | Supply official Sarvam Early Preview model ID |
| Human baselines (`backend/baselines.json` is `[]`) | `BLOCKED` | Collect genuine consented recordings & ratings |
| Linux CI verification of `requirements.linux.lock` | `NEEDS USER APPROVAL` | Commit/push to run GitHub Actions on `ubuntu-latest` |
| Isolated Team Preview deployment | `BLOCKED` | Deploy `render.preview.yaml` + Vercel Preview manually |
| Production `v0.3.0` release | `BLOCKED` (HOLD) | Do not merge or deploy until blockers clear |

---

## 10. Safety Confirmations & Final Status
- **Production `render.yaml` & live `v0.2.0` services:** Untouched.
- **`.env` / `.env.local`:** Never read, printed, or loaded (`PYTHON_DOTENV_DISABLED=1`).
- **Git actions:** None — all remediation changes remain **uncommitted** on `feature/echobreak-v0.3-beta-testing`.
- **Milestone count:** **8 / 13 completed** (offline hardening, D1–D4 CLI, Linux hash-pinned lockfile, and `62/62` tests ready; 5 live/external/deployment milestones remain open).
- **Next single recommended action:** Review the uncommitted diff (`git diff`) and approve committing/pushing to `feature/echobreak-v0.3-beta-testing` so GitHub Actions verifies `backend/requirements.linux.lock` on `ubuntu-latest` and runs all `62/62` tests on Linux.
