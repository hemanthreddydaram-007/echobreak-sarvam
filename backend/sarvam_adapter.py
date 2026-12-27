import base64
import io
import json
import logging
import os
import re
import tempfile
import time
import traceback
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from sarvamai import SarvamAI

load_dotenv()

logger = logging.getLogger("echobreak.adapter")

DEFAULT_TTS_MODEL = os.getenv("DEFAULT_TTS_MODEL", "bulbul:v4-flash").strip() or "bulbul:v4-flash"
PREVIEW_TTS_MODEL = os.getenv("PREVIEW_TTS_MODEL", "").strip()
SARVAM_TIMEOUT_SECONDS = max(1.0, min(float(os.getenv("SARVAM_TIMEOUT_SECONDS", "45")), 120.0))

_BEARER_RE = re.compile(r"(Bearer\s+)\S+", re.IGNORECASE)
_SUBKEY_RE = re.compile(r"(api[-_]?subscription[-_]?key[\"']?\s*[:=]\s*)\S+", re.IGNORECASE)
_SK_RE = re.compile(r"\bsk[-_][A-Za-z0-9]{12,}\b")
_MD_ESCAPE_RE = re.compile(r"\\([()\[\]*_\-])")


def unescape_doc_markdown(text: str) -> str:
    """Unescape Markdown punctuation escapes from Document AI before TTS handoff."""
    return _MD_ESCAPE_RE.sub(r"\1", text)

CRITICAL_PRISM_CATEGORIES = {
    "time_or_date_error",
    "numeric_or_entity_error",
    "meaning_or_pronoun_flip",
}
DOC_AI_TERMINAL_STATUSES = {"completed", "partially_completed", "failed", "rejected"}


def _map_sarvam_lang(language_code: str) -> str:
    # Dictate/Doc AI BCP-47 catalog uses or-IN for Odia while EchoBreak uses od-IN.
    return "or-IN" if language_code == "od-IN" else language_code

SUPPORTED_LANGUAGES: List[str] = [
    "en-IN",
    "hi-IN",
    "te-IN",
    "ta-IN",
    "bn-IN",
    "mr-IN",
    "gu-IN",
    "kn-IN",
    "ml-IN",
    "pa-IN",
    "od-IN",
]

LANGUAGE_LABELS: Dict[str, str] = {
    "en-IN": "English (India)",
    "hi-IN": "Hindi",
    "te-IN": "Telugu",
    "ta-IN": "Tamil",
    "bn-IN": "Bengali",
    "mr-IN": "Marathi",
    "gu-IN": "Gujarati",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "pa-IN": "Punjabi",
    "od-IN": "Odia",
}

SPEAKER_CATALOG: Dict[str, List[str]] = {
    "bulbul:v4-flash": [
        "simran_en_customer",
        "sanchita_en_companion",
        "aparna_en_edtech",
        "aparna_hi_customer",
        "shubh_enhi_companion",
        "shubh_enhi_banking",
        "shubh_hi_ecomm",
        "roopa_hi_companion",
        "ashok_hi_news",
        "shubh_enhi_ads",
    ],
    "bulbul:v3": [
        "shubh",
        "priya",
        "ishita",
        "neha",
        "ratan",
        "rohan",
        "mani",
        "roopa",
    ],
}

DEFAULT_SPEAKERS_BY_LANG: Dict[str, str] = {
    "en-IN": "simran_en_customer",
    "hi-IN": "aparna_hi_customer",
    "te-IN": "simran_en_customer",
    "ta-IN": "simran_en_customer",
}


def get_available_models() -> List[Dict[str, Any]]:
    models: List[Dict[str, Any]] = [
        {
            "id": "bulbul:v4-flash",
            "label": "Bulbul v4 Flash",
            "tier": "production",
            "status": "available",
            "version_label": "v4-flash (production)",
            "description": "Publicly available production low-latency TTS model (not the unreleased beta model).",
        },
        {
            "id": "bulbul:v3",
            "label": "Bulbul v3 (Baseline)",
            "tier": "production",
            "status": "available",
            "version_label": "v3 (production baseline)",
            "description": "Publicly available production baseline TTS model for comparative drift testing.",
        },
    ]
    if PREVIEW_TTS_MODEL:
        models.insert(
            0,
            {
                "id": PREVIEW_TTS_MODEL,
                "label": "Configured Early Preview TTS",
                "tier": "beta_preview",
                "status": "configured_unverified",
                "version_label": "preview (env configured)",
                "description": "Beta/preview model supplied via PREVIEW_TTS_MODEL environment variable.",
            },
        )
    return models


