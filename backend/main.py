import json
import unicodedata
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from jiwer import cer, wer
from pydantic import BaseModel, Field

from cache_store import SlidingWindowRateLimiter, get_cached, make_cache_key, set_cached
from sarvam_adapter import (
    DEFAULT_TTS_MODEL,
    SPEAKER_CATALOG,
    analyze_drift, run_translate,
    get_available_models,
    get_default_speaker,
    run_stt,
    run_stt_bytes,
    run_tts,
)

BASE_DIR = Path(__file__).parent
CASES_FILE = BASE_DIR / "test_cases.json"
BASELINES_FILE = BASE_DIR / "baselines.json"
MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB cap for human baseline uploads

app = FastAPI(title="EchoBreak API", version="0.2.0")
rate_limiter = SlidingWindowRateLimiter(max_requests=25, window_seconds=60)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Lock down to your Vercel URL in Milestone 6
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TelephoneRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    language: str = "en-IN"
    model: str = DEFAULT_TTS_MODEL
    speaker: Optional[str] = None
    pace: float = Field(1.0, ge=0.5, le=2.0)
    enable_preprocessing: bool = True
    rounds: int = Field(3, ge=1, le=5)
    use_cache: bool = True


class BugCheckRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    language: str = "en-IN"
    model: str = DEFAULT_TTS_MODEL
    speaker: Optional[str] = None
    pace: float = Field(1.0, ge=0.5, le=2.0)
    enable_preprocessing: bool = True
    runs: int = Field(3, ge=1, le=5)
    use_cache: bool = True


class AnalyzeRequest(BaseModel):
    original: str
    heard: List[str]
    use_cache: bool = True


def enforce_rate_limit(request: Request) -> None:
    client_ip = request.client.host if request.client else "unknown"
    if not rate_limiter.check(client_ip):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded (25 uncached requests/min). Wait a moment or enable cache.",
        )


def normalize_for_metrics(text: str) -> str:
    # Strip Unicode punctuation (P*) while preserving Indic vowel signs/matras (Mn/Mc)
    cleaned = "".join(
        " " if unicodedata.category(ch).startswith("P") else ch
        for ch in text.lower()
    )
    return " ".join(cleaned.split())


def compute_metrics_and_diff(
    expected: str, heard: str, words_meta: List[Dict[str, Any]]
) -> Dict[str, Any]:
    ref = normalize_for_metrics(expected)
    hyp = normalize_for_metrics(heard)

    score_wer = round(wer(ref or " ", hyp or " "), 3)
    score_cer = round(cer(ref or " ", hyp or " "), 3)

    exp_tokens = ref.split()
    hrd_tokens = hyp.split()

    skipped, changed, extra, errors = [], [], [], []
    matcher = SequenceMatcher(None, exp_tokens, hrd_tokens)

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        if j1 < len(words_meta):
            at_sec = words_meta[j1]["start"]
        elif words_meta:
            at_sec = words_meta[-1]["end"]
        else:
            at_sec = None

        if tag == "delete":
            seg = " ".join(exp_tokens[i1:i2])
            skipped.append(seg)
            errors.append({"type": "skipped", "expected": seg, "heard": "", "at_seconds": at_sec})
        elif tag == "replace":
            exp_seg = " ".join(exp_tokens[i1:i2])
            hrd_seg = " ".join(hrd_tokens[j1:j2])
            changed.append(f"{exp_seg} -> {hrd_seg}")
            errors.append({"type": "changed", "expected": exp_seg, "heard": hrd_seg, "at_seconds": at_sec})
        elif tag == "insert":
            seg = " ".join(hrd_tokens[j1:j2])
            extra.append(seg)
            errors.append({"type": "extra", "expected": "", "heard": seg, "at_seconds": at_sec})

    return {
        "wer": score_wer,
        "cer": score_cer,
        "skipped": skipped,
        "changed": changed,
        "extra": extra,
        "errors": errors,
    }


