import base64
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import tempfile
import threading
import uuid
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field, field_validator, model_validator

from cache_store import (
    SlidingWindowRateLimiter,
    get_cache_stats,
    get_cached,
    make_cache_key,
    prune_cache,
    set_cached,
)
from drift_eval import compute_metrics_and_diff, inspect_wav_metadata
from history_store import (
    delete_test_run,
    get_test_run,
    list_evaluations,
    list_test_runs,
    save_evaluation,
    save_test_run,
    test_run_to_csv,
    test_run_to_markdown,
    utc_now_iso,
)
from sarvam_adapter import (
    DEFAULT_TTS_MODEL,
    LANGUAGE_LABELS,
    PREVIEW_TTS_MODEL,
    SPEAKER_CATALOG,
    SUPPORTED_LANGUAGES,
    analyze_drift,
    analyze_drift_with_meta,
    format_redacted_exception,
    get_allowed_model_ids,
    get_available_models,
    get_default_speaker,
    get_model_info,
    get_speaker_locale_warning,
    get_system_status,
    run_dictate_stt,
    run_doc_ai_parse,
    run_prism_gate,
    run_stt,
    run_stt_bytes,
    run_translate,
    run_tts,
    sanitize_error_message,
    unescape_doc_markdown,
)

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("echobreak.api")

BASE_DIR = Path(__file__).parent
CASES_FILE = BASE_DIR / "test_cases.json"
BASELINES_FILE = BASE_DIR / "baselines.json"
_baselines_lock = threading.Lock()
MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB cap for human baseline uploads
ALLOWED_AUDIO_EXTENSIONS = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm"}
MAX_DOC_BYTES = 5 * 1024 * 1024  # 5 MB cap for Document AI uploads
ALLOWED_DOC_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}
ALLOWED_DOC_MIME_BY_EXT = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}
ALLOWED_DOC_MIMES = {"application/pdf", "image/png", "image/jpeg", "image/jpg"}
DOC_MAGIC_PREFIXES = {
    ".pdf": b"%PDF-",
    ".png": b"\x89PNG\r\n\x1a\n",
    ".jpg": b"\xff\xd8\xff",
    ".jpeg": b"\xff\xd8\xff",
}

RATE_LIMIT_MAX = int(os.getenv("RATE_LIMIT_MAX_REQUESTS", "25"))
RATE_LIMIT_WINDOW = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "60"))
TRUSTED_PROXY_COUNT = int(os.getenv("TRUSTED_PROXY_COUNT", "0"))
DEMO_MODE = os.getenv("DEMO_MODE", "true").strip().lower() in ("1", "true", "yes")


def _get_admin_token() -> str:
    return os.getenv("ADMIN_API_TOKEN", "").strip()


def _is_demo_mode() -> bool:
    raw = os.getenv("DEMO_MODE", "true").strip().lower()
    return raw in ("1", "true", "yes")


def _get_trusted_proxy_count() -> int:
    try:
        return max(0, int(os.getenv("TRUSTED_PROXY_COUNT", "0")))
    except ValueError:
        return 0


def _extract_provided_token(request: Request) -> str:
    auth = request.headers.get("authorization", "")
    parts = auth.strip().split(None, 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return ""


def _has_valid_admin_token(request: Request) -> bool:
    configured = _get_admin_token()
    if not configured:
        return False
    provided = _extract_provided_token(request)
    if not provided:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), configured.encode("utf-8"))


def _resolve_auth_context(request: Request) -> Dict[str, Any]:
    """Resolve auth state without ever conflating shared token possession with verified identity."""
    if _has_valid_admin_token(request):
        return {
            "scope": "reviewer",
            "auth_mode": "shared_admin_token",
            "access_authenticated": True,
            "reviewer_identity_verified": False,
            "reviewer_verified": False,
        }
    return {
        "scope": "demo",
        "auth_mode": "public_demo",
        "access_authenticated": False,
        "reviewer_identity_verified": False,
        "reviewer_verified": False,
    }


def require_demo_access(response: Response) -> Dict[str, Any]:
    """Public demo access is strictly isolated to demo storage and never accesses reviewer records."""
    if not _is_demo_mode():
        raise HTTPException(
            status_code=403,
            detail="Public demo mode is disabled.",
        )
    response.headers["X-EchoBreak-Demo-Mode"] = "true"
    return {
        "scope": "demo",
        "auth_mode": "public_demo",
        "access_authenticated": False,
        "reviewer_identity_verified": False,
        "reviewer_verified": False,
    }


def require_reviewer_access(request: Request) -> Dict[str, Any]:
    """Strictly require ADMIN_API_TOKEN for every protected reviewer endpoint."""
    configured = _get_admin_token()
    if not configured:
        raise HTTPException(
            status_code=403,
            detail="Admin reviewer authentication is not configured.",
        )
    if not _has_valid_admin_token(request):
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Provide a valid Authorization: Bearer token.",
        )
    return {
        "scope": "reviewer",
        "auth_mode": "shared_admin_token",
        "access_authenticated": True,
        "reviewer_identity_verified": False,
        "reviewer_verified": False,
    }

DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://echobreak-sarvam.vercel.app",
]
raw_origins = os.getenv("ALLOWED_ORIGINS", "").strip()
ALLOWED_ORIGINS = (
    [o.strip() for o in raw_origins.split(",") if o.strip()]
    if raw_origins
    else DEFAULT_ALLOWED_ORIGINS
)
ALLOW_CREDENTIALS = "*" not in ALLOWED_ORIGINS

app = FastAPI(
    title="EchoBreak API",
    version="0.3.0",
    description="Multilingual Sarvam AI speech-model beta testing, acoustic drift & evaluation API.",
)
rate_limiter = SlidingWindowRateLimiter(max_requests=RATE_LIMIT_MAX, window_seconds=RATE_LIMIT_WINDOW)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=ALLOW_CREDENTIALS,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


def _validate_language(value: str) -> str:
    if value not in SUPPORTED_LANGUAGES:
        raise ValueError(f"Unsupported language '{value}'. Allowed: {', '.join(SUPPORTED_LANGUAGES)}")
    return value


def _validate_model(value: str) -> str:
    allowed = get_allowed_model_ids()
    if value not in allowed:
        raise ValueError(f"Unsupported model '{value}'. Configured models: {', '.join(allowed)}")
    return value