def get_model_info(model_id: str) -> Dict[str, Any]:
    for m in get_available_models():
        if m["id"] == model_id:
            return m
    return {
        "id": model_id,
        "label": model_id,
        "tier": "unknown",
        "status": "unknown",
        "version_label": model_id,
        "description": "Unrecognized model identifier.",
    }


def get_allowed_model_ids() -> List[str]:
    return [m["id"] for m in get_available_models()]


def get_default_speaker(model: str, language_code: str) -> str:
    if model == "bulbul:v3":
        return "priya" if language_code in ("te-IN", "hi-IN") else "shubh"
    if PREVIEW_TTS_MODEL and model == PREVIEW_TTS_MODEL:
        return DEFAULT_SPEAKERS_BY_LANG.get(language_code, "simran_en_customer")
    return DEFAULT_SPEAKERS_BY_LANG.get(language_code, "simran_en_customer")


def get_speaker_locale_warning(
    model: str, language_code: Optional[str], speaker: Optional[str]
) -> Optional[str]:
    """Return an explicit warning when a locale-tagged speaker is used outside its tagged locale."""
    if not language_code or not speaker:
        return None
    if "_enhi_" in speaker and language_code not in ("en-IN", "hi-IN"):
        return (
            f"Speaker '{speaker}' is tagged for English/Hindi and used as a cross-locale fallback "
            f"for '{language_code}'; not verified as a native voice for '{language_code}'."
        )
    if "_en_" in speaker and language_code != "en-IN":
        return (
            f"Speaker '{speaker}' is tagged for English and used as a cross-locale fallback "
            f"for '{language_code}'; verify accent and pronunciation by listening."
        )
    if "_hi_" in speaker and language_code != "hi-IN":
        return (
            f"Speaker '{speaker}' is tagged for Hindi and used as a cross-locale fallback "
            f"for '{language_code}'; verify accent and pronunciation by listening."
        )
    return None


def get_system_status() -> Dict[str, Any]:
    api_key_present = bool(os.getenv("SARVAM_API_KEY", "").strip())
    preview_configured = bool(PREVIEW_TTS_MODEL)
    return {
        "api_key_configured": api_key_present,
        "default_tts_model": DEFAULT_TTS_MODEL,
        "preview_tts_configured": preview_configured,
        "preview_tts_status": "configured_unverified" if preview_configured else "BLOCKED",
        "preview_tts_note": (
            "PREVIEW_TTS_MODEL is configured via environment variable."
            if preview_configured
            else "BLOCKED: PREVIEW_TTS_MODEL is blank. Set the official Sarvam Early Preview model ID in backend/.env once received."
        ),
        "timeout_seconds": SARVAM_TIMEOUT_SECONDS,
        "supported_languages": SUPPORTED_LANGUAGES,
        "models": get_available_models(),
        "products": [
            {
                "name": "Bulbul TTS",
                "models": [m["id"] for m in get_available_models()],
                "tier": "production + optional preview",
                "status": "ready" if api_key_present else "BLOCKED (missing SARVAM_API_KEY)",
            },
            {
                "name": "Saaras STT",
                "models": ["saaras:v4"],
                "tier": "production",
                "status": "ready" if api_key_present else "BLOCKED (missing SARVAM_API_KEY)",
                "notes": "Sync REST has a 30s audio cap; uses mode='codemix' with word timestamps.",
            },
            {
                "name": "Mayura Translate",
                "models": ["mayura:v1"],
                "tier": "production",
                "status": "ready" if api_key_present else "BLOCKED (missing SARVAM_API_KEY)",
                "notes": "1,000 character max input limit.",
            },
            {
                "name": "Sarvam Prism Decisions",
                "models": ["sarvam-prism"],
                "tier": "production",
                "status": "ready" if api_key_present else "BLOCKED (missing SARVAM_API_KEY)",
                "notes": "Calibrated System-1 severity gate (no temperature/max_tokens/stream); zero output tokens.",
            },
            {
                "name": "Sarvam 105B LLM",
                "models": ["sarvam-105b"],
                "tier": "production",
                "status": "ready" if api_key_present else "BLOCKED (missing SARVAM_API_KEY)",
                "notes": "Automated drift explanation; verify critical findings with human review.",
            },
            {
                "name": "Sarvam Dictate",
                "models": ["dictate-v1"],
                "tier": "production",
                "status": "ready" if api_key_present else "BLOCKED (missing SARVAM_API_KEY)",
                "notes": "30s sync cap with custom vocabulary biasing; compared side-by-side vs Saaras v4.",
            },
            {
                "name": "Sarvam Document AI",
                "models": ["sarvam-vision-v1"],
                "tier": "production",
                "status": "ready" if api_key_present else "BLOCKED (missing SARVAM_API_KEY)",
                "notes": "Async Parse job (PDF/PNG/JPEG up to 5 MB) feeding extracted text into the drift loop.",
            },
        ],
    }