def build_bug_markdown(
    req: BugCheckRequest,
    speaker: str,
    runs: List[Dict[str, Any]],
    bugs: List[Dict[str, Any]],
    voice_suspect: bool,
) -> str:
    req_ids = [r["tts_request_id"] for r in runs if r.get("tts_request_id")]
    avg_latency = round(sum(r["latency_ms"] for r in runs) / max(len(runs), 1), 1)
    avg_wer = round(sum(r["wer"] for r in runs) / max(len(runs), 1), 3)

    lines = [
        "### EchoBreak Voice Bug Report",
        f"- **Status:** {'voice_suspect (verify by listening + human baseline)' if voice_suspect else 'no consistent failure'}",
        f"- **Model:** `{req.model}` | **Speaker:** `{speaker}` | **Language:** `{req.language}`",
        f"- **Params:** `pace={req.pace}`, `enable_preprocessing={req.enable_preprocessing}`, `speech_sample_rate=16000`",
        f"- **Avg TTS Latency:** {avg_latency} ms | **Avg WER:** {avg_wer}",
        f"- **Sarvam Request IDs:** {', '.join(f'`{rid}`' for rid in req_ids) if req_ids else 'N/A'}",
        "",
        f"**Input Text:**\n> {req.text}",
        "",
        "**Runs Summary:**",
    ]
    for r in runs:
        lines.append(
            f"- Run {r['run']}: WER `{r['wer']}` | Latency `{r['latency_ms']} ms` | Heard: `{r['heard']}`"
        )

    lines.append("")
    lines.append("**Suspected Failures (Recurring Across Runs):**")
    if not bugs:
        lines.append("- None detected.")
    else:
        for b in bugs:
            ts = f"{b['at_seconds']}s" if b["at_seconds"] is not None else "n/a"
            lines.append(
                f"- [{b['consistency']}] **{b['type']}**: expected `{b['expected']}` -> heard `{b['heard']}` (at `{ts}`)"
            )
    return "\n".join(lines)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "version": "0.2.0",
        "default_tts_model": DEFAULT_TTS_MODEL,
        "models": get_available_models(),
    }


@app.get("/api/cases")
def list_cases():
    cases = json.loads(CASES_FILE.read_text(encoding="utf-8")) if CASES_FILE.exists() else []
    return {
        "cases": cases,
        "models": get_available_models(),
        "speakers": SPEAKER_CATALOG,
    }


