import base64
import io
import re
import unicodedata
import wave
from collections import Counter
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional

from jiwer import cer, wer

TIME_MARKER_RE = re.compile(r"(?:(?<=\d)|(?<!\w))(am|pm)\b", re.IGNORECASE)
DIGIT_RE = re.compile(r"\d+")
CURRENCY_SYMBOL_RE = re.compile(r"(₹|\brs\.?\b|\brupees?\b|\binr\b)", re.IGNORECASE)
CURRENCY_WORDS = ("rupee", "hundred", "thousand", "lakh", "crore", "रुपये", "రూపాయలు", "ரூபாய்")

CANONICAL_PRONOUNS: Dict[str, str] = {
    # 2nd-person possessive
    "your": "2sg_poss",
    "మీ": "2sg_poss",
    "mee": "2sg_poss",
    "आपका": "2sg_poss",
    "aapka": "2sg_poss",
    "உங்கள்": "2sg_poss",
    "ungal": "2sg_poss",
    # 1st-person possessive
    "my": "1sg_poss",
    "నా": "1sg_poss",
    "naa": "1sg_poss",
    "मेरा": "1sg_poss",
    "mera": "1sg_poss",
    "என்": "1sg_poss",
    "en": "1sg_poss",
    # 1st-person plural possessive
    "our": "1pl_poss",
    "మన": "1pl_poss",
    "mana": "1pl_poss",
    "हमारा": "1pl_poss",
    "hamara": "1pl_poss",
    # 3rd-person possessive
    "his": "3sg_m_poss",
    "అతని": "3sg_m_poss",
    "her": "3sg_f_poss",
    "ఆమె": "3sg_f_poss",
    "their": "3pl_poss",
    "వారి": "3pl_poss",
    "vaari": "3pl_poss",
    "तुम्हारा": "2pl_poss",
    "tumhara": "2pl_poss",
    "उनका": "3pl_poss",
    "unka": "3pl_poss",
    "उसका": "3sg_poss",
    "uska": "3sg_poss",
    "உனது": "2sg_poss",
    "அவரது": "3sg_poss",
}

CATEGORY_LABELS: Dict[str, str] = {
    "time_marker_loss": "Time Marker Loss/Change",
    "number_or_date_change": "Number / Date Change",
    "pronoun_change": "Pronoun Change",
    "currency_format": "Currency Formatting",
    "script_normalization": "Script Normalization",
    "codemix_inconsistency": "Code-Mix Inconsistency",
    "word_deletion": "Word Deletion",
    "word_insertion": "Word Insertion",
    "word_substitution": "Word Substitution",
}


def normalize_for_metrics(text: str) -> str:
    # NFC-normalize so canonically equivalent Indic sequences match consistently.
    nfc = unicodedata.normalize("NFC", text).lower()
    # Strip Unicode punctuation (P*) while preserving Indic vowel signs/matras (Mn/Mc)
    cleaned = "".join(
        " " if unicodedata.category(ch).startswith("P") else ch
        for ch in nfc
    )
    return " ".join(cleaned.split())


def _has_indic_script(text: str) -> bool:
    for ch in text:
        cp = ord(ch)
        # Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam
        if 0x0900 <= cp <= 0x0D7F:
            return True
    return False


def _has_latin_alpha(text: str) -> bool:
    return any("a" <= ch.lower() <= "z" for ch in text)


def _is_pronoun_flip(expected: str, heard: str) -> bool:
    exp_tokens = normalize_for_metrics(expected).split()
    hrd_tokens = normalize_for_metrics(heard).split()
    exp_roles = {CANONICAL_PRONOUNS[t] for t in exp_tokens if t in CANONICAL_PRONOUNS}
    hrd_roles = {CANONICAL_PRONOUNS[t] for t in hrd_tokens if t in CANONICAL_PRONOUNS}
    return bool(exp_roles and hrd_roles and exp_roles != hrd_roles)


def _is_number_or_date_diff(expected: str, heard: str) -> bool:
    exp_nums = DIGIT_RE.findall(expected)
    hrd_nums = DIGIT_RE.findall(heard)
    if exp_nums or hrd_nums:
        return exp_nums != hrd_nums
    return False