def redact_text(msg: str) -> str:
    """Redact Bearer tokens, subscription keys, sk-* patterns, and configured secrets before truncation."""
    cleaned = _BEARER_RE.sub(r"\1[REDACTED]", msg)
    cleaned = _SUBKEY_RE.sub(r"\1[REDACTED]", cleaned)
    cleaned = _SK_RE.sub("[REDACTED]", cleaned)
    for secret_env in ("SARVAM_API_KEY", "ADMIN_API_TOKEN"):
        secret_val = os.getenv(secret_env, "").strip()
        if secret_val and secret_val in cleaned:
            cleaned = cleaned.replace(secret_val, "[REDACTED]")
    if len(cleaned) > 260:
        cleaned = cleaned[:257] + "..."
    return cleaned


def _extract_error_detail(body: Any) -> str:
    if isinstance(body, dict):
        for key in ("error", "message", "detail"):
            val = body.get(key)
            if isinstance(val, dict):
                nested = val.get("message") or val.get("detail")
                return str(nested) if nested else str(val)
            if val:
                return str(val)
        return str(body)
    if isinstance(body, str) and body.strip():
        stripped = body.strip()
        if stripped.startswith("{"):
            try:
                parsed = json.loads(stripped)
                if isinstance(parsed, dict):
                    return _extract_error_detail(parsed)
            except ValueError:
                pass
        return stripped
    return ""


def sanitize_error_message(exc: Exception) -> str:
    status_code = getattr(exc, "status_code", None)
    body = getattr(exc, "body", None)
    detail = _extract_error_detail(body)
    if not detail:
        raw = str(exc)
        if "headers:" in raw and "body:" in raw:
            detail = _extract_error_detail(raw.split("body:", 1)[1].strip())
        else:
            detail = raw
    prefix = f"HTTP {status_code}: " if status_code is not None else ""
    return redact_text(f"{prefix}{detail}".strip())


def format_redacted_exception(exc: BaseException) -> str:
    """Format exception type, redacted message, and stack frames without exposing raw secrets."""
    frames = "".join(traceback.format_tb(exc.__traceback__)).strip()
    safe_msg = redact_text(str(exc))
    header = f"{type(exc).__name__}: {safe_msg}"
    return f"{header}\n{frames}" if frames else header


def get_client() -> SarvamAI:
    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("SARVAM_API_KEY is missing in backend/.env")
    try:
        return SarvamAI(api_subscription_key=api_key, timeout=SARVAM_TIMEOUT_SECONDS)
    except TypeError as exc:
        raise RuntimeError(
            "Installed sarvamai SDK does not support explicit timeout; refusing unbounded network calls."
        ) from exc


