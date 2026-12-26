# EchoBreak — Human Evaluation Template (Empty)

> **Status:** `NOT_COLLECTED` — Empty template only. Do **not** fill with synthetic or fabricated entries.

## Empty JSON Template (`records` must remain `[]` until genuine data is collected)

```json
{
  "schema_version": "1.0.0",
  "protocol_status": "NOT_COLLECTED",
  "protocol": {
    "protocol_id": null,
    "rubric_version": "1.0",
    "consent_form_version": null,
    "third_party_stt_disclosure": true,
    "retention_policy_days": null,
    "blind_evaluation": true,
    "min_raters_per_item": 2,
    "recording_guidelines": {
      "target_format": "wav",
      "target_sample_rate_hz": 16000,
      "target_channels": 1,
      "target_environment": "quiet_indoor",
      "max_duration_seconds": 30
    }
  },
  "inter_rater_agreement": {
    "metric": null,
    "score": null,
    "n_items": 0,
    "n_raters": 0,
    "computed_at": null
  },
  "records": []
}
```

## Per-Item Record Structure (Reference Only)

| Field | Type | Notes |
| :--- | :--- | :--- |
| `baseline_id` | UUID | Unique ID per recording |
| `case_id` | string | Matching preset ID from `backend/test_cases.json` |
| `text_prompt` | string | Exact reference script read aloud |
| `language` / `script` | string | Locale code (`te-IN`, etc.) & `native` / `roman` |
| `consent.informed_consent_obtained` | bool | Must be `true` before API processing |
| `speaker.pseudonym_id` | string | Anonymized speaker identifier |
| `recording.audio_sha256` | string | SHA-256 checksum of WAV file |
| `recording.duration_seconds` | float | Must be `<= 30.0` for sync REST |
| `stt_run.model_id` / `stt_request_id` | string | Exact Sarvam response metadata |
| `stt_run.wer` / `stt_run.cer` | float | Machine metrics (separate from human ratings) |
| `human_ratings[]` | array | Verdict + 1–5 pronunciation/intelligibility + comments |
| `provenance.reviewer_identity_verified` | bool | `false` under shared token auth |
