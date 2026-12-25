import base64
import os
import tempfile
import time
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from sarvamai import SarvamAI

load_dotenv()

DEFAULT_TTS_MODEL = os.getenv("DEFAULT_TTS_MODEL", "bulbul:v4-flash")
PREVIEW_TTS_MODEL = os.getenv("PREVIEW_TTS_MODEL", "").strip()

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


def get_available_models() -> List[Dict[str, str]]:
    models = [
        {"id": "bulbul:v4-flash", "label": "Bulbul v4 Flash"},
        {"id": "bulbul:v3", "label": "Bulbul v3 (Baseline)"},
    ]
    if PREVIEW_TTS_MODEL:
        models.insert(0, {"id": PREVIEW_TTS_MODEL, "label": "Early Preview TTS"})
    return models


def get_default_speaker(model: str, language_code: str) -> str:
    if model == "bulbul:v3":
        return "priya" if language_code in ("te-IN", "hi-IN") else "shubh"
    return DEFAULT_SPEAKERS_BY_LANG.get(language_code, "simran_en_customer")


def get_client() -> SarvamAI:
    api_key = os.getenv("SARVAM_API_KEY")
    if not api_key:
        raise RuntimeError("SARVAM_API_KEY is missing in backend/.env")
    return SarvamAI(api_subscription_key=api_key)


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

    return {
        "audio_base64": response.audios[0],
        "latency_ms": latency_ms,
        "model": chosen_model,
        "speaker": chosen_speaker,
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
            os.remove(tmp_path)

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


def analyze_drift(original: str, heard_rounds: List[str]) -> str:
    client = get_client()
    rounds_text = "\n".join(
        f"Round {i + 1}: {text}" for i, text in enumerate(heard_rounds)
    )
    prompt = (
        "You are a speech QA engineer auditing Sarvam Bulbul TTS + Saaras v4 STT.\n"
        f"Original input: {original}\n"
        f"{rounds_text}\n\n"
        "Respond in 3 concise bullets citing the EXACT words from Original vs Rounds (never speak hypothetically):\n"
        "1. Real errors vs harmless formatting: separate actual dropped/wrong words from harmless formatting or script conversion (e.g. Romanised -> native script, 'Rs 1,450' -> words).\n"
        "2. Likely cause: code-switching, Romanised vs native input text, pace, speaker persona, or text normalization.\n"
        "3. One concrete next test using ONLY these EchoBreak controls: `pace` (0.5-2.0), `enable_preprocessing` (true/false), `speaker`, `model`, or rewriting the input text in native script. "
        "Do NOT invent API flags like `native_script=true`, SSML tags, or fake `dict_id` values."
    )

    response = client.chat.completions(
        model="sarvam-105b",
        messages=[{"role": "user", "content": prompt}],
        max_tokens=512,
        temperature=0.2,
        reasoning_effort=None,
    )
    return response.choices[0].message.content or ""

def run_translate(
    text: str,
    target_language_code: str,
    source_language_code: str = "auto",
    mode: str = "code-mixed",
    output_script: Optional[str] = None,
    model: str = "mayura:v1",
) -> Dict[str, Any]:
    client = get_client()
    effective_mode = "formal" if target_language_code == "en-IN" and mode == "code-mixed" else mode
    kwargs: Dict[str, Any] = {
        "input": text[:1000],  # mayura:v1 1,000-char limit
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

    return {
        "translated_text": getattr(response, "translated_text", "") or "",
        "source_language_code": getattr(response, "source_language_code", source_language_code),
        "target_language_code": target_language_code,
        "model": model,
        "mode": effective_mode,
        "output_script": output_script if target_language_code != "en-IN" else None,
        "latency_ms": latency_ms,
        "request_id": getattr(response, "request_id", None),
    }