def run_tts(
    text: str,
    language_code: str = "en-IN",
    model: Optional[str] = None,
    speaker: Optional[str] = None,
    pace: float = 1.0,
    enable_preprocessing: bool = True,
    speech_sample_rate: int = 16000,
) -> Dict[str, Any]:
    client = get_client()
    chosen_model = model or DEFAULT_TTS_MODEL
    chosen_speaker = speaker or get_default_speaker(chosen_model, language_code)
    model_info = get_model_info(chosen_model)

    start = time.perf_counter()
    response = client.text_to_speech.convert(
        text=text,
        language_code=language_code,
        model=chosen_model,
        speaker=chosen_speaker,
        pace=pace,
        speech_sample_rate=speech_sample_rate,
        enable_preprocessing=enable_preprocessing,
    )
    latency_ms = round((time.perf_counter() - start) * 1000, 1)

    audios = getattr(response, "audios", None) or []
    if not audios:
        raise RuntimeError("Sarvam TTS returned an empty audio list.")

    return {
        "audio_base64": audios[0],
        "latency_ms": latency_ms,
        "model": chosen_model,
        "model_tier": model_info["tier"],
        "speaker": chosen_speaker,
        "speech_sample_rate": speech_sample_rate,
        "request_id": getattr(response, "request_id", None),
    }


def run_stt_bytes(
    audio_bytes: bytes,
    suffix: str = ".wav",
    language_code: str = "en-IN",
    mode: str = "codemix",
) -> Dict[str, Any]:
    client = get_client()
    safe_suffix = suffix if suffix.startswith(".") else f".{suffix}"

    with tempfile.NamedTemporaryFile(suffix=safe_suffix, delete=False) as tmp:
        tmp.write(audio_bytes)
        tmp_path = tmp.name

    try:
        start = time.perf_counter()
        with open(tmp_path, "rb") as audio_file:
            response = client.speech_to_text.transcribe(
                file=audio_file,
                model="saaras:v4",
                mode=mode,
                language_code=language_code,
                timestamp_granularity="word",
            )
        latency_ms = round((time.perf_counter() - start) * 1000, 1)
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                logger.warning("Failed to remove temp audio file: %s", os.path.basename(tmp_path))

    words = []
    if getattr(response, "words", None):
        for w in response.words:
            words.append(
                {
                    "text": getattr(w, "text", ""),
                    "start": getattr(w, "start", 0.0),
                    "end": getattr(w, "end", 0.0),
                }
            )

    return {
        "transcript": getattr(response, "transcript", "") or "",
        "words": words,
        "stt_model": "saaras:v4",
        "stt_mode": mode,
        "timestamp_granularity": "word",
        "latency_ms": latency_ms,
        "request_id": getattr(response, "request_id", None),
    }


def run_stt(
    audio_base64: str,
    language_code: str = "en-IN",
    mode: str = "codemix",
) -> Dict[str, Any]:
    return run_stt_bytes(
        audio_bytes=base64.b64decode(audio_base64),
        suffix=".wav",
        language_code=language_code,
        mode=mode,
    )


def analyze_drift_with_meta(
    original: str, heard_rounds: List[str], language: Optional[str] = None
) -> Dict[str, Any]:
    client = get_client()
    rounds_text = "\n".join(
        f"Round {i + 1}: {text}" for i, text in enumerate(heard_rounds)
    )
    lang_line = f"Language: {language}\n" if language else ""
    prompt = (
        "You are a speech QA engineer auditing Sarvam Bulbul TTS + Saaras v4 STT.\n"
        f"{lang_line}"
        f"Original input: {original}\n"
        f"{rounds_text}\n\n"
        "Respond in 3 concise bullets citing the EXACT words from Original vs Rounds (never speak hypothetically):\n"
        "1. Real errors vs harmless formatting: ALWAYS treat dropped/changed AM/PM time markers, PNR/OTP/numbers, dates, or pronouns (e.g. your vs my) as REAL errors — NEVER harmless formatting. Separate those from harmless script conversion (Romanised -> native script) or equivalent currency formatting ('Rs 400' -> '₹400').\n"
        "2. Likely cause: code-switching, Romanised vs native input text, pace, speaker persona, or text normalization.\n"
        "3. One concrete next test using ONLY these EchoBreak controls: `pace` (0.5-2.0), `enable_preprocessing` (true/false), `speaker`, `model`, or rewriting the input text in native script. "
        "Do NOT invent API flags like `native_script=true`, SSML tags, or fake `dict_id` values. Never alter pronouns when suggesting a rewrite."
    )

    start = time.perf_counter()
    response = client.chat.completions(
        model="sarvam-105b",
        messages=[{"role": "user", "content": prompt}],
        max_tokens=512,
        temperature=0.2,
        reasoning_effort=None,
    )
    latency_ms = round((time.perf_counter() - start) * 1000, 1)
    text = response.choices[0].message.content or ""
    return {
        "text": text,
        "model": "sarvam-105b",
        "latency_ms": latency_ms,
        "request_id": getattr(response, "request_id", None),
    }


