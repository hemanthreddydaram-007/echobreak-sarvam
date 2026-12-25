from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from jiwer import cer, wer
from pydantic import BaseModel, Field

from sarvam_adapter import DEFAULT_TTS_MODEL, analyze_drift, run_stt, run_tts

app = FastAPI(title="EchoBreak API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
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


class AnalyzeRequest(BaseModel):
    original: str
    heard: List[str]


def compute_diff_and_errors(
    expected: str, heard: str, words_meta: List[Dict[str, Any]]
) -> Dict[str, Any]:
    exp_tokens = expected.lower().split()
    hrd_tokens = heard.lower().split()

    skipped, changed, extra, errors = [], [], [], []
    matcher = SequenceMatcher(None, exp_tokens, hrd_tokens)

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        at_sec = words_meta[j1]["start"] if j1 < len(words_meta) else None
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

    return {"skipped": skipped, "changed": changed, "extra": extra, "errors": errors}


@app.get("/health")
def health():
    return {"status": "ok", "default_tts_model": DEFAULT_TTS_MODEL}


@app.post("/api/telephone")
def telephone_loop(req: TelephoneRequest):
    current_text = req.text.strip()
    round_results = []

    try:
        for r in range(1, req.rounds + 1):
            tts = run_tts(
                text=current_text,
                language_code=req.language,
                model=req.model,
                speaker=req.speaker,
                pace=req.pace,
                enable_preprocessing=req.enable_preprocessing,
            )
            stt = run_stt(
                audio_base64=tts["audio_base64"],
                language_code=req.language,
                mode="codemix",
            )
            heard = stt["transcript"].strip()

            ref = req.text.lower().strip()
            hyp = heard.lower().strip() or " "
            round_wer = round(wer(ref, hyp), 3)
            round_cer = round(cer(ref, hyp), 3)
            diff = compute_diff_and_errors(req.text, heard, stt["words"])

            round_results.append(
                {
                    "round": r,
                    "input": current_text,
                    "heard": heard,
                    "audio": tts["audio_base64"],
                    "model": tts["model"],
                    "speaker": tts["speaker"],
                    "latency_ms": tts["latency_ms"],
                    "stt_latency_ms": stt["latency_ms"],
                    "wer": round_wer,
                    "cer": round_cer,
                    **diff,
                }
            )
            current_text = heard or current_text
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sarvam API error: {e}")

    return {"original": req.text, "rounds": round_results}


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest):
    try:
        text = analyze_drift(req.original, req.heard)
        return {"text": text}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sarvam 105B error: {e}")