def _validate_nonempty_text(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Text cannot be empty or whitespace-only.")
    return cleaned


def _validate_speaker_for_model(speaker: Optional[str], model: str) -> None:
    if speaker is None:
        return
    clean_speaker = speaker.strip()
    if not clean_speaker:
        return
    allowed_speakers = SPEAKER_CATALOG.get(model)
    if allowed_speakers and clean_speaker not in allowed_speakers:
        raise ValueError(
            f"Speaker '{clean_speaker}' is not valid for model '{model}'. "
            f"Allowed: {', '.join(allowed_speakers)}"
        )


class TelephoneRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    language: str = "en-IN"
    model: str = DEFAULT_TTS_MODEL
    speaker: Optional[str] = Field(None, max_length=80)
    pace: float = Field(1.0, ge=0.5, le=2.0)
    enable_preprocessing: bool = True
    rounds: int = Field(3, ge=1, le=5)
    use_cache: bool = True
    case_id: Optional[str] = Field(None, max_length=80)

    @field_validator("text")
    @classmethod
    def check_text(cls, v: str) -> str:
        return _validate_nonempty_text(v)

    @field_validator("language")
    @classmethod
    def check_lang(cls, v: str) -> str:
        return _validate_language(v)

    @field_validator("model")
    @classmethod
    def check_model(cls, v: str) -> str:
        return _validate_model(v)

    @model_validator(mode="after")
    def check_speaker(self) -> "TelephoneRequest":
        _validate_speaker_for_model(self.speaker, self.model)
        return self


class BugCheckRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    language: str = "en-IN"
    model: str = DEFAULT_TTS_MODEL
    speaker: Optional[str] = Field(None, max_length=80)
    pace: float = Field(1.0, ge=0.5, le=2.0)
    enable_preprocessing: bool = True
    runs: int = Field(3, ge=1, le=5)
    use_cache: bool = True
    case_id: Optional[str] = Field(None, max_length=80)

    @field_validator("text")
    @classmethod
    def check_text(cls, v: str) -> str:
        return _validate_nonempty_text(v)

    @field_validator("language")
    @classmethod
    def check_lang(cls, v: str) -> str:
        return _validate_language(v)

    @field_validator("model")
    @classmethod
    def check_model(cls, v: str) -> str:
        return _validate_model(v)

    @model_validator(mode="after")
    def check_speaker(self) -> "BugCheckRequest":
        _validate_speaker_for_model(self.speaker, self.model)
        return self


class CompareRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    language: str = "te-IN"
    baseline_model: str = "bulbul:v3"
    candidate_model: str = DEFAULT_TTS_MODEL
    baseline_speaker: Optional[str] = Field(None, max_length=80)
    candidate_speaker: Optional[str] = Field(None, max_length=80)
    pace: float = Field(1.0, ge=0.5, le=2.0)
    enable_preprocessing: bool = True
    rounds: int = Field(3, ge=1, le=5)
    use_cache: bool = True

    @field_validator("text")
    @classmethod
    def check_text(cls, v: str) -> str:
        return _validate_nonempty_text(v)

    @field_validator("language")
    @classmethod
    def check_lang(cls, v: str) -> str:
        return _validate_language(v)

    @field_validator("baseline_model", "candidate_model")
    @classmethod
    def check_model(cls, v: str) -> str:
        return _validate_model(v)

    @model_validator(mode="after")
    def check_speakers(self) -> "CompareRequest":
        _validate_speaker_for_model(self.baseline_speaker, self.baseline_model)
        _validate_speaker_for_model(self.candidate_speaker, self.candidate_model)
        return self


class AnalyzeRequest(BaseModel):
    original: str = Field(..., min_length=1, max_length=500)
    heard: List[str] = Field(..., min_length=1, max_length=5)
    language: Optional[str] = None
    use_cache: bool = True

    @field_validator("language")
    @classmethod
    def check_lang(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        return _validate_language(v)


class PrismRequest(BaseModel):
    original: str = Field(..., min_length=1, max_length=1000)
    heard: List[str] = Field(..., min_length=1, max_length=10)
    language: str = "en-IN"
    use_cache: bool = True

    @field_validator("language")
    @classmethod
    def check_lang(cls, v: str) -> str:
        return _validate_language(v)


class DictateCompareRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    language: str = "te-IN"
    model: str = DEFAULT_TTS_MODEL
    speaker: Optional[str] = Field(None, max_length=80)
    pace: float = Field(1.0, ge=0.5, le=2.0)
    enable_preprocessing: bool = True
    vocabulary: List[str] = Field(default_factory=list, max_length=50)
    use_cache: bool = True

    @field_validator("text")
    @classmethod
    def check_text(cls, v: str) -> str:
        return _validate_nonempty_text(v)

    @field_validator("language")
    @classmethod
    def check_lang(cls, v: str) -> str:
        return _validate_language(v)

    @field_validator("model")
    @classmethod
    def check_model(cls, v: str) -> str:
        return _validate_model(v)

    @model_validator(mode="after")
    def check_speaker(self) -> "DictateCompareRequest":
        _validate_speaker_for_model(self.speaker, self.model)
        return self

    @field_validator("vocabulary")
    @classmethod
    def check_vocab(cls, v: List[str]) -> List[str]:
        cleaned: List[str] = []
        seen = set()
        for item in v:
            word = item.strip()
            if not word:
                continue
            if len(word) > 80:
                raise ValueError("Each vocabulary term must be 80 characters or fewer.")
            key = word.lower()
            if key not in seen:
                seen.add(key)
                cleaned.append(word)
        return cleaned


TRANSLATE_ALLOWED_MODES = ("formal", "modern-colloquial", "classic-colloquial", "code-mixed")


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1000)
    target_language_code: str
    source_language_code: str = "auto"
    mode: str = Field("code-mixed", max_length=40)
    output_script: Optional[str] = Field(None, max_length=40)
    use_cache: bool = True

    @field_validator("target_language_code")
    @classmethod
    def check_target(cls, v: str) -> str:
        return _validate_language(v)

    @field_validator("source_language_code")
    @classmethod
    def check_source(cls, v: str) -> str:
        if v == "auto":
            return v
        return _validate_language(v)

    @field_validator("mode")
    @classmethod
    def check_mode(cls, v: str) -> str:
        if v not in TRANSLATE_ALLOWED_MODES:
            raise ValueError(
                f"Unsupported translation mode '{v}'. Allowed: {', '.join(TRANSLATE_ALLOWED_MODES)}"
            )
        return v


class HumanEvaluationRequest(BaseModel):
    test_id: str = Field(..., min_length=1, max_length=80)
    round_or_run: Optional[int] = Field(None, ge=1, le=5)
    error_ref: Optional[str] = Field(None, max_length=200)
    verdict: Literal["confirmed_real", "harmless", "false_positive", "needs_review"]
    pronunciation_rating: Optional[int] = Field(None, ge=1, le=5)
    intelligibility_rating: Optional[int] = Field(None, ge=1, le=5)
    reviewer: str = Field("human_tester", min_length=1, max_length=80)
    comment: str = Field("", max_length=1000)


def _is_valid_ip(candidate: str) -> bool:
    try:
        ipaddress.ip_address(candidate)
        return True
    except ValueError:
        return False


def _client_ip(request: Request) -> str:
    """Resolve client IP without trusting arbitrary spoofed X-Forwarded-For headers."""
    fallback = request.client.host if request.client else "unknown"
    trusted_hops = _get_trusted_proxy_count()
    if trusted_hops <= 0:
        return fallback

    forwarded = request.headers.get("x-forwarded-for", "")
    if not forwarded:
        return fallback

    # Parse from right to left so attacker-prepended IPs cannot spoof the client address.
    hops = [part.strip() for part in forwarded.split(",") if part.strip()]
    if len(hops) < trusted_hops:
        return fallback
    candidate = hops[-trusted_hops]
    return candidate if _is_valid_ip(candidate) else fallback


def enforce_rate_limit(request: Request) -> None:
    ip = _client_ip(request)
    if not rate_limiter.check(ip):
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded ({RATE_LIMIT_MAX} uncached requests/{RATE_LIMIT_WINDOW}s). Wait a moment or enable cache.",
        )