def analyze_drift(
    original: str, heard_rounds: List[str], language: Optional[str] = None
) -> str:
    return analyze_drift_with_meta(original, heard_rounds, language=language)["text"]



def run_prism_gate(
    original: str, heard_rounds: List[str], language: str = "en-IN"
) -> Dict[str, Any]:
    client = get_client()
    state = {
        "language": language,
        "original": original.strip(),
        "rounds": [
            {"round": i + 1, "heard": text} for i, text in enumerate(heard_rounds)
        ],
    }
    questions: Dict[str, Any] = {
        "critical_fact_loss": {
            "type": "noul",
            "instructions": (
                "Compare `original` against every round in `rounds`. "
                "Did any round drop, omit, or mutate a factual value such as AM/PM, time, date, "
                "PNR, OTP, order/booking ID, amount/currency, phone number, platform number, "
                "or negate/reverse the instruction? Ignore harmless script conversion "
                "(Romanised <-> native Indic script) or currency formatting ('Rs 1,450' <-> '₹1450')."
            ),
            "criteria": {
                "true": "At least one round dropped or changed a time/AM-PM marker, date, number, ID, currency amount, or meaning.",
                "false": "All factual values, times (including AM/PM), IDs, and meaning are preserved across all rounds.",
            },
        },
        "pronoun_or_role_flip": {
            "type": "noul",
            "instructions": (
                "Compare `original` against every round in `rounds`. "
                "Did any round flip speaker/listener pronouns or ownership "
                "(for example 'your'/'mee'/'aapka' <-> 'my'/'naa'/'mera')?"
            ),
            "criteria": {
                "true": "A pronoun or role shifted between speaker and listener in any round.",
                "false": "Pronouns and roles match `original` across all rounds (including equivalent script/transliteration forms).",
            },
        },
        "failure_category": {
            "type": "choice",
            "instructions": (
                "Pick the single most serious failure present across `rounds` compared to `original`."
            ),
            "criteria": {
                "none": "No error; all rounds match original meaning and facts.",
                "harmless_script_flip": "Only harmless script conversion, punctuation, or spacing differences.",
                "time_or_date_error": "Dropped or mutated AM/PM, clock time, or date.",
                "numeric_or_entity_error": "Dropped or mutated PNR, OTP, ID, amount, phone, or platform number.",
                "meaning_or_pronoun_flip": "Meaning reversed, negated, or pronoun/role flipped.",
                "word_drop_or_hallucination": "Other meaningful word dropped, substituted, or hallucinated.",
            },
        },
        "severity": {
            "type": "score",
            "instructions": (
                "Rate the worst user-facing QA severity across `rounds` compared to `original`. "
                "Dropping AM/PM or corrupting a PNR/OTP/amount is at least 'major'."
            ),
            "criteria": ["trivial", "minor", "moderate", "major", "critical"],
        },
    }

    start = time.perf_counter()
    # sarvam-prism rejects temperature, max_tokens, and stream with 422
    response = client.decisions.create(
        model="sarvam-prism",
        state=state,
        questions=questions,
    )
    latency_ms = round((time.perf_counter() - start) * 1000, 1)

    answers = response.answers
    critical_prob = round(float(answers["critical_fact_loss"].noul), 4)
    pronoun_prob = round(float(answers["pronoun_or_role_flip"].noul), 4)

    cat_ans = answers["failure_category"]
    cat_probs = {k: round(float(v), 4) for k, v in (cat_ans.probabilities or {}).items()}

    sev_ans = answers["severity"]
    sev_legend = dict(sev_ans.legend or {})
    sev_probs = {k: round(float(v), 4) for k, v in (sev_ans.probabilities or {}).items()}
    top_sev_key = max(sev_probs, key=sev_probs.get) if sev_probs else str(round(sev_ans.score))
    sev_label = sev_legend.get(top_sev_key, top_sev_key)

    cat_top_prob = cat_probs.get(cat_ans.choice, float(cat_ans.confidence))
    risk_reasons: List[str] = []
    if critical_prob >= 0.5:
        risk_reasons.append(f"critical_fact_loss={critical_prob:.2f} (>=0.50)")
    if pronoun_prob >= 0.5:
        risk_reasons.append(f"pronoun_or_role_flip={pronoun_prob:.2f} (>=0.50)")
    if sev_label in ("major", "critical"):
        risk_reasons.append(f"severity={sev_label}")
    if cat_ans.choice in CRITICAL_PRISM_CATEGORIES and cat_top_prob >= 0.65:
        risk_reasons.append(f"{cat_ans.choice}={cat_top_prob:.2f} (>=0.65)")

    critical_risk = bool(risk_reasons)
    risk_reason = "; ".join(risk_reasons) if risk_reasons else None

    usage_obj = getattr(response, "usage", None)
    return {
        "model": getattr(response, "model", "sarvam-prism"),
        "critical_fact_loss": critical_prob,
        "pronoun_or_role_flip": pronoun_prob,
        "failure_category": {
            "choice": cat_ans.choice,
            "confidence": round(float(cat_ans.confidence), 4),
            "probabilities": cat_probs,
        },
        "severity": {
            "score": round(float(sev_ans.score), 4),
            "label": sev_label,
            "confidence": round(float(sev_ans.confidence), 4),
            "legend": sev_legend,
            "probabilities": sev_probs,
        },
        "critical_risk": critical_risk,
        "risk_reason": risk_reason,
        "latency_ms": latency_ms,
        "usage": {
            "input_tokens": getattr(usage_obj, "input_tokens", 0) if usage_obj else 0,
            "output_tokens": getattr(usage_obj, "output_tokens", 0) if usage_obj else 0,
        },
    }

