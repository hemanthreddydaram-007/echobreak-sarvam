import csv
import io
import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(exist_ok=True)

HISTORY_FILE = DATA_DIR / "history.json"
EVALUATIONS_FILE = DATA_DIR / "evaluations.json"
MAX_HISTORY_ITEMS = 200

_lock = threading.Lock()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _read_json_list(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _write_json_list(path: Path, items: List[Dict[str, Any]]) -> None:
    path.write_text(
        json.dumps(items, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )


def strip_audio_blobs(record: Dict[str, Any]) -> Dict[str, Any]:
    """Return a deep-ish copy without base64 WAV audio so history stays fast & compact."""
    cleaned: Dict[str, Any] = {}
    for k, v in record.items():
        if k == "audio":
            cleaned["has_audio"] = bool(v)
            continue
        if isinstance(v, list):
            cleaned[k] = [strip_audio_blobs(x) if isinstance(x, dict) else x for x in v]
        elif isinstance(v, dict):
            cleaned[k] = strip_audio_blobs(v)
        else:
            cleaned[k] = v
    return cleaned


def save_test_run(record: Dict[str, Any]) -> Dict[str, Any]:
    compact = strip_audio_blobs(record)
    with _lock:
        items = _read_json_list(HISTORY_FILE)
        items.insert(0, compact)
        if len(items) > MAX_HISTORY_ITEMS:
            items = items[:MAX_HISTORY_ITEMS]
        _write_json_list(HISTORY_FILE, items)
    return compact


def list_test_runs(limit: int = 50, run_type: Optional[str] = None) -> List[Dict[str, Any]]:
    with _lock:
        items = _read_json_list(HISTORY_FILE)
    if run_type:
        items = [x for x in items if x.get("run_type") == run_type]
    return items[: max(1, min(limit, MAX_HISTORY_ITEMS))]


def get_test_run(test_id: str) -> Optional[Dict[str, Any]]:
    with _lock:
        items = _read_json_list(HISTORY_FILE)
    for item in items:
        if item.get("test_id") == test_id:
            return item
    return None


def delete_test_run(test_id: str) -> bool:
    with _lock:
        items = _read_json_list(HISTORY_FILE)
        remaining = [x for x in items if x.get("test_id") != test_id]
        if len(remaining) == len(items):
            return False
        _write_json_list(HISTORY_FILE, remaining)
        return True


def save_evaluation(payload: Dict[str, Any]) -> Dict[str, Any]:
    entry = {
        "evaluation_id": str(uuid.uuid4()),
        "created_at": utc_now_iso(),
        "source": "human_reviewer",  # Strictly separated from automated model judgments
        **payload,
    }
    with _lock:
        items = _read_json_list(EVALUATIONS_FILE)
        items.insert(0, entry)
        _write_json_list(EVALUATIONS_FILE, items)
    return entry


def list_evaluations(test_id: Optional[str] = None) -> List[Dict[str, Any]]:
    with _lock:
        items = _read_json_list(EVALUATIONS_FILE)
    if test_id:
        items = [x for x in items if x.get("test_id") == test_id]
    return items


def test_run_to_csv(run: Dict[str, Any], evaluations: List[Dict[str, Any]]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "test_id",
            "timestamp",
            "run_type",
            "model",
            "model_tier",
            "language",
            "speaker",
            "pace",
            "enable_preprocessing",
            "round_or_run",
            "input",
            "heard",
            "wer",
            "cer",
            "tts_latency_ms",
            "stt_latency_ms",
            "tts_request_id",
            "stt_request_id",
            "audio_duration_s",
            "error_summary",
            "human_eval_count",
        ]
    )

    rows = run.get("rounds") or run.get("runs") or []
    eval_count = len(evaluations)
    for r in rows:
        audio_meta = r.get("audio_metadata") or {}
        writer.writerow(
            [
                run.get("test_id", ""),
                run.get("timestamp", ""),
                run.get("run_type", ""),
                r.get("model") or run.get("model", ""),
                r.get("model_tier") or run.get("model_tier", ""),
                run.get("language", ""),
                r.get("speaker") or run.get("speaker", ""),
                run.get("pace", ""),
                run.get("enable_preprocessing", ""),
                r.get("round") or r.get("run", ""),
                r.get("input") or run.get("original", ""),
                r.get("heard", ""),
                r.get("wer", ""),
                r.get("cer", ""),
                r.get("latency_ms", ""),
                r.get("stt_latency_ms", ""),
                r.get("tts_request_id", ""),
                r.get("stt_request_id", ""),
                audio_meta.get("duration_seconds", ""),
                json.dumps(r.get("error_summary") or {}, ensure_ascii=False),
                eval_count,
            ]
        )
    return buf.getvalue()


def test_run_to_markdown(run: Dict[str, Any], evaluations: List[Dict[str, Any]]) -> str:
    lines = [
        f"# EchoBreak Evaluation Report — `{run.get('test_id', 'unknown')}`",
        "",
        f"- **Timestamp (UTC):** `{run.get('timestamp', 'n/a')}`",
        f"- **Run Type:** `{run.get('run_type', 'unknown')}`",
        f"- **Language:** `{run.get('language', 'n/a')}`",
        f"- **Model:** `{run.get('model', 'n/a')}` (Tier: `{run.get('model_tier', 'production')}`)",
        f"- **Speaker:** `{run.get('speaker', 'n/a')}` | **Pace:** `{run.get('pace', 'n/a')}` | **Preprocessing:** `{run.get('enable_preprocessing', 'n/a')}`",
        f"- **Cached:** `{run.get('cached', False)}`",
        "",
        "## Original Input",
        f"> {run.get('original', '')}",
        "",
    ]

    if run.get("warnings"):
        lines.append("## Warnings")
        for w in run["warnings"]:
            lines.append(f"- {w}")
        lines.append("")

    rows = run.get("rounds") or run.get("runs") or []
    if rows:
        lines.append("## Automated Round / Run Results")
        for r in rows:
            idx = r.get("round") or r.get("run")
            am = r.get("audio_metadata") or {}
            lines.extend(
                [
                    f"### Pass {idx}",
                    f"- **Heard:** `{r.get('heard', '')}`",
                    f"- **WER:** `{r.get('wer', 'n/a')}` | **CER:** `{r.get('cer', 'n/a')}`",
                    f"- **Latency:** TTS `{r.get('latency_ms', 'n/a')} ms` | STT `{r.get('stt_latency_ms', 'n/a')} ms`",
                    f"- **Request IDs:** TTS `{r.get('tts_request_id') or 'N/A'}` | STT `{r.get('stt_request_id') or 'N/A'}`",
                    f"- **Audio:** `{am.get('duration_seconds', 'n/a')}s` ({am.get('byte_size', 'n/a')} bytes, {am.get('sample_rate_hz', 'n/a')} Hz)",
                ]
            )
            errs = r.get("errors") or []
            if errs:
                lines.append("- **Detected Diffs:**")
                for e in errs:
                    ts = f"{e['at_seconds']}s" if e.get("at_seconds") is not None else "n/a"
                    tag = "harmless candidate" if e.get("is_harmless_candidate") else e.get("severity", "warning")
                    lines.append(
                        f"  - [{tag}] `{e.get('category', e.get('type'))}`: `{e.get('expected', '')}` -> `{e.get('heard', '')}` (@ {ts})"
                    )
            lines.append("")

    lines.append("## Human Evaluations (Separate from Automated Results)")
    if not evaluations:
        lines.append("- No human evaluations recorded yet.")
    else:
        for ev in evaluations:
            lines.append(
                f"- **{ev.get('verdict')}** | Pronunciation: `{ev.get('pronunciation_rating', 'n/a')}/5` | "
                f"Intelligibility: `{ev.get('intelligibility_rating', 'n/a')}/5` | "
                f"Reviewer: `{ev.get('reviewer', 'anonymous')}` | Comment: {ev.get('comment') or '—'}"
            )
    lines.extend(
        [
            "",
            "## Limitations",
            "- Automated WER/CER can be inflated by harmless transliteration or currency word expansion.",
            "- Verify suspected failures by listening to audio before filing confirmed model bugs.",
        ]
    )
    return "\n".join(lines)