def categorize_error(
    tag: str,
    expected: str,
    heard: str,
) -> Dict[str, Any]:
    """Classify a diff segment into a factual or formatting/script category."""
    exp_lower = expected.lower().strip()
    hrd_lower = heard.lower().strip()

    if tag == "delete":
        base_type = "skipped"
    elif tag == "insert":
        base_type = "extra"
    else:
        base_type = "changed"

    # 1. Time markers (AM/PM) — high-impact semantic loss/insertion
    exp_tm = set(TIME_MARKER_RE.findall(exp_lower))
    hrd_tm = set(TIME_MARKER_RE.findall(hrd_lower))
    if exp_tm != hrd_tm:
        return {
            "category": "time_marker_loss",
            "category_label": CATEGORY_LABELS["time_marker_loss"],
            "severity": "critical",
            "is_harmless_candidate": False,
            "explanation": "AM/PM time marker was dropped, inserted, or altered.",
            "base_type": base_type,
        }

    # 2. Currency formatting (Rs 400 -> ₹400 or spelled-out rupees)
    if CURRENCY_SYMBOL_RE.search(exp_lower) or CURRENCY_SYMBOL_RE.search(hrd_lower):
        exp_nums = DIGIT_RE.findall(exp_lower)
        hrd_nums = DIGIT_RE.findall(hrd_lower)
        if exp_nums and hrd_nums and exp_nums == hrd_nums:
            return {
                "category": "currency_format",
                "category_label": CATEGORY_LABELS["currency_format"],
                "severity": "info",
                "is_harmless_candidate": True,
                "explanation": "Currency symbol/prefix normalized while digits remained identical.",
                "base_type": base_type,
            }
        if (
            exp_nums
            and not hrd_nums
            and any(kw in hrd_lower for kw in CURRENCY_WORDS)
        ):
            return {
                "category": "currency_format",
                "category_label": CATEGORY_LABELS["currency_format"],
                "severity": "warning",
                "is_harmless_candidate": False,
                "explanation": "Numeric currency amount was expanded into words; numeric equivalence is not automatically verified, so confirm exact value by listening.",
                "base_type": base_type,
            }

    # 3. Pronoun flip (handles cross-script flips such as "mee" -> "నా" before script_normalization)
    if tag == "replace" and _is_pronoun_flip(exp_lower, hrd_lower):
        return {
            "category": "pronoun_change",
            "category_label": CATEGORY_LABELS["pronoun_change"],
            "severity": "high",
            "is_harmless_candidate": False,
            "explanation": "Pronoun shifted between expected and heard text, altering sentence meaning.",
            "base_type": base_type,
        }

    # 4. Numbers / dates / PNR / OTP changes
    if _is_number_or_date_diff(exp_lower, hrd_lower):
        return {
            "category": "number_or_date_change",
            "category_label": CATEGORY_LABELS["number_or_date_change"],
            "severity": "critical",
            "is_harmless_candidate": False,
            "explanation": "Numeric entity (PNR, OTP, date, phone, or amount) changed or was dropped.",
            "base_type": base_type,
        }

    # 5. Script normalization (Romanised Latin <-> Indic script)
    if tag == "replace":
        exp_indic = _has_indic_script(expected)
        exp_latin = _has_latin_alpha(expected)
        hrd_indic = _has_indic_script(heard)
        hrd_latin = _has_latin_alpha(heard)

        if (exp_latin and not exp_indic and hrd_indic and not hrd_latin) or (
            exp_indic and not exp_latin and hrd_latin and not hrd_indic
        ):
            return {
                "category": "script_normalization",
                "category_label": CATEGORY_LABELS["script_normalization"],
                "severity": "info",
                "is_harmless_candidate": True,
                "explanation": "Transliteration/script conversion between Latin and Indic script; confirm spoken pronunciation before flagging as an error.",
                "base_type": base_type,
            }

        if (exp_latin and hrd_indic) or (exp_indic and hrd_latin):
            return {
                "category": "codemix_inconsistency",
                "category_label": CATEGORY_LABELS["codemix_inconsistency"],
                "severity": "warning",
                "is_harmless_candidate": False,
                "explanation": "Mixed-script token drifted across Latin and Indic scripts in a code-mixed phrase.",
                "base_type": base_type,
            }

    # 6. General lexical operations
    if tag == "delete":
        return {
            "category": "word_deletion",
            "category_label": CATEGORY_LABELS["word_deletion"],
            "severity": "high",
            "is_harmless_candidate": False,
            "explanation": "Expected word(s) were omitted from the transcript.",
            "base_type": base_type,
        }
    if tag == "insert":
        return {
            "category": "word_insertion",
            "category_label": CATEGORY_LABELS["word_insertion"],
            "severity": "warning",
            "is_harmless_candidate": False,
            "explanation": "Extra word(s) appeared that were not in the expected text.",
            "base_type": base_type,
        }
    return {
        "category": "word_substitution",
        "category_label": CATEGORY_LABELS["word_substitution"],
        "severity": "warning",
        "is_harmless_candidate": False,
        "explanation": "Word(s) were replaced with different tokens.",
        "base_type": base_type,
    }