def _collect_warnings(
    model: str,
    enable_preprocessing: bool,
    rounds: int,
    language: Optional[str] = None,
    speaker: Optional[str] = None,
) -> List[str]:
    warnings: List[str] = []
    if not enable_preprocessing:
        warnings.append("enable_preprocessing is false; numbers, dates, and currency may not normalize cleanly.")
    if not PREVIEW_TTS_MODEL:
        warnings.append("Beta/preview model ID (PREVIEW_TTS_MODEL) is not configured; testing production models only.")
    if rounds >= 4:
        warnings.append("High round count compounds STT errors across iterations.")
    if get_model_info(model).get("tier") == "production":
        warnings.append(f"Model '{model}' is a production model, not an unreleased beta model.")
    speaker_warning = get_speaker_locale_warning(model, language, speaker)
    if speaker_warning:
        warnings.append(speaker_warning)
    return warnings


def build_bug_markdown(
    req: BugCheckRequest,
    test_id: str,
    timestamp: str,
    speaker: str,
    runs: List[Dict[str, Any]],
    bugs: List[Dict[str, Any]],
    voice_suspect: bool,
) -> str:
    tts_ids = [r["tts_request_id"] for r in runs if r.get("tts_request_id")]
    stt_ids = [r["stt_request_id"] for r in runs if r.get("stt_request_id")]
    avg_latency = round(sum(r["latency_ms"] for r in runs) / max(len(runs), 1), 1)
    avg_wer = round(sum(r["wer"] for r in runs) / max(len(runs), 1), 3)
    model_info = get_model_info(req.model)

    lines = [
        "### EchoBreak Voice Bug Report",
        f"- **Test ID:** `{test_id}` | **Timestamp (UTC):** `{timestamp}`",
        f"- **Status:** {'voice_suspect (verify by listening + human baseline)' if voice_suspect else 'no consistent failure'}",
        f"- **Model:** `{req.model}` (Tier: `{model_info['tier']}`) | **Speaker:** `{speaker}` | **Language:** `{req.language}`",
        f"- **Params:** `pace={req.pace}`, `enable_preprocessing={req.enable_preprocessing}`, `speech_sample_rate=16000`",
        f"- **Avg TTS Latency:** {avg_latency} ms | **Avg WER:** {avg_wer}",
        f"- **TTS Request IDs:** {', '.join(f'`{rid}`' for rid in tts_ids) if tts_ids else 'N/A'}",
        f"- **STT Request IDs:** {', '.join(f'`{rid}`' for rid in stt_ids) if stt_ids else 'N/A'}",
        "",
        f"**Input Text:**\n> {req.text}",
        "",
        "**Runs Summary:**",
    ]
    for r in runs:
        lines.append(
            f"- Run {r['run']}: WER `{r['wer']}` | CER `{r['cer']}` | TTS `{r['latency_ms']} ms` | Heard: `{r['heard']}`"
        )

    lines.append("")
    lines.append("**Suspected Failures (Recurring Across Runs):**")
    if not bugs:
        lines.append("- None detected.")
    else:
        for b in bugs:
            ts = f"{b['at_seconds']}s" if b["at_seconds"] is not None else "n/a"
            lines.append(
                f"- [{b['consistency']}] **{b.get('category', b['type'])}** ({b.get('severity', 'warning')}): expected `{b['expected']}` -> heard `{b['heard']}` (at `{ts}`)"
            )
    return "\n".join(lines)


def _execute_telephone_loop(
    text: str,
    language: str,
    model: str,
    speaker: str,
    pace: float,
    enable_preprocessing: bool,
    rounds: int,
    use_cache: bool,
) -> Dict[str, Any]:
    cache_payload = {
        "text": text.strip(),
        "language": language,
        "model": model,
        "speaker": speaker,
        "pace": pace,
        "enable_preprocessing": enable_preprocessing,
        "rounds": rounds,
    }
    cache_key = make_cache_key("telephone", cache_payload)
    if use_cache:
        cached = get_cached(cache_key)
        if cached:
            return {**cached, "cached": True}

    current_text = text.strip()
    round_results = []
    for r in range(1, rounds + 1):
        tts = run_tts(
            text=current_text,
            language_code=language,
            model=model,
            speaker=speaker,
            pace=pace,
            enable_preprocessing=enable_preprocessing,
        )
        stt = run_stt(
            audio_base64=tts["audio_base64"],
            language_code=language,
            mode="codemix",
        )
        heard = stt["transcript"].strip()
        metrics = compute_metrics_and_diff(text, heard, stt["words"])
        audio_meta = inspect_wav_metadata(tts["audio_base64"])

        round_results.append(
            {
                "round": r,
                "input": current_text,
                "heard": heard,
                "audio": tts["audio_base64"],
                "audio_metadata": audio_meta,
                "model": tts["model"],
                "model_tier": tts.get("model_tier", "production"),
                "speaker": tts["speaker"],
                "tts_request_id": tts["request_id"],
                "stt_request_id": stt["request_id"],
                "words": stt["words"],
                "latency_ms": tts["latency_ms"],
                "stt_latency_ms": stt["latency_ms"],
                **metrics,
            }
        )
        current_text = heard or current_text

    result = {"original": text.strip(), "rounds": round_results}
    set_cached(cache_key, result)
    return {**result, "cached": False}


@app.get("/health")
def health():
    return {
        "status": "ok",
        "version": app.version,
        "default_tts_model": DEFAULT_TTS_MODEL,
        "preview_tts_configured": bool(PREVIEW_TTS_MODEL),
        "models": get_available_models(),
    }


@app.get("/api/status")
def system_status():
    return {
        "status": "ok",
        "version": app.version,
        "allowed_origins": ALLOWED_ORIGINS,
        "rate_limit": {
            "max_requests": RATE_LIMIT_MAX,
            "window_seconds": RATE_LIMIT_WINDOW,
            "trusted_proxy_count": _get_trusted_proxy_count(),
        },
        "access_control": {
            "admin_auth_configured": bool(_get_admin_token()),
            "demo_mode": _is_demo_mode(),
            "delete_requires_admin": True,
            "cache_prune_requires_admin": True,
            "reviewer_identity_verified": False,
            "eval_trust_note": (
                "Shared ADMIN_API_TOKEN authenticates access only (access_authenticated=true). "
                "Individual reviewer identity is not independently verified (reviewer_identity_verified=false, reviewer_verified=false)."
            ),
            "demo_isolation_note": (
                "Public demo mode uses isolated demo_history.json and demo_evaluations.json and can never read, export, or delete reviewer records."
            ),
        },
        "cache": get_cache_stats(),
        **get_system_status(),
    }


@app.post("/api/cache/prune")
def prune_disk_cache(auth: Dict[str, Any] = Depends(require_reviewer_access)):
    return {"status": "ok", "auth_mode": auth["auth_mode"], **prune_cache()}


