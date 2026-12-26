"""Safe, bounded, credit-protected live validation CLI for Sarvam AI APIs.

Defaults to --dry-run unless --confirm-live AND SARVAM_API_KEY are both present.
Never prints secrets, raw headers, or base64 audio blobs.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

from drift_eval import compute_metrics_and_diff, inspect_wav_metadata
from sarvam_adapter import get_default_speaker, redact_text, sanitize_error_message

load_dotenv()

TTS_TEST_TEXT = "Your PNR 482910 is confirmed for Rs 1450 at 6 PM."
LLM_DIFF_FIXTURE = "Your PNR 482900 is confirmed for Rs 1450 at 6."
TRANSLATE_TEST_TEXT = "Your order 4829 is confirmed for Rs 500."
VALID_CHECKS = ("tts_v4", "tts_v3", "tts_preview", "stt", "translate", "llm", "telephone")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _make_record(
    *,
    check_id: str,
    product: str,
    model_id: str,
    model_tier: str,
    verification_status: str,
    outcome: str,
    attempt: int = 0,
    http_status: Optional[int] = None,
    latency_ms: Optional[float] = None,
    request_id: Optional[str] = None,
    input_chars: Optional[int] = None,
    audio_meta: Optional[Dict[str, Any]] = None,
    temp_file_cleaned: Optional[bool] = None,
    error_type: Optional[str] = None,
    error_message: Optional[str] = None,
) -> Dict[str, Any]:
    am = audio_meta or {}
    return {
        "check_id": check_id,
        "product": product,
        "model_id": model_id,
        "model_tier": model_tier,
        "verification_status": verification_status,
        "attempt": attempt,
        "timestamp_utc": utc_now_iso(),
        "outcome": outcome,
        "http_status": http_status,
        "latency_ms": latency_ms,
        "request_id": request_id,
        "input_chars": input_chars,
        "audio_bytes": am.get("byte_size"),
        "audio_duration_seconds": am.get("duration_seconds"),
        "audio_sample_rate_hz": am.get("sample_rate_hz"),
        "audio_format": am.get("format"),
        "temp_file_cleaned": temp_file_cleaned,
        "error_type": error_type,
        "error_message_sanitized": redact_text(error_message) if error_message else None,
    }


def _is_retryable_status(status_code: Optional[int], exc: Exception) -> bool:
    if status_code in (400, 401, 403, 404, 422):
        return False
    if status_code in (429, 500, 502, 503, 504):
        return True
    name = type(exc).__name__.lower()
    return "timeout" in name or "connection" in name


def _call_with_budget(
    *,
    budget: Dict[str, int],
    max_retries: int,
    fn,
):
    last_exc: Optional[Exception] = None
    for attempt in range(1, max_retries + 2):
        if budget["used"] >= budget["max"]:
            return None, attempt, None, None, RuntimeError("budget_exhausted")
        budget["used"] += 1
        start = time.perf_counter()
        try:
            res = fn()
            latency_ms = round((time.perf_counter() - start) * 1000, 1)
            return res, attempt, latency_ms, 200, None
        except Exception as exc:
            latency_ms = round((time.perf_counter() - start) * 1000, 1)
            status_code = getattr(exc, "status_code", None)
            last_exc = exc
            if attempt <= max_retries and _is_retryable_status(status_code, exc):
                time.sleep(1.0 + random.uniform(0.0, 0.5))
                continue
            return None, attempt, latency_ms, status_code, exc
    return None, max_retries + 1, None, None, last_exc


def run_validation(
    *,
    checks: List[str],
    confirm_live: bool = False,
    max_calls: int = 8,
    rounds: int = 2,
    timeout_s: float = 20.0,
    max_retries: int = 1,
) -> Dict[str, Any]:
    safe_max_calls = max(1, min(max_calls, 12))
    safe_rounds = max(1, min(rounds, 3))
    safe_timeout = max(1.0, min(timeout_s, 30.0))
    safe_retries = max(0, min(max_retries, 1))

    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    preview_model = os.getenv("PREVIEW_TTS_MODEL", "").strip()
    live_enabled = bool(confirm_live and api_key)

    report: Dict[str, Any] = {
        "generated_at_utc": utc_now_iso(),
        "mode": "live" if live_enabled else "dry_run",
        "api_key_configured": bool(api_key),
        "preview_tts_configured": bool(preview_model),
        "config": {
            "checks": checks,
            "max_calls": safe_max_calls,
            "rounds": safe_rounds,
            "timeout_s": safe_timeout,
            "max_retries": safe_retries,
        },
        "calls_used": 0,
        "records": [],
        "telephone_summary": None,
    }

    if not live_enabled:
        reason = (
            "SARVAM_API_KEY is not configured in environment or backend/.env."
            if not api_key
            else "Dry-run mode: pass --confirm-live to execute billable API calls."
        )
        for chk in checks:
            if chk == "tts_preview" and not preview_model:
                report["records"].append(
                    _make_record(
                        check_id="tts_preview",
                        product="Bulbul TTS",
                        model_id="UNSET",
                        model_tier="beta_preview",
                        verification_status="BLOCKED",
                        outcome="blocked",
                        error_message="PREVIEW_TTS_MODEL is not configured in env.",
                    )
                )
            else:
                model_map = {
                    "tts_v4": ("Bulbul TTS", "bulbul:v4-flash", "production"),
                    "tts_v3": ("Bulbul TTS", "bulbul:v3", "production"),
                    "tts_preview": ("Bulbul TTS", preview_model or "UNSET", "beta_preview"),
                    "stt": ("Saaras STT", "saaras:v4", "production"),
                    "translate": ("Mayura Translate", "mayura:v1", "production"),
                    "llm": ("Sarvam 105B", "sarvam-105b", "production"),
                    "telephone": ("Bulbul+Saaras Loop", "bulbul:v4-flash+saaras:v4", "production"),
                }
                prod, mid, tier = model_map[chk]
                report["records"].append(
                    _make_record(
                        check_id=chk,
                        product=prod,
                        model_id=mid,
                        model_tier=tier,
                        verification_status="BLOCKED" if not api_key else "NOT TESTED",
                        outcome="blocked" if not api_key else "dry_run",
                        error_message=reason,
                    )
                )
        return report

    # Live execution (only reached when BOTH confirm_live=True AND SARVAM_API_KEY is set)
    from sarvamai import SarvamAI

    try:
        client = SarvamAI(api_subscription_key=api_key, timeout=safe_timeout)
    except TypeError as exc:
        report["records"].append(
            _make_record(
                check_id="client_init",
                product="SarvamAI SDK",
                model_id="sdk",
                model_tier="unknown",
                verification_status="BLOCKED",
                outcome="blocked",
                error_type=type(exc).__name__,
                error_message="Installed sarvamai SDK rejected explicit timeout parameter; refusing unbounded live calls.",
            )
        )
        return report

    budget = {"used": 0, "max": safe_max_calls}
    saved_v4_audio: Optional[str] = None
    last_stt_transcript: Optional[str] = None

    def _run_tts_check(
        check_id: str,
        model_id: str,
        tier: str,
        input_text: str = TTS_TEST_TEXT,
    ) -> Optional[str]:
        speaker = get_default_speaker(model_id, "en-IN")
        res, attempt, lat, status, exc = _call_with_budget(
            budget=budget,
            max_retries=safe_retries,
            fn=lambda: client.text_to_speech.convert(
                text=input_text,
                language_code="en-IN",
                model=model_id,
                speaker=speaker,
                pace=1.0,
                speech_sample_rate=16000,
                enable_preprocessing=True,
            ),
        )
        if exc:
            report["records"].append(
                _make_record(
                    check_id=check_id,
                    product="Bulbul TTS",
                    model_id=model_id,
                    model_tier=tier,
                    verification_status="BLOCKED" if str(exc) == "budget_exhausted" else "NOT TESTED",
                    outcome="skipped_budget" if str(exc) == "budget_exhausted" else "error",
                    attempt=attempt,
                    http_status=status,
                    latency_ms=lat,
                    input_chars=len(input_text),
                    error_type=type(exc).__name__,
                    error_message=redact_text(str(exc)),
                )
            )
            return None
        audios = getattr(res, "audios", None) or []
        b64 = audios[0] if audios else ""
        meta = inspect_wav_metadata(b64)
        report["records"].append(
            _make_record(
                check_id=check_id,
                product="Bulbul TTS",
                model_id=model_id,
                model_tier=tier,
                verification_status="VERIFIED LIVE" if b64 else "NOT TESTED",
                outcome="ok" if b64 else "error",
                attempt=attempt,
                http_status=200,
                latency_ms=lat,
                request_id=getattr(res, "request_id", None),
                input_chars=len(input_text),
                audio_meta=meta,
            )
        )
        return b64 or None

    def _run_stt_check(check_id: str, b64_audio: str) -> Optional[str]:
        import base64

        meta = inspect_wav_metadata(b64_audio)
        if (
            meta.get("format") != "wav"
            or meta.get("duration_seconds") is None
            or meta["duration_seconds"] > 30.0
            or (meta.get("byte_size") or 0) > 2 * 1024 * 1024
        ):
            report["records"].append(
                _make_record(
                    check_id=check_id,
                    product="Saaras STT",
                    model_id="saaras:v4",
                    model_tier="production",
                    verification_status="BLOCKED",
                    outcome="blocked",
                    audio_meta=meta,
                    error_message="Audio must be a valid WAV with known duration <= 30s and size <= 2 MB.",
                )
            )
            return None

        raw = base64.b64decode(b64_audio)
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            tmp.write(raw)
            tmp_path = tmp.name

        cleaned = False
        try:
            def _do():
                with open(tmp_path, "rb") as f:
                    return client.speech_to_text.transcribe(
                        file=f,
                        model="saaras:v4",
                        mode="codemix",
                        language_code="en-IN",
                        timestamp_granularity="word",
                    )

            res, attempt, lat, status, exc = _call_with_budget(
                budget=budget, max_retries=safe_retries, fn=_do
            )
        finally:
            if os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
            cleaned = not os.path.exists(tmp_path)

        if exc:
            report["records"].append(
                _make_record(
                    check_id=check_id,
                    product="Saaras STT",
                    model_id="saaras:v4",
                    model_tier="production",
                    verification_status="BLOCKED" if str(exc) == "budget_exhausted" else "NOT TESTED",
                    outcome="skipped_budget" if str(exc) == "budget_exhausted" else "error",
                    attempt=attempt,
                    http_status=status,
                    latency_ms=lat,
                    audio_meta=meta,
                    temp_file_cleaned=cleaned,
                    error_type=type(exc).__name__,
                    error_message=sanitize_error_message(exc),
                )
            )
            return None

        transcript = getattr(res, "transcript", "") or ""
        report["records"].append(
            _make_record(
                check_id=check_id,
                product="Saaras STT",
                model_id="saaras:v4",
                model_tier="production",
                verification_status="VERIFIED LIVE",
                outcome="ok",
                attempt=attempt,
                http_status=200,
                latency_ms=lat,
                request_id=getattr(res, "request_id", None),
                audio_meta=meta,
                temp_file_cleaned=cleaned,
            )
        )
        return transcript

    if "tts_v4" in checks:
        saved_v4_audio = _run_tts_check("tts_v4", "bulbul:v4-flash", "production")
    if "tts_v3" in checks:
        _run_tts_check("tts_v3", "bulbul:v3", "production")
    if "tts_preview" in checks:
        if not preview_model:
            report["records"].append(
                _make_record(
                    check_id="tts_preview",
                    product="Bulbul TTS",
                    model_id="UNSET",
                    model_tier="beta_preview",
                    verification_status="BLOCKED",
                    outcome="blocked",
                    error_message="PREVIEW_TTS_MODEL is not configured in env.",
                )
            )
        else:
            _run_tts_check("tts_preview", preview_model, "beta_preview")
    if "stt" in checks:
        if not saved_v4_audio:
            report["records"].append(
                _make_record(
                    check_id="stt",
                    product="Saaras STT",
                    model_id="saaras:v4",
                    model_tier="production",
                    verification_status="BLOCKED",
                    outcome="blocked",
                    error_message="No tts_v4 audio available for STT check.",
                )
            )
        else:
            last_stt_transcript = _run_stt_check("stt", saved_v4_audio)
    if "translate" in checks:
        res, attempt, lat, status, exc = _call_with_budget(
            budget=budget,
            max_retries=safe_retries,
            fn=lambda: client.text.translate(
                input=TRANSLATE_TEST_TEXT,
                source_language_code="en-IN",
                target_language_code="hi-IN",
                model="mayura:v1",
                mode="code-mixed",
                numerals_format="international",
            ),
        )
        translated_text = (getattr(res, "translated_text", "") or "") if res else ""
        has_valid_output = bool(not exc and translated_text.strip())
        report["records"].append(
            _make_record(
                check_id="translate",
                product="Mayura Translate",
                model_id="mayura:v1",
                model_tier="production",
                verification_status=(
                    "VERIFIED LIVE"
                    if has_valid_output
                    else ("BLOCKED" if exc and str(exc) == "budget_exhausted" else "NOT TESTED")
                ),
                outcome=(
                    "ok"
                    if has_valid_output
                    else (
                        "skipped_budget"
                        if exc and str(exc) == "budget_exhausted"
                        else "error"
                    )
                ),
                attempt=attempt,
                http_status=status,
                latency_ms=lat,
                request_id=getattr(res, "request_id", None) if res else None,
                input_chars=len(TRANSLATE_TEST_TEXT),
                error_type=(
                    type(exc).__name__
                    if exc
                    else ("EmptyOutputError" if not has_valid_output else None)
                ),
                error_message=(
                    redact_text(str(exc))
                    if exc
                    else ("Mayura Translate returned an empty translation." if not has_valid_output else None)
                ),
            )
        )
    if "llm" in checks:
        # Standalone llm uses a controlled diff fixture (never compares TTS_TEST_TEXT to itself)
        heard_sample = last_stt_transcript or LLM_DIFF_FIXTURE
        prompt = (
            f"Original: {TTS_TEST_TEXT}\nRound 1: {heard_sample}\n"
            "In 2 brief bullets, state if any number or AM/PM time marker changed."
        )
        res, attempt, lat, status, exc = _call_with_budget(
            budget=budget,
            max_retries=safe_retries,
            fn=lambda: client.chat.completions(
                model="sarvam-105b",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=200,
                temperature=0.2,
                reasoning_effort=None,
            ),
        )
        choices = (getattr(res, "choices", None) or []) if res else []
        first_msg = getattr(choices[0], "message", None) if choices else None
        llm_text = (getattr(first_msg, "content", "") or "") if first_msg else ""
        has_valid_llm = bool(not exc and llm_text.strip())
        report["records"].append(
            _make_record(
                check_id="llm",
                product="Sarvam 105B",
                model_id="sarvam-105b",
                model_tier="production",
                verification_status=(
                    "VERIFIED LIVE"
                    if has_valid_llm
                    else ("BLOCKED" if exc and str(exc) == "budget_exhausted" else "NOT TESTED")
                ),
                outcome=(
                    "ok"
                    if has_valid_llm
                    else (
                        "skipped_budget"
                        if exc and str(exc) == "budget_exhausted"
                        else "error"
                    )
                ),
                attempt=attempt,
                http_status=status,
                latency_ms=lat,
                request_id=getattr(res, "request_id", None) if res else None,
                input_chars=len(prompt),
                error_type=(
                    type(exc).__name__
                    if exc
                    else ("EmptyOutputError" if not has_valid_llm else None)
                ),
                error_message=(
                    redact_text(str(exc))
                    if exc
                    else ("Sarvam 105B returned an empty completion." if not has_valid_llm else None)
                ),
            )
        )
    if "telephone" in checks:
        current = TTS_TEST_TEXT
        round_metrics: List[Dict[str, Any]] = []
        stopped: Optional[str] = None
        for r in range(1, safe_rounds + 1):
            b64 = _run_tts_check(
                f"telephone_r{r}_tts",
                "bulbul:v4-flash",
                "production",
                input_text=current,
            )
            if not b64:
                last_rec = report["records"][-1] if report["records"] else {}
                stopped = (
                    "budget_exhausted"
                    if last_rec.get("outcome") == "skipped_budget"
                    else "tts_failed"
                )
                break
            heard = _run_stt_check(f"telephone_r{r}_stt", b64)
            if heard is None:
                last_rec = report["records"][-1] if report["records"] else {}
                stopped = (
                    "budget_exhausted"
                    if last_rec.get("outcome") == "skipped_budget"
                    else "stt_failed"
                )
                break
            if not heard.strip():
                stopped = "empty_transcript"
                break
            # Compute WER/CER strictly against the original reference text for every round
            m = compute_metrics_and_diff(TTS_TEST_TEXT, heard, [])
            round_metrics.append(
                {
                    "round": r,
                    "input_chars": len(current),
                    "input_sha256_8": hashlib.sha256(current.encode("utf-8")).hexdigest()[:8],
                    "heard_chars": len(heard),
                    "heard_sha256_8": hashlib.sha256(heard.encode("utf-8")).hexdigest()[:8],
                    "wer_vs_original": m["wer"],
                    "cer_vs_original": m["cer"],
                    "critical_or_high_count": m["critical_or_high_count"],
                    "harmless_candidate_count": m["harmless_candidate_count"],
                }
            )
            current = heard

        report["telephone_summary"] = {
            "metric_basis": "original_reference",
            "original_reference_sha256_8": hashlib.sha256(TTS_TEST_TEXT.encode("utf-8")).hexdigest()[:8],
            "rounds_requested": safe_rounds,
            "rounds_completed": len(round_metrics),
            "rounds": round_metrics,
            "wer_r1": round_metrics[0]["wer_vs_original"] if round_metrics else None,
            "wer_rn": round_metrics[-1]["wer_vs_original"] if round_metrics else None,
            "wer_drift_r1_to_rn": (
                round(round_metrics[-1]["wer_vs_original"] - round_metrics[0]["wer_vs_original"], 3)
                if round_metrics
                else None
            ),
            "stopped_early_reason": stopped,
        }

    report["calls_used"] = budget["used"]
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="EchoBreak bounded Sarvam live validator")
    parser.add_argument("--confirm-live", action="store_true", help="Allow billable API calls")
    parser.add_argument("--checks", default="tts_v4,stt,translate,llm,telephone")
    parser.add_argument("--max-calls", type=int, default=8)
    parser.add_argument("--rounds", type=int, default=2)
    parser.add_argument("--timeout-s", type=float, default=20.0)
    parser.add_argument("--max-retries", type=int, default=1)
    parser.add_argument("--output", type=str, default="")
    args = parser.parse_args()

    selected = [c.strip() for c in args.checks.split(",") if c.strip() in VALID_CHECKS]
    if not selected:
        raise SystemExit(f"No valid checks selected. Allowed: {', '.join(VALID_CHECKS)}")

    report = run_validation(
        checks=selected,
        confirm_live=args.confirm_live,
        max_calls=args.max_calls,
        rounds=args.rounds,
        timeout_s=args.timeout_s,
        max_retries=args.max_retries,
    )
    rendered = json.dumps(report, indent=2, ensure_ascii=False)
    if args.output:
        out = Path(args.output)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(rendered, encoding="utf-8")
    print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
