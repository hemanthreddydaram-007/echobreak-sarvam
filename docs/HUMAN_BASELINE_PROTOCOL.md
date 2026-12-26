# EchoBreak — Human Baseline & Evaluation Protocol

> **Current Dataset Status:** `backend/baselines.json` is **empty (`[]`)**.  
> **Rule:** Never populate baselines or evaluations with synthetic recordings, fake transcripts, or fabricated human ratings.

## Purpose
Separate **TTS synthesis defects** from **STT transcription defects** by comparing Saaras v4 transcriptions of genuine human-spoken reference audio against Bulbul TTS audio for the exact same prompts.

## 1. Consent & Privacy Requirements
Before recording any participant:
1. Obtain explicit informed consent disclosing that audio will be sent to Sarvam AI's STT API (`saaras:v4`) for evaluation.
2. Record consent version and UTC date; store participant identity under a **pseudonym ID** (never full name, phone, or email in repo files).
3. Allow withdrawal at any time; do **not** commit private audio recordings to Git.

## 2. Recording Specifications
- **Format:** Mono WAV, `16000 Hz`, 16-bit PCM (matches Bulbul/Saaras 16 kHz pipeline).
- **Duration:** Strictly **≤ 30 seconds** per clip (Saaras sync REST cap).
- **Environment:** Quiet indoor room; log microphone type (`headset` / `phone` / `laptop`) and background noise level.
- **Integrity:** Record SHA-256 checksum (`audio_sha256`) of the reference file without committing raw audio if private.

## 3. Speaker Metadata
- `pseudonym_id` (e.g., `SPK-01`)
- `l1_native_languages` (e.g., `["te-IN"]`)
- `target_language_proficiency` (`native` / `fluent` / `intermediate`)
- `dialect_or_region` (e.g., `Rayalaseema`, `Coastal Andhra`)
- `speaking_style` (`read_clear` / `read_fast` / `conversational`)

## 4. Evaluation Criteria & 1–5 Scoring Rubric

| Criterion | 1 (Poor) | 3 (Acceptable) | 5 (Excellent) |
| :--- | :--- | :--- | :--- |
| **Pronunciation Clarity** | Frequently mispronounced / unintelligible | Mostly clear with noticeable accent/errors | Native-like, crisp articulation |
| **Intelligibility** | Hard to understand even with replay | Understandable on first listen with effort | Effortlessly understood |
| **Meaning Preservation** | Critical meaning changed or lost | Minor phrasing shift; core meaning intact | Exact meaning preserved |
| **Named Entities & Numbers** | PNR/OTP/amount/time corrupted | Formatting shift only; verify exact digits | Every digit, date, AM/PM, name exact |
| **Code-Mixed Handling** | Severe script/language garbling | Slight awkwardness at language switch | Smooth Indic–English transitions |

### Human Verdict Categories
- `confirmed_real`: Verified factual/acoustic error heard in audio.
- `harmless`: Formatting/transliteration difference with identical spoken meaning.
- `false_positive`: Automated diff triggered when audio and meaning were correct.
- `needs_review`: Ambiguous; requires a second listener.

### Inter-Rater Agreement & Identity
- Assign at least **2 independent listeners** per disputed item when possible and track agreement (e.g., Cohen's kappa).
- Note: EchoBreak v0.3.0 uses a shared `ADMIN_API_TOKEN` for protected reviewer access, so `reviewer_identity_verified` and `reviewer_verified` remain `false` until individual SSO/OAuth identity verification is implemented.