@app.get("/api/cases")
def list_cases(request: Request):
    auth = _resolve_auth_context(request)
    scope = "reviewer" if auth["access_authenticated"] else "demo"
    cases = json.loads(CASES_FILE.read_text(encoding="utf-8")) if CASES_FILE.exists() else []
    history = list_test_runs(limit=200, scope=scope) if (scope == "reviewer" or _is_demo_mode()) else []
    tested_by_lang: Dict[str, int] = defaultdict(int)
    tested_case_ids = set()
    for item in history:
        lang = item.get("language")
        if lang:
            tested_by_lang[lang] += 1
        if item.get("case_id"):
            tested_case_ids.add(item["case_id"])

    enriched_cases = []
    for c in cases:
        lang = c.get("language", "en-IN")
        default_v4_speaker = get_default_speaker("bulbul:v4-flash", lang)
        fallback_note = get_speaker_locale_warning("bulbul:v4-flash", lang, default_v4_speaker)
        enriched_cases.append(
            {
                **c,
                "tested_in_history": c.get("id") in tested_case_ids,
                "default_v4_speaker": default_v4_speaker,
                "default_v4_is_fallback": fallback_note is not None,
                "speaker_fallback_note": fallback_note,
            }
        )

    coverage = [
        {
            "language": lang,
            "label": LANGUAGE_LABELS.get(lang, lang),
            "preset_count": sum(1 for c in cases if c.get("language") == lang),
            "recorded_runs": tested_by_lang.get(lang, 0),
            "status": "TESTED" if tested_by_lang.get(lang, 0) > 0 else "NOT TESTED",
        }
        for lang in SUPPORTED_LANGUAGES
    ]

    return {
        "cases": enriched_cases,
        "models": get_available_models(),
        "speakers": SPEAKER_CATALOG,
        "coverage": coverage,
    }


@app.post("/api/telephone")
def telephone_loop(req: TelephoneRequest, request: Request):
    chosen_speaker = req.speaker or get_default_speaker(req.model, req.language)
    test_id = str(uuid.uuid4())
    timestamp = utc_now_iso()
    cache_payload = {
        "text": req.text.strip(),
        "language": req.language,
        "model": req.model,
        "speaker": chosen_speaker,
        "pace": req.pace,
        "enable_preprocessing": req.enable_preprocessing,
        "rounds": req.rounds,
    }
    cache_key = make_cache_key("telephone", cache_payload)
    is_cached = bool(req.use_cache and get_cached(cache_key))
    if not is_cached:
        enforce_rate_limit(request)

    try:
        res = _execute_telephone_loop(
            text=req.text,
            language=req.language,
            model=req.model,
            speaker=chosen_speaker,
            pace=req.pace,
            enable_preprocessing=req.enable_preprocessing,
            rounds=req.rounds,
            use_cache=req.use_cache,
        )
    except Exception as e:
        logger.error("Telephone loop failed test_id=%s: %s", test_id, format_redacted_exception(e))
        raise HTTPException(
            status_code=502,
            detail=f"Sarvam API error (test_id={test_id}): {sanitize_error_message(e)}",
        )

    model_info = get_model_info(req.model)
    warnings = _collect_warnings(
        req.model, req.enable_preprocessing, req.rounds, language=req.language, speaker=chosen_speaker
    )
    full_response = {
        "test_id": test_id,
        "timestamp": timestamp,
        "run_type": "telephone",
        "case_id": req.case_id,
        "language": req.language,
        "model": req.model,
        "model_tier": model_info["tier"],
        "speaker": chosen_speaker,
        "pace": req.pace,
        "enable_preprocessing": req.enable_preprocessing,
        "warnings": warnings,
        **res,
    }
    auth = _resolve_auth_context(request)
    storage_scope = auth["scope"]
    if storage_scope == "reviewer" or _is_demo_mode():
        save_test_run(full_response, scope=storage_scope)
    return {**full_response, "storage_scope": storage_scope, "access_authenticated": auth["access_authenticated"]}


@app.post("/api/compare")
def compare_models(req: CompareRequest, request: Request):
    test_id = str(uuid.uuid4())
    timestamp = utc_now_iso()
    base_speaker = req.baseline_speaker or get_default_speaker(req.baseline_model, req.language)
    cand_speaker = req.candidate_speaker or get_default_speaker(req.candidate_model, req.language)

    base_key = make_cache_key(
        "telephone",
        {
            "text": req.text.strip(),
            "language": req.language,
            "model": req.baseline_model,
            "speaker": base_speaker,
            "pace": req.pace,
            "enable_preprocessing": req.enable_preprocessing,
            "rounds": req.rounds,
        },
    )
    cand_key = make_cache_key(
        "telephone",
        {
            "text": req.text.strip(),
            "language": req.language,
            "model": req.candidate_model,
            "speaker": cand_speaker,
            "pace": req.pace,
            "enable_preprocessing": req.enable_preprocessing,
            "rounds": req.rounds,
        },
    )
    if not (req.use_cache and get_cached(base_key) and get_cached(cand_key)):
        enforce_rate_limit(request)

    try:
        baseline_res = _execute_telephone_loop(
            text=req.text,
            language=req.language,
            model=req.baseline_model,
            speaker=base_speaker,
            pace=req.pace,
            enable_preprocessing=req.enable_preprocessing,
            rounds=req.rounds,
            use_cache=req.use_cache,
        )
        candidate_res = _execute_telephone_loop(
            text=req.text,
            language=req.language,
            model=req.candidate_model,
            speaker=cand_speaker,
            pace=req.pace,
            enable_preprocessing=req.enable_preprocessing,
            rounds=req.rounds,
            use_cache=req.use_cache,
        )
    except Exception as e:
        logger.error("Model comparison failed test_id=%s: %s", test_id, format_redacted_exception(e))
        raise HTTPException(
            status_code=502,
            detail=f"Sarvam API comparison error (test_id={test_id}): {sanitize_error_message(e)}",
        )

    def summarize(rounds_list: List[Dict[str, Any]]) -> Dict[str, Any]:
        n = max(len(rounds_list), 1)
        avg_wer = round(sum(r["wer"] for r in rounds_list) / n, 3)
        avg_cer = round(sum(r["cer"] for r in rounds_list) / n, 3)
        avg_tts_ms = round(sum(r["latency_ms"] for r in rounds_list) / n, 1)
        avg_stt_ms = round(sum(r["stt_latency_ms"] for r in rounds_list) / n, 1)
        drift = round(rounds_list[-1]["wer"] - rounds_list[0]["wer"], 3) if rounds_list else 0.0
        critical = sum(r.get("critical_or_high_count", 0) for r in rounds_list)
        harmless = sum(r.get("harmless_candidate_count", 0) for r in rounds_list)
        return {
            "avg_wer": avg_wer,
            "avg_cer": avg_cer,
            "avg_tts_latency_ms": avg_tts_ms,
            "avg_stt_latency_ms": avg_stt_ms,
            "wer_drift_r1_to_rn": drift,
            "critical_or_high_errors": critical,
            "harmless_candidate_diffs": harmless,
        }

    b_sum = summarize(baseline_res["rounds"])
    c_sum = summarize(candidate_res["rounds"])
    base_info = get_model_info(req.baseline_model)
    cand_info = get_model_info(req.candidate_model)

    response = {
        "test_id": test_id,
        "timestamp": timestamp,
        "run_type": "compare",
        "original": req.text.strip(),
        "language": req.language,
        "pace": req.pace,
        "enable_preprocessing": req.enable_preprocessing,
        "rounds_count": req.rounds,
        "baseline": {
            "model": req.baseline_model,
            "model_tier": base_info["tier"],
            "speaker": base_speaker,
            "summary": b_sum,
            **baseline_res,
        },
        "candidate": {
            "model": req.candidate_model,
            "model_tier": cand_info["tier"],
            "speaker": cand_speaker,
            "summary": c_sum,
            **candidate_res,
        },
        "deltas": {
            "wer_delta_candidate_minus_baseline": round(c_sum["avg_wer"] - b_sum["avg_wer"], 3),
            "cer_delta_candidate_minus_baseline": round(c_sum["avg_cer"] - b_sum["avg_cer"], 3),
            "tts_latency_delta_ms": round(c_sum["avg_tts_latency_ms"] - b_sum["avg_tts_latency_ms"], 1),
            "drift_delta": round(c_sum["wer_drift_r1_to_rn"] - b_sum["wer_drift_r1_to_rn"], 3),
        },
        "warnings": (
            _collect_warnings(
                req.candidate_model,
                req.enable_preprocessing,
                req.rounds,
                language=req.language,
                speaker=cand_speaker,
            )
            + (
                [
                    f"Speakers differ between baseline ('{base_speaker}') and candidate ('{cand_speaker}'); differences may reflect voice persona as well as model."
                ]
                if base_speaker != cand_speaker
                else []
            )
        ),
    }

    # Save concise summary to history (keeping both candidate and baseline rounds for exports)
    auth = _resolve_auth_context(request)
    storage_scope = auth["scope"]
    if storage_scope == "reviewer" or _is_demo_mode():
        save_test_run(
            {
                "test_id": test_id,
                "timestamp": timestamp,
                "run_type": "compare",
                "original": req.text.strip(),
                "language": req.language,
                "model": f"{req.baseline_model} vs {req.candidate_model}",
                "model_tier": f"{base_info['tier']} vs {cand_info['tier']}",
                "speaker": f"{base_speaker} / {cand_speaker}",
                "pace": req.pace,
                "enable_preprocessing": req.enable_preprocessing,
                "baseline_summary": b_sum,
                "candidate_summary": c_sum,
                "baseline_rounds": baseline_res["rounds"],
                "deltas": response["deltas"],
                "rounds": candidate_res["rounds"],
                "warnings": response["warnings"],
            },
            scope=storage_scope,
        )
    response["storage_scope"] = storage_scope
    response["access_authenticated"] = auth["access_authenticated"]
    return response