def run_translate(
    text: str,
    target_language_code: str,
    source_language_code: str = "auto",
    mode: str = "code-mixed",
    output_script: Optional[str] = None,
    model: str = "mayura:v1",
) -> Dict[str, Any]:
    client = get_client()
    if len(text) > 1000:
        raise ValueError("Input text exceeds mayura:v1 1,000-character limit.")
    effective_mode = "formal" if target_language_code == "en-IN" and mode == "code-mixed" else mode
    kwargs: Dict[str, Any] = {
        "input": text,
        "source_language_code": source_language_code,
        "target_language_code": target_language_code,
        "model": model,
        "mode": effective_mode,
        "numerals_format": "international",
    }
    if output_script and target_language_code != "en-IN":
        kwargs["output_script"] = output_script

    start = time.perf_counter()
    response = client.text.translate(**kwargs)
    latency_ms = round((time.perf_counter() - start) * 1000, 1)

    translated_text = getattr(response, "translated_text", "") or ""
    if not translated_text.strip():
        raise RuntimeError("Mayura Translate returned an empty translation.")

    return {
        "translated_text": translated_text,
        "source_language_code": getattr(response, "source_language_code", source_language_code),
        "target_language_code": target_language_code,
        "model": model,
        "mode": effective_mode,
        "output_script": output_script if target_language_code != "en-IN" else None,
        "latency_ms": latency_ms,
        "request_id": getattr(response, "request_id", None),
    }


