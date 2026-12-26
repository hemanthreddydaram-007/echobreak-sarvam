import csv
import io
import json
import os
import tempfile
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

Scope = Literal["demo", "reviewer"]

DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(exist_ok=True)

DEMO_HISTORY_FILE = DATA_DIR / "demo_history.json"
DEMO_EVALUATIONS_FILE = DATA_DIR / "demo_evaluations.json"
REVIEWER_HISTORY_FILE = DATA_DIR / "reviewer_history.json"
REVIEWER_EVALUATIONS_FILE = DATA_DIR / "reviewer_evaluations.json"

MAX_HISTORY_ITEMS = 200
MAX_EVALUATIONS = 500


def _safe_csv_cell(val: Any) -> Any:
    """Neutralize spreadsheet formula injection while keeping numeric values intact."""
    if isinstance(val, str) and val and val[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{val}"
    return val

_lock = threading.Lock()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _history_file_for(scope: Scope) -> Path:
    if scope == "demo":
        return DEMO_HISTORY_FILE
    if scope == "reviewer":
        return REVIEWER_HISTORY_FILE
    raise ValueError(f"Unsupported storage scope: {scope}")


def _evaluations_file_for(scope: Scope) -> Path:
    if scope == "demo":
        return DEMO_EVALUATIONS_FILE
    if scope == "reviewer":
        return REVIEWER_EVALUATIONS_FILE
    raise ValueError(f"Unsupported storage scope: {scope}")


def _read_json_list(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _write_json_list(path: Path, items: List[Dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(items, indent=2, ensure_ascii=False)
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=str(path.parent),
        prefix=f".{path.name}.",
        suffix=".tmp",
        delete=False,
    ) as tmp:
        tmp.write(data)
        tmp_path = Path(tmp.name)
    os.replace(tmp_path, path)


def strip_audio_blobs(record: Dict[str, Any]) -> Dict[str, Any]:
    """Return a copy without base64 WAV audio so history stays compact and never leaks raw audio."""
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


def save_test_run(record: Dict[str, Any], scope: Scope = "reviewer") -> Dict[str, Any]:
    path = _history_file_for(scope)
    compact = strip_audio_blobs({**record, "storage_scope": scope})
    with _lock:
        items = _read_json_list(path)
        items.insert(0, compact)
        if len(items) > MAX_HISTORY_ITEMS:
            items = items[:MAX_HISTORY_ITEMS]
        _write_json_list(path, items)
    return compact


def list_test_runs(
    limit: int = 50,
    run_type: Optional[str] = None,
    scope: Scope = "reviewer",
) -> List[Dict[str, Any]]:
    path = _history_file_for(scope)
    with _lock:
        items = _read_json_list(path)
    if run_type:
        items = [x for x in items if x.get("run_type") == run_type]
    return items[: max(1, min(limit, MAX_HISTORY_ITEMS))]


def get_test_run(test_id: str, scope: Scope = "reviewer") -> Optional[Dict[str, Any]]:
    path = _history_file_for(scope)
    with _lock:
        items = _read_json_list(path)
    for item in items:
        if item.get("test_id") == test_id:
            return item
    return None


def delete_test_run(test_id: str, scope: Scope = "reviewer") -> bool:
    if scope != "reviewer":
        raise PermissionError("Deletion is not permitted in public demo scope.")
    path = _history_file_for(scope)
    with _lock:
        items = _read_json_list(path)
        remaining = [x for x in items if x.get("test_id") != test_id]
        if len(remaining) == len(items):
            return False
        _write_json_list(path, remaining)
        return True


def save_evaluation(payload: Dict[str, Any], scope: Scope = "reviewer") -> Dict[str, Any]:
    path = _evaluations_file_for(scope)
    entry = {
        "evaluation_id": str(uuid.uuid4()),
        "created_at": utc_now_iso(),
        "storage_scope": scope,
        **payload,
    }
    with _lock:
        items = _read_json_list(path)
        items.insert(0, entry)
        if len(items) > MAX_EVALUATIONS:
            items = items[:MAX_EVALUATIONS]
        _write_json_list(path, items)
    return entry


def list_evaluations(
    test_id: Optional[str] = None,
    scope: Scope = "reviewer",
) -> List[Dict[str, Any]]:
    path = _evaluations_file_for(scope)
    with _lock:
        items = _read_json_list(path)
    if test_id:
        items = [x for x in items if x.get("test_id") == test_id]
    return items


def test_run_to_csv(
    run: Dict[str, Any],
    evaluations: List[Dict[str, Any]],
    scope: Scope = "reviewer",
) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "storage_scope",
            "verification_status",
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

    verification_label = (
        "UNVERIFIED_PUBLIC_DEMO"
        if scope == "demo"
        else "TOKEN_AUTHENTICATED_IDENTITY_UNVERIFIED"
    )
    rows = run.get("rounds") or run.get("runs") or []
    eval_count = len(evaluations)
    for r in rows:
        audio_meta = r.get("audio_metadata") or {}
        writer.writerow(
            [
                _safe_csv_cell(cell)
                for cell in (
                    scope,
                    verification_label,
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
                )
            ]
        )
    return buf.getvalue()


def test_run_to_markdown(
    run: Dict[str, Any],
    evaluations: List[Dict[str, Any]],
    scope: Scope = "reviewer",
) -> str:
    banner = (
        "> **UNVERIFIED PUBLIC DEMO EXPORT** — Not an authenticated reviewer record.\n\n"
        if scope == "demo"
        else "> **PROTECTED REVIEWER STORE EXPORT** — Access authenticated via shared token; individual reviewer identity is not independently verified.\n\n"
    )
    lines = [
        f"# EchoBreak Evaluation Report — `{run.get('test_id', 'unknown')}`",
        "",
        banner.rstrip(),
        "",
        f"- **Storage Scope:** `{scope}`",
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
                f"- **{ev.get('verdict')}** | `access_authenticated={ev.get('access_authenticated', False)}` | "
                f"`reviewer_identity_verified={ev.get('reviewer_identity_verified', False)}` | "
                f"`reviewer_verified={ev.get('reviewer_verified', False)}` | "
                f"Pronunciation: `{ev.get('pronunciation_rating', 'n/a')}/5` | "
                f"Intelligibility: `{ev.get('intelligibility_rating', 'n/a')}/5` | "
                f"Label: `{ev.get('reviewer', 'anonymous')}` | Comment: {ev.get('comment') or '—'}"
            )
    lines.extend(
        [
            "",
            "## Limitations",
            "- Automated WER/CER can be inflated by harmless transliteration or currency word expansion.",
            "- A shared admin token proves secret possession only; individual reviewer identity is not verified.",
            "- Verify suspected failures by listening to audio before filing confirmed model bugs.",
        ]
    )
    return "\n".join(lines)