@app.post("/api/bug")
def verify_bug(req: BugCheckRequest, request: Request):
    chosen_speaker = req.speaker or get_default_speaker(req.model, req.language)
    test_id = str(uuid.uuid4())
    timestamp = utc_now_iso()
    cache_payload = {
        "text": req.text.strip(),
        "language": req.language,
        "model": req.model,
        "speaker": chosen_speaker,
        "pace": req.pace,
        "enable_preprocessing": req.enable_preprocessing,
        "runs": req.runs,
    }
    cache_key = make_cache_key("bug", cache_payload)

    auth = _resolve_auth_context(request)
    storage_scope = auth["scope"]
    if req.use_cache:
        cached = get_cached(cache_key)
        if cached:
            result = {
                **cached,
                "test_id": test_id,
                "timestamp": timestamp,
                "run_type": "bug_check",
                "storage_scope": storage_scope,
                "access_authenticated": auth["access_authenticated"],
                "cached": True,
            }
            if storage_scope == "reviewer" or _is_demo_mode():
                save_test_run(result, scope=storage_scope)
            return result

    enforce_rate_limit(request)

    runs_out = []
    error_buckets: Dict[Any, List[Dict[str, Any]]] = defaultdict(list)

    try:
        for idx in range(1, req.runs + 1):
            tts = run_tts(
                text=req.text.strip(),
                language_code=req.language,
                model=req.model,
                speaker=chosen_speaker,
                pace=req.pace,
                enable_preprocessing=req.enable_preprocessing,
            )
            stt = run_stt(
                audio_base64=tts["audio_base64"],
                language_code=req.language,
                mode="codemix",
            )
            heard = stt["transcript"].strip()
            metrics = compute_metrics_and_diff(req.text, heard, stt["words"])
            audio_meta = inspect_wav_metadata(tts["audio_base64"])

            seen_in_run = set()
            for err in metrics["errors"]:
                sig = (err["type"], err["expected"], err["heard"])
                if sig not in seen_in_run:
                    seen_in_run.add(sig)
                    error_buckets[sig].append(err)

            runs_out.append(
                {
                    "run": idx,
                    "heard": heard,
                    "audio": tts["audio_base64"],
                    "audio_metadata": audio_meta,
                    "latency_ms": tts["latency_ms"],
                    "stt_latency_ms": stt["latency_ms"],
                    "tts_request_id": tts["request_id"],
                    "stt_request_id": stt["request_id"],
                    "words": stt["words"],
                    **metrics,
                }
            )
    except Exception as e:
        logger.error("Bug check failed test_id=%s: %s", test_id, format_redacted_exception(e))
        raise HTTPException(
            status_code=502,
            detail=f"Sarvam API error (test_id={test_id}): {sanitize_error_message(e)}",
        )

    threshold = 2 if req.runs >= 2 else 1
    bugs = []
    for (err_type, expected, heard), errs in error_buckets.items():
        count = len(errs)
        first_err = errs[0]
        first_ts = next((e["at_seconds"] for e in errs if e["at_seconds"] is not None), None)
        bugs.append(
            {
                "type": err_type,
                "expected": expected,
                "heard": heard,
                "category": first_err.get("category"),
                "category_label": first_err.get("category_label"),
                "severity": first_err.get("severity"),
                "is_harmless_candidate": first_err.get("is_harmless_candidate", False),
                "explanation": first_err.get("explanation", ""),
                "count": count,
                "total_runs": req.runs,
                "consistency": f"{count}/{req.runs}",
                "voice_suspect": count >= threshold and not first_err.get("is_harmless_candidate", False),
                "at_seconds": first_ts,
            }
        )

    bugs.sort(key=lambda b: b["count"], reverse=True)
    voice_suspect = any(b["voice_suspect"] for b in bugs)
    report = build_bug_markdown(req, test_id, timestamp, chosen_speaker, runs_out, bugs, voice_suspect)
    model_info = get_model_info(req.model)

    core_result = {
        "original": req.text.strip(),
        "case_id": req.case_id,
        "model": req.model,
        "model_tier": model_info["tier"],
        "speaker": chosen_speaker,
        "language": req.language,
        "pace": req.pace,
        "enable_preprocessing": req.enable_preprocessing,
        "voice_suspect": voice_suspect,
        "bugs": bugs,
        "report": report,
        "runs": runs_out,
        "warnings": _collect_warnings(req.model, req.enable_preprocessing, req.runs),
    }
    set_cached(cache_key, core_result)

    full_result = {
        "test_id": test_id,
        "timestamp": timestamp,
        "run_type": "bug_check",
        "storage_scope": storage_scope,
        "access_authenticated": auth["access_authenticated"],
        **core_result,
        "cached": False,
    }
    if storage_scope == "reviewer" or _is_demo_mode():
        save_test_run(full_result, scope=storage_scope)
    return full_result


