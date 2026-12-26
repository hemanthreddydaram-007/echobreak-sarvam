# EchoBreak — Official Early Preview Model Status

> **Status:** **`BLOCKED`**  
> **Checked:** 2026-12-26 (IST)  
> **Rule:** Never guess, fabricate, or substitute a production model (`bulbul:v4-flash`, `bulbul:v3`) and label it Early Preview.

## Current Configuration Check
- `backend/.env.example:4`: `PREVIEW_TTS_MODEL=` (**blank**)
- `backend/.env`: **does not exist**
- `render.yaml:12-13`: `PREVIEW_TTS_MODEL` (`sync: false`, no default)
- `backend/sarvam_adapter.py:16`: defaults to `""` (`get_system_status()` reports `preview_tts_status: "BLOCKED"`)

## Integration Readiness (`IMPLEMENTED` / `VERIFIED MOCKED`)
- When `PREVIEW_TTS_MODEL` is set, `get_available_models()` registers it at index `0` with `tier: "beta_preview"` and `status: "configured_unverified"`.
- Cache keys (`make_cache_key`) include `"model"`, so preview runs never collide with production runs.
- Frontend header, Dashboard KPI, Model selector, and Status Panel automatically surface `PREVIEW_TTS_MODEL` once configured.

## Known Edge Cases to Check Once Real ID Arrives
1. **Speaker catalog:** `SPEAKER_CATALOG` currently lists only `bulbul:v4-flash` and `bulbul:v3`. Add official preview speaker IDs once Sarvam documents them.
2. **Duplicate model entry:** Do not set `PREVIEW_TTS_MODEL` to `"bulbul:v4-flash"` or `"bulbul:v3"`.
3. **Import-time binding:** Restart backend / redeploy Render after setting `PREVIEW_TTS_MODEL`.
4. **Checkpoint rotation:** If Sarvam updates the preview checkpoint under the same ID, run with `use_cache: false` or prune cache via `POST /api/cache/prune` (`Authorization: Bearer`).

## Configuration Steps (Once Official Email Arrives)
1. Set `PREVIEW_TTS_MODEL=<exact_official_id>` in `backend/.env` (local) or Render Environment (production).
2. Also set `SARVAM_API_KEY=<key>` and restart the backend.
3. Verify `GET /health` (`preview_tts_configured: true`) and `GET /api/status` (`preview_tts_status: "configured_unverified"`).
4. Run bounded smoke check: `backend\.venv\Scripts\python.exe backend\live_validate.py --confirm-live --checks tts_preview --max-calls 2`.
5. Run side-by-side Model Comparison (`bulbul:v3` / `bulbul:v4-flash` vs `<PREVIEW_TTS_MODEL>`) and document real results separately from production runs.