def compute_metrics_and_diff(
    expected: str, heard: str, words_meta: List[Dict[str, Any]]
) -> Dict[str, Any]:
    ref = normalize_for_metrics(expected)
    hyp = normalize_for_metrics(heard)

    score_wer = round(wer(ref or " ", hyp or " "), 3)
    score_cer = round(cer(ref or " ", hyp or " "), 3)

    exp_tokens = ref.split()
    hrd_tokens = hyp.split()

    skipped: List[str] = []
    changed: List[str] = []
    extra: List[str] = []
    errors: List[Dict[str, Any]] = []
    category_counts: Counter[str] = Counter()
    harmless_count = 0
    critical_count = 0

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

        exp_seg = " ".join(exp_tokens[i1:i2]) if tag in ("delete", "replace") else ""
        hrd_seg = " ".join(hrd_tokens[j1:j2]) if tag in ("insert", "replace") else ""

        meta = categorize_error(tag, exp_seg, hrd_seg)
        category_counts[meta["category"]] += 1
        if meta["is_harmless_candidate"]:
            harmless_count += 1
        if meta["severity"] in ("critical", "high"):
            critical_count += 1

        if tag == "delete":
            skipped.append(exp_seg)
        elif tag == "replace":
            changed.append(f"{exp_seg} -> {hrd_seg}")
        elif tag == "insert":
            extra.append(hrd_seg)

        errors.append(
            {
                "type": meta["base_type"],
                "expected": exp_seg,
                "heard": hrd_seg,
                "at_seconds": at_sec,
                "category": meta["category"],
                "category_label": meta["category_label"],
                "severity": meta["severity"],
                "is_harmless_candidate": meta["is_harmless_candidate"],
                "explanation": meta["explanation"],
            }
        )

    return {
        "wer": score_wer,
        "cer": score_cer,
        "skipped": skipped,
        "changed": changed,
        "extra": extra,
        "errors": errors,
        "error_summary": dict(category_counts),
        "harmless_candidate_count": harmless_count,
        "critical_or_high_count": critical_count,
    }


def inspect_wav_metadata(audio_base64: str) -> Dict[str, Any]:
    """Read real WAV header metadata from base64 audio bytes without fabricating values."""
    if not audio_base64:
        return {"format": "unknown", "byte_size": 0, "duration_seconds": None}
    try:
        raw = base64.b64decode(audio_base64)
    except Exception:
        return {"format": "invalid_base64", "byte_size": 0, "duration_seconds": None}

    meta: Dict[str, Any] = {
        "format": "wav" if raw[:4] == b"RIFF" else "binary",
        "byte_size": len(raw),
        "duration_seconds": None,
        "sample_rate_hz": None,
        "channels": None,
        "sample_width_bytes": None,
    }
    if raw[:4] == b"RIFF":
        try:
            with wave.open(io.BytesIO(raw), "rb") as wf:
                frames = wf.getnframes()
                rate = wf.getframerate()
                meta["sample_rate_hz"] = rate
                meta["channels"] = wf.getnchannels()
                meta["sample_width_bytes"] = wf.getsampwidth()
                meta["duration_seconds"] = round(frames / rate, 3) if rate > 0 else None
        except Exception:
            pass
    return meta