@app.post("/api/baseline")
async def human_baseline(
    request: Request,
    text: str = Form(..., max_length=500),
    language: str = Form("en-IN"),
    case_id: Optional[str] = Form(None, max_length=80),
    save: bool = Form(False),
    audio: UploadFile = File(...),
):
    if language not in SUPPORTED_LANGUAGES:
        raise HTTPException(status_code=400, detail=f"Unsupported language: {language}")
    if not text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    suffix = Path(audio.filename or "baseline.wav").suffix.lower() or ".wav"
    if suffix not in ALLOWED_AUDIO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported audio format '{suffix}'. Allowed: {', '.join(sorted(ALLOWED_AUDIO_EXTENSIONS))}",
        )

    if save:
        require_reviewer_access(request)
    enforce_rate_limit(request)
    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1)
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds 10 MB limit.")

    try:
        stt = run_stt_bytes(
            audio_bytes=audio_bytes,
            suffix=suffix,
            language_code=language,
            mode="codemix",
        )
    except Exception as e:
        logger.error("Human baseline STT failed: %s", format_redacted_exception(e))
        raise HTTPException(status_code=502, detail=f"Sarvam STT error: {sanitize_error_message(e)}")

    heard = stt["transcript"].strip()
    metrics = compute_metrics_and_diff(text, heard, stt["words"])

    record = {
        "case_id": case_id,
        "timestamp": utc_now_iso(),
        "text": text.strip(),
        "language": language,
        "heard": heard,
        "stt_latency_ms": stt["latency_ms"],
        "stt_request_id": stt["request_id"],
        "audio_bytes": len(audio_bytes),
        **metrics,
    }

    if save:
        with _baselines_lock:
            existing = json.loads(BASELINES_FILE.read_text(encoding="utf-8")) if BASELINES_FILE.exists() else []
            existing = [item for item in existing if not (case_id and item.get("case_id") == case_id)]
            existing.append(record)
            BASELINES_FILE.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=str(BASELINES_FILE.parent),
                prefix=f".{BASELINES_FILE.name}.",
                suffix=".tmp",
                delete=False,
            ) as tmp:
                tmp.write(json.dumps(existing, indent=2, ensure_ascii=False))
                tmp_path = Path(tmp.name)
            os.replace(tmp_path, BASELINES_FILE)

    return record


@app.get("/api/baselines")
def list_baselines():
    with _baselines_lock:
        data = json.loads(BASELINES_FILE.read_text(encoding="utf-8")) if BASELINES_FILE.exists() else []
    return {"baselines": data}


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest, request: Request):
    cache_payload: Dict[str, Any] = {
        "original": req.original.strip(),
        "heard": req.heard,
    }
    if req.language:
        cache_payload["language"] = req.language
    cache_key = make_cache_key("analyze", cache_payload)
    if req.use_cache:
        cached = get_cached(cache_key)
        if cached:
            return {**cached, "cached": True}

    enforce_rate_limit(request)
    try:
        meta = analyze_drift_with_meta(req.original, req.heard, language=req.language)
    except Exception as e:
        logger.error("Sarvam 105B analyze failed: %s", format_redacted_exception(e))
        raise HTTPException(status_code=502, detail=f"Sarvam 105B error: {sanitize_error_message(e)}")

    result = {
        "text": meta["text"],
        "model": meta["model"],
        "latency_ms": meta["latency_ms"],
        "request_id": meta["request_id"],
    }
    set_cached(cache_key, result)
    return {**result, "cached": False}


@app.post("/api/prism")
def prism_gate(req: PrismRequest, request: Request):
    clean_original = req.original.strip()
    if not clean_original:
        raise HTTPException(status_code=400, detail="Original text cannot be empty.")

    cache_key = make_cache_key(
        "prism",
        {
            "original": clean_original,
            "heard": req.heard,
            "language": req.language,
            "model": "sarvam-prism",
            "v": 2,
        },
    )
    if req.use_cache:
        cached = get_cached(cache_key)
        if cached:
            return {**cached, "cached": True}

    enforce_rate_limit(request)
    try:
        result = run_prism_gate(
            original=clean_original,
            heard_rounds=req.heard,
            language=req.language,
        )
    except Exception as e:
        logger.error("Sarvam Prism failed: %s", format_redacted_exception(e))
        raise HTTPException(status_code=502, detail=f"Sarvam Prism error: {sanitize_error_message(e)}")

    set_cached(cache_key, result)
    return {**result, "cached": False}