@app.post("/api/telephone")
def telephone_loop(req: TelephoneRequest, request: Request):
    chosen_speaker = req.speaker or get_default_speaker(req.model, req.language)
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

    if req.use_cache:
        cached = get_cached(cache_key)
        if cached:
            return {**cached, "cached": True}

    enforce_rate_limit(request)

    current_text = req.text.strip()
    round_results = []

    try:
        for r in range(1, req.rounds + 1):
            tts = run_tts(
                text=current_text,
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

            round_results.append(
                {
                    "round": r,
                    "input": current_text,
                    "heard": heard,
                    "audio": tts["audio_base64"],
                    "model": tts["model"],
                    "speaker": tts["speaker"],
                    "tts_request_id": tts["request_id"],
                    "stt_request_id": stt["request_id"],
                    "latency_ms": tts["latency_ms"],
                    "stt_latency_ms": stt["latency_ms"],
                    **metrics,
                }
            )
            current_text = heard or current_text
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sarvam API error: {e}")

    result = {"original": req.text.strip(), "rounds": round_results}
    set_cached(cache_key, result)
    return {**result, "cached": False}


@app.post("/api/bug")
def verify_bug(req: BugCheckRequest, request: Request):
    chosen_speaker = req.speaker or get_default_speaker(req.model, req.language)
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

    if req.use_cache:
        cached = get_cached(cache_key)
        if cached:
            return {**cached, "cached": True}

    enforce_rate_limit(request)

    runs_out = []
    error_buckets: Dict[Any, List[Optional[float]]] = defaultdict(list)

    try:
        # Execute N independent passes to detect deterministic vs flaky failures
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

            seen_in_run = set()
            for err in metrics["errors"]:
                sig = (err["type"], err["expected"], err["heard"])
                if sig not in seen_in_run:
                    seen_in_run.add(sig)
                    error_buckets[sig].append(err["at_seconds"])

            runs_out.append(
                {
                    "run": idx,
                    "heard": heard,
                    "audio": tts["audio_base64"],
                    "latency_ms": tts["latency_ms"],
                    "stt_latency_ms": stt["latency_ms"],
                    "tts_request_id": tts["request_id"],
                    **metrics,
                }
            )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sarvam API error: {e}")

    threshold = 2 if req.runs >= 2 else 1
    bugs = []
    for (err_type, expected, heard), timestamps in error_buckets.items():
        count = len(timestamps)
        first_ts = next((t for t in timestamps if t is not None), None)
        bugs.append(
            {
                "type": err_type,
                "expected": expected,
                "heard": heard,
                "count": count,
                "total_runs": req.runs,
                "consistency": f"{count}/{req.runs}",
                "voice_suspect": count >= threshold,
                "at_seconds": first_ts,
            }
        )

    bugs.sort(key=lambda b: b["count"], reverse=True)
    voice_suspect = any(b["voice_suspect"] for b in bugs)
    report = build_bug_markdown(req, chosen_speaker, runs_out, bugs, voice_suspect)

    result = {
        "original": req.text.strip(),
        "model": req.model,
        "speaker": chosen_speaker,
        "language": req.language,
        "pace": req.pace,
        "enable_preprocessing": req.enable_preprocessing,
        "voice_suspect": voice_suspect,
        "bugs": bugs,
        "report": report,
        "runs": runs_out,
    }
    set_cached(cache_key, result)
    return {**result, "cached": False}


@app.post("/api/baseline")
async def human_baseline(
    request: Request,
    text: str = Form(...),
    language: str = Form("en-IN"),
    case_id: Optional[str] = Form(None),
    save: bool = Form(False),
    audio: UploadFile = File(...),
):
    enforce_rate_limit(request)
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds 10 MB limit.")

    suffix = Path(audio.filename or "baseline.wav").suffix or ".wav"
    try:
        stt = run_stt_bytes(
            audio_bytes=audio_bytes,
            suffix=suffix,
            language_code=language,
            mode="codemix",
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sarvam STT error: {e}")

    heard = stt["transcript"].strip()
    metrics = compute_metrics_and_diff(text, heard, stt["words"])

    record = {
        "case_id": case_id,
        "text": text.strip(),
        "language": language,
        "heard": heard,
        "stt_latency_ms": stt["latency_ms"],
        "stt_request_id": stt["request_id"],
        **metrics,
    }

    if save:
        existing = json.loads(BASELINES_FILE.read_text(encoding="utf-8")) if BASELINES_FILE.exists() else []
        existing = [item for item in existing if not (case_id and item.get("case_id") == case_id)]
        existing.append(record)
        BASELINES_FILE.write_text(json.dumps(existing, indent=2, ensure_ascii=False), encoding="utf-8")

    return record


@app.get("/api/baselines")
def list_baselines():
    data = json.loads(BASELINES_FILE.read_text(encoding="utf-8")) if BASELINES_FILE.exists() else []
    return {"baselines": data}


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest, request: Request):
    cache_key = make_cache_key("analyze", {"original": req.original.strip(), "heard": req.heard})
    if req.use_cache:
        cached = get_cached(cache_key)
        if cached:
            return {**cached, "cached": True}

    enforce_rate_limit(request)
    try:
        text = analyze_drift(req.original, req.heard)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sarvam 105B error: {e}")

    result = {"text": text}
    set_cached(cache_key, result)
    return {**result, "cached": False}

class TranslateRequest(BaseModel):
    text: str
    target_language_code: str
    source_language_code: str = "auto"
    mode: str = "code-mixed"
    output_script: str | None = None
    use_cache: bool = True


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
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Mayura Translate error: {e}")

    set_cached(cache_key, result)
    return {**result, "cached": False}
