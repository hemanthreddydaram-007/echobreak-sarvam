import base64
import os
import tempfile
import time
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from sarvamai import SarvamAI

load_dotenv()

DEFAULT_TTS_MODEL = os.getenv("DEFAULT_TTS_MODEL", "bulbul:v4-flash")

DEFAULT_SPEAKERS: Dict[str, str] = {
    "en-IN": "simran_en_customer",
    "hi-IN": "aparna_hi_customer",
}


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
    chosen_speaker = speaker or DEFAULT_SPEAKERS.get(language_code, "shubh_enhi_ads")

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
    }


def run_stt(
    audio_base64: str,
    language_code: str = "en-IN",
    mode: str = "codemix",
) -> Dict[str, Any]:
    client = get_client()
    wav_bytes = base64.b64decode(audio_base64)

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp.write(wav_bytes)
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
    }


def analyze_drift(original: str, heard_rounds: List[str]) -> str:
    client = get_client()
    rounds_text = "\n".join(
        f"Round {i + 1}: {text}" for i, text in enumerate(heard_rounds)
    )
    prompt = (
        "You are a speech QA engineer analyzing a TTS -> STT telephone loop.\n"
        f"Original input: {original}\n"
        f"{rounds_text}\n\n"
        "In 3 short bullets, explain: (1) which words/numbers mutated or dropped, "
        "(2) likely cause (pronunciation, code-switching, pace, or normalization), "
        "and (3) one concrete fix or parameter test to try next."
    )

    response = client.chat.completions(
        model="sarvam-105b",
        messages=[{"role": "user", "content": prompt}],
        max_tokens=512,
        temperature=0.3,
        reasoning_effort=None,
    )
    return response.choices[0].message.content or ""