@app.post("/api/translate")
def translate_text(req: TranslateRequest, request: Request):
    clean_text = req.text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    cache_key = make_cache_key(
        "translate",
        {
            "text": clean_text,
            "source": req.source_language_code,
            "target": req.target_language_code,
            "mode": req.mode,
            "output_script": req.output_script,
        },
    )
    if req.use_cache:
        cached = get_cached(cache_key)
        if cached:
            return {**cached, "cached": True}

    enforce_rate_limit(request)
    try:
        result = run_translate(
            text=clean_text,
            target_language_code=req.target_language_code,
            source_language_code=req.source_language_code,
            mode=req.mode,
            output_script=req.output_script,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error("Mayura Translate failed: %s", format_redacted_exception(e))
        raise HTTPException(status_code=502, detail=f"Mayura Translate error: {sanitize_error_message(e)}")

    set_cached(cache_key, result)
    return {**result, "cached": False}


def _truncate_tts_preview(text: str, limit: int = 500) -> str:
    clean = " ".join(text.split())
    if len(clean) <= limit:
        return clean
    cut = clean[:limit].rsplit(" ", 1)[0]
    return (cut or clean[:limit]).strip()


@app.post("/api/dictate-compare")
def dictate_compare(req: DictateCompareRequest, request: Request):
    clean_text = req.text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    chosen_speaker = req.speaker or get_default_speaker(req.model, req.language)
    test_id = str(uuid.uuid4())
    timestamp = utc_now_iso()
    compare_key = make_cache_key(
        "dictate_compare",
        {
            "text": clean_text,
            "language": req.language,
            "model": req.model,
            "speaker": chosen_speaker,
            "pace": req.pace,
            "enable_preprocessing": req.enable_preprocessing,
            "vocabulary": req.vocabulary,
            "v": 1,
        },
    )
    if req.use_cache:
        cached = get_cached(compare_key)
        if cached:
            return {**cached, "test_id": test_id, "timestamp": timestamp, "cached": True}

    enforce_rate_limit(request)

    tts_key = make_cache_key(
        "tts",
        {
            "text": clean_text,
            "language": req.language,
            "model": req.model,
            "speaker": chosen_speaker,
            "pace": req.pace,
            "enable_preprocessing": req.enable_preprocessing,
            "v": 1,
        },
    )
    try:
        tts_cached = get_cached(tts_key) if req.use_cache else None
        if tts_cached:
            tts = {**tts_cached, "cached": True}
        else:
            tts = run_tts(
                text=clean_text,
                language_code=req.language,
                model=req.model,
                speaker=chosen_speaker,
                pace=req.pace,
                enable_preprocessing=req.enable_preprocessing,
            )
            set_cached(tts_key, tts)
            tts["cached"] = False

        audio_bytes = base64.b64decode(tts["audio_base64"])
        audio_meta = inspect_wav_metadata(tts["audio_base64"])

        saaras = run_stt_bytes(
            audio_bytes=audio_bytes,
            suffix=".wav",
            language_code=req.language,
            mode="codemix",
        )
        dictate = run_dictate_stt(
            audio_bytes=audio_bytes,
            language_code=req.language,
            vocabulary=req.vocabulary,
            mode="codemix",
            suffix=".wav",
        )
    except Exception as e:
        logger.error("Dictate A/B failed test_id=%s: %s", test_id, format_redacted_exception(e))
        raise HTTPException(
            status_code=502,
            detail=f"Sarvam Dictate A/B error (test_id={test_id}): {sanitize_error_message(e)}",
        )

    saaras_heard = saaras["transcript"].strip()
    dictate_text = (dictate["text"] or dictate["transcript"]).strip()
    saaras_metrics = compute_metrics_and_diff(clean_text, saaras_heard, saaras["words"])
    dictate_metrics = compute_metrics_and_diff(clean_text, dictate_text, [])

    saaras_tuple = (
        saaras_metrics["wer"],
        saaras_metrics["cer"],
        saaras_metrics["critical_or_high_count"],
    )
    dictate_tuple = (
        dictate_metrics["wer"],
        dictate_metrics["cer"],
        dictate_metrics["critical_or_high_count"],
    )
    if dictate_tuple < saaras_tuple:
        winner = "dictate"
        winner_reason = (
            f"Sarvam Dictate scored lower WER/CER/critical errors "
            f"({dictate_metrics['wer']:.3f}/{dictate_metrics['cer']:.3f}/{dictate_metrics['critical_or_high_count']}) "
            f"vs Saaras v4 ({saaras_metrics['wer']:.3f}/{saaras_metrics['cer']:.3f}/{saaras_metrics['critical_or_high_count']})."
        )
    elif saaras_tuple < dictate_tuple:
        winner = "saaras"
        winner_reason = (
            f"Saaras v4 scored lower WER/CER/critical errors "
            f"({saaras_metrics['wer']:.3f}/{saaras_metrics['cer']:.3f}/{saaras_metrics['critical_or_high_count']}) "
            f"vs Sarvam Dictate ({dictate_metrics['wer']:.3f}/{dictate_metrics['cer']:.3f}/{dictate_metrics['critical_or_high_count']})."
        )
    else:
        winner = "tie"
        winner_reason = (
            f"Tied on WER ({saaras_metrics['wer']:.3f}), CER ({saaras_metrics['cer']:.3f}), "
            f"and critical/high errors ({saaras_metrics['critical_or_high_count']})."
        )

    core_result = {
        "original": clean_text,
        "language": req.language,
        "model": req.model,
        "speaker": chosen_speaker,
        "pace": req.pace,
        "enable_preprocessing": req.enable_preprocessing,
        "vocabulary": req.vocabulary,
        "audio": tts["audio_base64"],
        "audio_metadata": audio_meta,
        "tts_latency_ms": tts["latency_ms"],
        "tts_request_id": tts.get("request_id"),
        "tts_cached": tts.get("cached", False),
        "saaras": {
            "model": saaras["stt_model"],
            "heard": saaras_heard,
            "latency_ms": saaras["latency_ms"],
            "request_id": saaras.get("request_id"),
            **saaras_metrics,
        },
        "dictate": {
            "model": dictate["stt_model"],
            "heard": dictate_text,
            "raw_transcript": dictate["transcript"].strip(),
            "corrections": dictate["corrections"],
            "degraded": dictate["degraded"],
            "vocabulary_used": dictate["vocabulary_used"],
            "latency_ms": dictate["latency_ms"],
            "request_id": dictate.get("request_id"),
            "usage": dictate.get("usage", {}),
            **dictate_metrics,
        },
        "winner": winner,
        "winner_reason": winner_reason,
        "warnings": _collect_warnings(
            req.model, req.enable_preprocessing, 1, language=req.language, speaker=chosen_speaker
        ),
    }
    set_cached(compare_key, core_result)
    return {**core_result, "test_id": test_id, "timestamp": timestamp, "cached": False}


@app.post("/api/doc-extract")
async def doc_extract(
    request: Request,
    file: UploadFile = File(...),
    language: str = Form("en-IN"),
    use_cache: bool = Form(True),
):
    if language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported language '{language}'. Allowed: {', '.join(SUPPORTED_LANGUAGES)}",
        )

    safe_name = Path(file.filename or "document.pdf").name
    suffix = Path(safe_name).suffix.lower()
    if suffix not in ALLOWED_DOC_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported document format '{suffix or 'unknown'}'. Allowed: {', '.join(sorted(ALLOWED_DOC_EXTENSIONS))}",
        )

    uploaded_mime = (file.content_type or "").split(";", 1)[0].strip().lower()
    if uploaded_mime and uploaded_mime not in ALLOWED_DOC_MIMES and uploaded_mime != "application/octet-stream":
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported content type '{uploaded_mime}'. Allowed: PDF, PNG, JPEG.",
        )
    content_type = (
        "image/jpeg" if uploaded_mime == "image/jpg" else uploaded_mime
    ) if uploaded_mime in ALLOWED_DOC_MIMES else ALLOWED_DOC_MIME_BY_EXT[suffix]

    file_bytes = await file.read(MAX_DOC_BYTES + 1)
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded document is empty.")
    if len(file_bytes) > MAX_DOC_BYTES:
        raise HTTPException(status_code=413, detail="Document exceeds 5 MB limit.")

    expected_magic = DOC_MAGIC_PREFIXES[suffix]
    if not file_bytes.startswith(expected_magic):
        raise HTTPException(
            status_code=400,
            detail=f"File content does not match declared '{suffix}' format.",
        )

    file_sha256 = hashlib.sha256(file_bytes).hexdigest()
    cache_key = make_cache_key(
        "doc_extract",
        {"sha256": file_sha256, "language": language, "model": "sarvam-vision-v1", "v": 1},
    )
    if use_cache:
        cached = get_cached(cache_key)
        if cached:
            return {**cached, "filename": safe_name, "cached": True}

    enforce_rate_limit(request)
    try:
        parsed = run_doc_ai_parse(
            file_bytes=file_bytes,
            filename=safe_name,
            content_type=content_type,
            language=language,
        )
    except TimeoutError as e:
        logger.error("Document AI timed out: %s", format_redacted_exception(e))
        raise HTTPException(status_code=504, detail=sanitize_error_message(e))
    except Exception as e:
        logger.error("Document AI parse failed: %s", format_redacted_exception(e))
        raise HTTPException(
            status_code=502,
            detail=f"Sarvam Document AI error: {sanitize_error_message(e)}",
        )

    full_text = unescape_doc_markdown(parsed["full_text"].strip())
    preview_text = _truncate_tts_preview(full_text, limit=500)
    result = {
        "job_id": parsed["job_id"],
        "status": parsed["status"],
        "model": parsed["model"],
        "language": language,
        "filename": safe_name,
        "content_type": content_type,
        "byte_size": len(file_bytes),
        "page_count": parsed["page_count"],
        "block_count": parsed["block_count"],
        "full_text": full_text,
        "preview_text": preview_text,
        "truncated": len(full_text) > 500,
        "download_url": parsed.get("download_url"),
        "latency_ms": parsed["latency_ms"],
    }
    set_cached(cache_key, result)
    return {**result, "cached": False}


# --- PUBLIC DEMO ENDPOINTS (strictly isolated demo storage; never accesses reviewer data) ---