def run_dictate_stt(
    audio_bytes: bytes,
    language_code: str = "en-IN",
    vocabulary: Optional[List[str]] = None,
    mode: str = "codemix",
    suffix: str = ".wav",
) -> Dict[str, Any]:
    client = get_client()
    safe_suffix = suffix if suffix.startswith(".") else f".{suffix}"
    clean_vocab: List[str] = []
    seen = set()
    for term in vocabulary or []:
        word = term.strip()
        if word and word.lower() not in seen:
            seen.add(word.lower())
            clean_vocab.append(word[:80])
        if len(clean_vocab) >= 50:
            break

    kwargs: Dict[str, Any] = {
        "file": (f"audio{safe_suffix}", io.BytesIO(audio_bytes), "audio/wav"),
        "language_code": _map_sarvam_lang(language_code),
        "mode": mode,
    }
    # Dictate API returns 400 if vocabulary is null or an empty string; omit when empty.
    if clean_vocab:
        kwargs["vocabulary"] = [{"word": w} for w in clean_vocab]

    start = time.perf_counter()
    response = client.dictate.transcribe(**kwargs)
    latency_ms = round((time.perf_counter() - start) * 1000, 1)

    corrections = [
        {
            "heard": getattr(c, "heard", ""),
            "wrote": getattr(c, "wrote", ""),
            "source": getattr(c, "source", ""),
        }
        for c in (getattr(response, "corrections", None) or [])
    ]
    usage_obj = getattr(response, "usage", None)
    return {
        "transcript": getattr(response, "transcript", "") or "",
        "text": getattr(response, "text", "") or "",
        "stt_model": getattr(response, "model", "dictate-v1"),
        "stt_mode": mode,
        "language_code": getattr(response, "language_code", _map_sarvam_lang(language_code)),
        "vocabulary_used": clean_vocab,
        "corrections": corrections,
        "degraded": getattr(response, "degraded", None),
        "latency_ms": latency_ms,
        "request_id": getattr(response, "request_id", None),
        "usage": {
            "audio_duration_s": getattr(usage_obj, "audio_duration_s", None) if usage_obj else None,
            "words": getattr(usage_obj, "words", None) if usage_obj else None,
            "llm_input_tokens": getattr(usage_obj, "llm_input_tokens", None) if usage_obj else None,
            "llm_output_tokens": getattr(usage_obj, "llm_output_tokens", None) if usage_obj else None,
        },
    }


def _extract_doc_ai_text(results: Any) -> Dict[str, Any]:
    lines: List[str] = []
    page_count = 0
    block_count = 0
    for doc in getattr(results, "documents", None) or []:
        pages = getattr(doc, "pages", None) or []
        page_count += len(pages) or int(getattr(doc, "page_count", 0) or 0)
        for page in sorted(pages, key=lambda p: getattr(p, "page_num", 0) or 0):
            blocks = sorted(
                getattr(page, "blocks", None) or [],
                key=lambda b: getattr(b, "reading_order", 0) or 0,
            )
            for block in blocks:
                txt = unescape_doc_markdown((getattr(block, "text", None) or "").strip())
                if txt:
                    lines.append(txt)
                    block_count += 1
    return {
        "full_text": "\n".join(lines),
        "page_count": page_count,
        "block_count": block_count,
    }


def run_doc_ai_parse(
    file_bytes: bytes,
    filename: str,
    content_type: str,
    language: str = "en-IN",
    timeout_s: float = 45.0,
    poll_interval_s: float = 1.5,
) -> Dict[str, Any]:
    client = get_client()
    start = time.perf_counter()
    job = client.doc_ai.parse(
        file=[(filename, io.BytesIO(file_bytes), content_type)],
        language=_map_sarvam_lang(language),
        output_format="json",
    )
    job_id = getattr(job, "job_id", "")
    status = getattr(job, "status", "pending")
    if not job_id:
        raise RuntimeError("Sarvam Document AI did not return a job_id.")

    deadline = time.monotonic() + max(1.0, min(timeout_s, 90.0))
    status_resp = None
    while status not in DOC_AI_TERMINAL_STATUSES:
        if time.monotonic() >= deadline:
            raise TimeoutError(
                f"Sarvam Document AI job {job_id} timed out after {timeout_s:.0f}s (last status: {status})."
            )
        time.sleep(max(0.0, poll_interval_s))
        status_resp = client.doc_ai.get_status(job_id)
        status = getattr(status_resp, "status", status)

    if status in ("failed", "rejected"):
        err_obj = getattr(status_resp, "error", None)
        err_msg = redact_text(str(err_obj)) if err_obj else "no error detail"
        raise RuntimeError(f"Sarvam Document AI job {job_id} {status}: {err_msg}")

    results = client.doc_ai.get_results(job_id, format="json")
    extracted = _extract_doc_ai_text(results)
    download_url: Optional[str] = None
    if not extracted["full_text"].strip():
        try:
            dl = client.doc_ai.get_download_url(job_id)
            download_url = getattr(dl, "url", None)
        except Exception:
            download_url = None

    latency_ms = round((time.perf_counter() - start) * 1000, 1)
    return {
        "job_id": job_id,
        "status": status,
        "model": "sarvam-vision-v1",
        "language": _map_sarvam_lang(language),
        "full_text": extracted["full_text"],
        "page_count": extracted["page_count"],
        "block_count": extracted["block_count"],
        "download_url": download_url,
        "latency_ms": latency_ms,
    }