@app.get("/api/demo/history")
def get_demo_history(
    limit: int = Query(50, ge=1, le=200),
    run_type: Optional[str] = None,
    auth: Dict[str, Any] = Depends(require_demo_access),
):
    return {
        "items": list_test_runs(limit=limit, run_type=run_type, scope="demo"),
        "storage_scope": "demo",
        "auth_mode": auth["auth_mode"],
        "access_authenticated": False,
        "unverified_notice": "PUBLIC DEMO — UNVERIFIED DATA. Never contains protected reviewer records.",
    }


@app.get("/api/demo/history/{test_id}")
def get_demo_history_item(
    test_id: str,
    auth: Dict[str, Any] = Depends(require_demo_access),
):
    item = get_test_run(test_id, scope="demo")
    if not item:
        raise HTTPException(status_code=404, detail=f"Demo test run '{test_id}' not found.")
    evals = list_evaluations(test_id=test_id, scope="demo")
    return {
        "item": item,
        "human_evaluations": evals,
        "storage_scope": "demo",
        "auth_mode": auth["auth_mode"],
        "access_authenticated": False,
    }


@app.get("/api/demo/evaluations")
def get_demo_evaluations(
    test_id: Optional[str] = None,
    auth: Dict[str, Any] = Depends(require_demo_access),
):
    return {
        "evaluations": list_evaluations(test_id=test_id, scope="demo"),
        "storage_scope": "demo",
        "auth_mode": auth["auth_mode"],
        "access_authenticated": False,
    }


@app.post("/api/demo/evaluations")
def create_demo_evaluation(
    req: HumanEvaluationRequest,
    request: Request,
    auth: Dict[str, Any] = Depends(require_demo_access),
):
    enforce_rate_limit(request)
    if not get_test_run(req.test_id, scope="demo"):
        raise HTTPException(status_code=404, detail=f"Demo test_id '{req.test_id}' not found in demo history.")
    payload = req.model_dump()
    payload.update(
        {
            "auth_mode": "public_demo",
            "access_authenticated": False,
            "reviewer_identity_verified": False,
            "reviewer_verified": False,
            "source": "public_demo_unverified",
        }
    )
    return save_evaluation(payload, scope="demo")


@app.get("/api/demo/export/{test_id}")
def export_demo_test_run(
    test_id: str,
    format: Literal["json", "csv", "markdown"] = "json",
    auth: Dict[str, Any] = Depends(require_demo_access),
):
    run = get_test_run(test_id, scope="demo")
    if not run:
        raise HTTPException(status_code=404, detail=f"Demo test run '{test_id}' not found.")
    evals = list_evaluations(test_id=test_id, scope="demo")
    if format == "json":
        return {
            "exported_at": utc_now_iso(),
            "storage_scope": "demo",
            "auth_mode": auth["auth_mode"],
            "access_authenticated": False,
            "unverified_export": True,
            "notice": "UNVERIFIED PUBLIC DEMO EXPORT — Not an authenticated reviewer submission.",
            "test_run": run,
            "human_evaluations": evals,
        }
    if format == "csv":
        csv_text = test_run_to_csv(run, evals, scope="demo")
        return PlainTextResponse(
            content=csv_text,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="echobreak-demo-{test_id}.csv"'},
        )
    md_text = test_run_to_markdown(run, evals, scope="demo")
    return PlainTextResponse(
        content=md_text,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="echobreak-demo-{test_id}.md"'},
    )


# --- PROTECTED REVIEWER ENDPOINTS (always require valid ADMIN_API_TOKEN) ---

@app.get("/api/history")
def get_history(
    limit: int = Query(50, ge=1, le=200),
    run_type: Optional[str] = None,
    auth: Dict[str, Any] = Depends(require_reviewer_access),
):
    return {
        "items": list_test_runs(limit=limit, run_type=run_type, scope="reviewer"),
        "storage_scope": "reviewer",
        "auth_mode": auth["auth_mode"],
        "access_authenticated": True,
        "reviewer_identity_verified": False,
    }


@app.get("/api/history/{test_id}")
def get_history_item(
    test_id: str,
    auth: Dict[str, Any] = Depends(require_reviewer_access),
):
    item = get_test_run(test_id, scope="reviewer")
    if not item:
        raise HTTPException(status_code=404, detail=f"Test run '{test_id}' not found.")
    evals = list_evaluations(test_id=test_id, scope="reviewer")
    return {
        "item": item,
        "human_evaluations": evals,
        "storage_scope": "reviewer",
        "auth_mode": auth["auth_mode"],
        "access_authenticated": True,
        "reviewer_identity_verified": False,
    }


@app.delete("/api/history/{test_id}")
def delete_history_item(
    test_id: str,
    auth: Dict[str, Any] = Depends(require_reviewer_access),
):
    deleted = delete_test_run(test_id, scope="reviewer")
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Test run '{test_id}' not found.")
    return {
        "deleted": True,
        "test_id": test_id,
        "storage_scope": "reviewer",
        "auth_mode": auth["auth_mode"],
        "access_authenticated": True,
    }


@app.get("/api/evaluations")
def get_evaluations(
    test_id: Optional[str] = None,
    auth: Dict[str, Any] = Depends(require_reviewer_access),
):
    return {
        "evaluations": list_evaluations(test_id=test_id, scope="reviewer"),
        "storage_scope": "reviewer",
        "auth_mode": auth["auth_mode"],
        "access_authenticated": True,
        "reviewer_identity_verified": False,
    }


@app.post("/api/evaluations")
def create_evaluation(
    req: HumanEvaluationRequest,
    auth: Dict[str, Any] = Depends(require_reviewer_access),
):
    if not get_test_run(req.test_id, scope="reviewer"):
        raise HTTPException(status_code=404, detail=f"Referenced test_id '{req.test_id}' not found in reviewer history.")
    payload = req.model_dump()
    payload.update(
        {
            "auth_mode": "shared_admin_token",
            "access_authenticated": True,
            "reviewer_identity_verified": False,
            "reviewer_verified": False,
            "source": "authenticated_shared_token",
        }
    )
    return save_evaluation(payload, scope="reviewer")


@app.get("/api/export/{test_id}")
def export_test_run(
    test_id: str,
    format: Literal["json", "csv", "markdown"] = "json",
    auth: Dict[str, Any] = Depends(require_reviewer_access),
):
    run = get_test_run(test_id, scope="reviewer")
    if not run:
        raise HTTPException(status_code=404, detail=f"Test run '{test_id}' not found.")
    evals = list_evaluations(test_id=test_id, scope="reviewer")

    if format == "json":
        return {
            "exported_at": utc_now_iso(),
            "storage_scope": "reviewer",
            "auth_mode": auth["auth_mode"],
            "access_authenticated": True,
            "reviewer_identity_verified": False,
            "reviewer_verified": False,
            "test_run": run,
            "human_evaluations": evals,
            "limitations": [
                "Automated WER/CER may be inflated by harmless transliteration or currency word expansion.",
                "Shared admin token proves secret possession only; individual reviewer identity is not independently verified.",
                "Beta/preview model testing is BLOCKED unless PREVIEW_TTS_MODEL is explicitly configured.",
            ],
        }
    if format == "csv":
        csv_text = test_run_to_csv(run, evals, scope="reviewer")
        return PlainTextResponse(
            content=csv_text,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="echobreak-reviewer-{test_id}.csv"'},
        )
    md_text = test_run_to_markdown(run, evals, scope="reviewer")
    return PlainTextResponse(
        content=md_text,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="echobreak-reviewer-{test_id}.md"'},
    )
