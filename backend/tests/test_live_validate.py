import base64
import io
import json
import os
import sys
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

import live_validate
from drift_eval import compute_metrics_and_diff


def _make_wav_b64(duration_s: float = 0.1, rate: int = 16000) -> str:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(b"\x00\x00" * int(rate * duration_s))
    return base64.b64encode(buf.getvalue()).decode("ascii")


class _FakeSarvamAI:
    def __init__(self, tts_impl, stt_impl):
        self._tts_impl = tts_impl
        self._stt_impl = stt_impl
        self.text_to_speech = SimpleNamespace(convert=tts_impl)
        self.speech_to_text = SimpleNamespace(transcribe=stt_impl)
        self.text = SimpleNamespace(translate=lambda **kwargs: SimpleNamespace(request_id="tr_1"))
        self.chat = SimpleNamespace(completions=lambda **kwargs: SimpleNamespace(request_id="llm_1"))


class LiveValidateTests(unittest.TestCase):
    def test_missing_key_returns_blocked_without_calling_network(self):
        with patch.dict(os.environ, {"SARVAM_API_KEY": "", "PREVIEW_TTS_MODEL": ""}):
            report = live_validate.run_validation(
                checks=["tts_v4", "tts_preview", "stt", "translate", "llm"],
                confirm_live=True,
            )
            self.assertEqual(report["mode"], "dry_run")
            self.assertEqual(report["calls_used"], 0)
            statuses = {r["check_id"]: r["verification_status"] for r in report["records"]}
            self.assertEqual(statuses["tts_v4"], "BLOCKED")
            self.assertEqual(statuses["tts_preview"], "BLOCKED")
            self.assertEqual(statuses["stt"], "BLOCKED")

    def test_dry_run_default_when_confirm_live_false(self):
        with patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key-for-dryrun"}):
            report = live_validate.run_validation(
                checks=["tts_v4", "tts_preview"],
                confirm_live=False,
            )
            self.assertEqual(report["mode"], "dry_run")
            self.assertEqual(report["calls_used"], 0)
            statuses = {r["check_id"]: r["verification_status"] for r in report["records"]}
            self.assertEqual(statuses["tts_v4"], "NOT TESTED")
            self.assertEqual(statuses["tts_preview"], "BLOCKED")

    def test_redact_text_strips_bearer_and_subkey_and_env_secrets(self):
        with patch.dict(os.environ, {"SARVAM_API_KEY": "my-sarvam-key-99"}):
            raw = "Err Authorization: Bearer abc.def api_subscription_key=xyz my-sarvam-key-99"
            out = live_validate.redact_text(raw)
            self.assertNotIn("abc.def", out)
            self.assertNotIn("xyz", out)
            self.assertNotIn("my-sarvam-key-99", out)
            self.assertIn("[REDACTED]", out)

    def test_retry_policy_skips_4xx_errors(self):
        self.assertFalse(live_validate._is_retryable_status(401, RuntimeError("unauth")))
        self.assertFalse(live_validate._is_retryable_status(400, RuntimeError("bad")))
        self.assertTrue(live_validate._is_retryable_status(429, RuntimeError("rate")))
        self.assertTrue(live_validate._is_retryable_status(503, RuntimeError("down")))

    def test_telephone_loop_propagates_transcripts_across_3_rounds_and_scores_vs_original(self):
        wav_b64 = _make_wav_b64()
        seen_tts_texts = []
        stt_outputs = iter([
            "Your PNR 482910 confirmed for Rs 1450 at 6",
            "Your PNR 482910 confirmed Rs 1450",
            "Your PNR confirmed",
        ])

        def fake_tts(**kwargs):
            seen_tts_texts.append(kwargs["text"])
            return SimpleNamespace(audios=[wav_b64], request_id=f"tts_{len(seen_tts_texts)}")

        def fake_stt(**kwargs):
            return SimpleNamespace(transcript=next(stt_outputs), request_id="stt_ok")

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key-for-mock"}),
            patch("sarvamai.SarvamAI", return_value=_FakeSarvamAI(fake_tts, fake_stt)),
        ):
            report = live_validate.run_validation(
                checks=["tts_v4", "telephone"],
                confirm_live=True,
                max_calls=8,
                rounds=3,
                timeout_s=10.0,
                max_retries=0,
            )

        # Standalone tts_v4 uses original TTS_TEST_TEXT; telephone loop propagates R1 -> R2 -> R3
        self.assertEqual(
            seen_tts_texts,
            [
                live_validate.TTS_TEST_TEXT,
                live_validate.TTS_TEST_TEXT,
                "Your PNR 482910 confirmed for Rs 1450 at 6",
                "Your PNR 482910 confirmed Rs 1450",
            ],
        )
        summary = report["telephone_summary"]
        self.assertEqual(summary["metric_basis"], "original_reference")
        self.assertEqual(summary["rounds_completed"], 3)
        self.assertIsNone(summary["stopped_early_reason"])

        # Verify WER/CER match computation against original reference text
        exp_r2 = compute_metrics_and_diff(
            live_validate.TTS_TEST_TEXT, "Your PNR 482910 confirmed Rs 1450", []
        )
        self.assertEqual(summary["rounds"][1]["wer_vs_original"], exp_r2["wer"])
        self.assertEqual(summary["rounds"][1]["cer_vs_original"], exp_r2["cer"])

        # Ensure neither raw transcripts nor raw base64 WAV leak into the serialized report
        rendered = json.dumps(report)
        self.assertNotIn("Your PNR 482910 confirmed for Rs 1450 at 6", rendered)
        self.assertNotIn(wav_b64, rendered)
        self.assertNotIn("fake-key-for-mock", rendered)

    def test_telephone_loop_stops_on_empty_transcript(self):
        wav_b64 = _make_wav_b64()
        tts_calls = 0

        def fake_tts(**kwargs):
            nonlocal tts_calls
            tts_calls += 1
            return SimpleNamespace(audios=[wav_b64], request_id="tts_1")

        def fake_stt(**kwargs):
            return SimpleNamespace(transcript="   ", request_id="stt_empty")

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key-for-mock"}),
            patch("sarvamai.SarvamAI", return_value=_FakeSarvamAI(fake_tts, fake_stt)),
        ):
            report = live_validate.run_validation(
                checks=["telephone"],
                confirm_live=True,
                max_calls=8,
                rounds=3,
                max_retries=0,
            )

        self.assertEqual(tts_calls, 1)
        self.assertEqual(report["telephone_summary"]["rounds_completed"], 0)
        self.assertEqual(report["telephone_summary"]["stopped_early_reason"], "empty_transcript")

    def test_telephone_loop_stops_on_tts_failure(self):
        def fake_tts(**kwargs):
            raise RuntimeError("tts boom")

        def fake_stt(**kwargs):
            raise AssertionError("STT must not be called after TTS failure")

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key-for-mock"}),
            patch("sarvamai.SarvamAI", return_value=_FakeSarvamAI(fake_tts, fake_stt)),
        ):
            report = live_validate.run_validation(
                checks=["telephone"],
                confirm_live=True,
                max_calls=8,
                rounds=3,
                max_retries=0,
            )

        self.assertEqual(report["telephone_summary"]["rounds_completed"], 0)
        self.assertEqual(report["telephone_summary"]["stopped_early_reason"], "tts_failed")

    def test_telephone_loop_stops_on_stt_failure(self):
        wav_b64 = _make_wav_b64()

        def fake_tts(**kwargs):
            return SimpleNamespace(audios=[wav_b64], request_id="tts_1")

        def fake_stt(**kwargs):
            raise RuntimeError("stt boom")

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key-for-mock"}),
            patch("sarvamai.SarvamAI", return_value=_FakeSarvamAI(fake_tts, fake_stt)),
        ):
            report = live_validate.run_validation(
                checks=["telephone"],
                confirm_live=True,
                max_calls=8,
                rounds=3,
                max_retries=0,
            )

        self.assertEqual(report["telephone_summary"]["rounds_completed"], 0)
        self.assertEqual(report["telephone_summary"]["stopped_early_reason"], "stt_failed")

    def test_telephone_loop_respects_call_budget(self):
        wav_b64 = _make_wav_b64()
        calls = {"tts": 0, "stt": 0}

        def fake_tts(**kwargs):
            calls["tts"] += 1
            return SimpleNamespace(audios=[wav_b64], request_id="tts_1")

        def fake_stt(**kwargs):
            calls["stt"] += 1
            return SimpleNamespace(transcript="Round heard text", request_id="stt_1")

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key-for-mock"}),
            patch("sarvamai.SarvamAI", return_value=_FakeSarvamAI(fake_tts, fake_stt)),
        ):
            report = live_validate.run_validation(
                checks=["telephone"],
                confirm_live=True,
                max_calls=3,
                rounds=3,
                max_retries=0,
            )

        self.assertEqual(report["calls_used"], 3)
        self.assertEqual(calls, {"tts": 2, "stt": 1})
        self.assertEqual(report["telephone_summary"]["rounds_completed"], 1)
        self.assertEqual(report["telephone_summary"]["stopped_early_reason"], "budget_exhausted")

    def test_get_client_fails_closed_when_sdk_rejects_timeout(self):
        import sarvam_adapter

        def no_timeout_sdk(api_subscription_key=None):
            return SimpleNamespace()

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key"}),
            patch.object(sarvam_adapter, "SarvamAI", side_effect=no_timeout_sdk),
        ):
            with self.assertRaises(RuntimeError) as ctx:
                sarvam_adapter.get_client()
            self.assertIn("timeout", str(ctx.exception).lower())

    def test_sanitize_error_message_applies_shared_regex_redaction(self):
        import sarvam_adapter

        with patch.dict(os.environ, {"SARVAM_API_KEY": "real-sarvam-key"}):
            exc = RuntimeError(
                "Upstream failed Bearer tok.secret api_subscription_key=abc123 sk-1234567890abcdef real-sarvam-key"
            )
            out = sarvam_adapter.sanitize_error_message(exc)
            self.assertNotIn("tok.secret", out)
            self.assertNotIn("abc123", out)
            self.assertNotIn("sk-1234567890abcdef", out)
            self.assertNotIn("real-sarvam-key", out)
            self.assertIn("[REDACTED]", out)

    def test_translate_empty_output_fails_validation(self):
        fake = _FakeSarvamAI(lambda **kw: None, lambda **kw: None)
        fake.text = SimpleNamespace(
            translate=lambda **kw: SimpleNamespace(translated_text="   ", request_id="tr_empty")
        )
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key"}),
            patch("sarvamai.SarvamAI", return_value=fake),
        ):
            report = live_validate.run_validation(
                checks=["translate"], confirm_live=True, max_calls=2, max_retries=0
            )
        rec = report["records"][0]
        self.assertEqual(rec["outcome"], "error")
        self.assertEqual(rec["error_type"], "EmptyOutputError")
        self.assertEqual(rec["verification_status"], "NOT TESTED")

    def test_run_translate_rejects_empty_translation(self):
        import sarvam_adapter

        fake = SimpleNamespace(
            text=SimpleNamespace(
                translate=lambda **kw: SimpleNamespace(translated_text="", request_id="tr_0")
            )
        )
        with patch.object(sarvam_adapter, "get_client", return_value=fake):
            with self.assertRaises(RuntimeError):
                sarvam_adapter.run_translate("hello", target_language_code="hi-IN")

    def test_standalone_llm_uses_diff_fixture_and_rejects_empty_completion(self):
        seen_prompts = []

        def fake_completions(**kwargs):
            seen_prompts.append(kwargs["messages"][0]["content"])
            return SimpleNamespace(
                request_id="llm_empty",
                choices=[SimpleNamespace(message=SimpleNamespace(content="  "))],
            )

        fake = _FakeSarvamAI(lambda **kw: None, lambda **kw: None)
        fake.chat = SimpleNamespace(completions=fake_completions)
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key"}),
            patch("sarvamai.SarvamAI", return_value=fake),
        ):
            report = live_validate.run_validation(
                checks=["llm"], confirm_live=True, max_calls=2, max_retries=0
            )
        self.assertIn(live_validate.LLM_DIFF_FIXTURE, seen_prompts[0])
        self.assertNotEqual(live_validate.LLM_DIFF_FIXTURE, live_validate.TTS_TEST_TEXT)
        rec = report["records"][0]
        self.assertEqual(rec["outcome"], "error")
        self.assertEqual(rec["error_type"], "EmptyOutputError")
        self.assertEqual(rec["verification_status"], "NOT TESTED")

    def test_stt_rejects_unparseable_non_wav_audio(self):
        fake = _FakeSarvamAI(
            lambda **kw: SimpleNamespace(audios=[base64.b64encode(b"NOT_A_WAV").decode("ascii")], request_id="t1"),
            lambda **kw: (_ for _ in ()).throw(AssertionError("STT must not be called for non-WAV")),
        )
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key"}),
            patch("sarvamai.SarvamAI", return_value=fake),
        ):
            report = live_validate.run_validation(
                checks=["tts_v4", "stt"], confirm_live=True, max_calls=4, max_retries=0
            )
        stt_rec = next(r for r in report["records"] if r["check_id"] == "stt")
        tts_rec = next(r for r in report["records"] if r["check_id"] == "tts_v4")
        self.assertEqual(tts_rec["verification_status"], "NOT TESTED")
        self.assertEqual(tts_rec["error_type"], "InvalidAudioError")
        self.assertEqual(stt_rec["verification_status"], "BLOCKED")
        self.assertEqual(stt_rec["outcome"], "blocked")

    def test_stt_rejects_empty_transcript_not_verified_live(self):
        wav_b64 = _make_wav_b64()
        fake = _FakeSarvamAI(
            lambda **kw: SimpleNamespace(audios=[wav_b64], request_id="tts_ok"),
            lambda **kw: SimpleNamespace(transcript="   ", request_id="stt_empty"),
        )
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key"}),
            patch("sarvamai.SarvamAI", return_value=fake),
        ):
            report = live_validate.run_validation(
                checks=["tts_v4", "stt"], confirm_live=True, max_calls=4, max_retries=0
            )
        stt_rec = next(r for r in report["records"] if r["check_id"] == "stt")
        self.assertEqual(stt_rec["verification_status"], "NOT TESTED")
        self.assertEqual(stt_rec["outcome"], "error")
        self.assertEqual(stt_rec["error_type"], "EmptyOutputError")

    def test_locale_batches_d1_to_d4_dry_run_counts_and_fallbacks(self):
        expected = {
            "D1": (10, 793, 793, 20),
            "D2": (4, 310, 310, 8),
            "D3": (3, 226, 227, 6),
            "D4": (2, 116, 116, 4),
        }
        with patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key"}):
            for batch, (count, raw_c, nfc_c, worst) in expected.items():
                report = live_validate.run_locale_batch(
                    batch=batch, confirm_live=False, max_retries=0
                )
                self.assertEqual(report["mode"], "dry_run")
                self.assertEqual(report["calls_used"], 0)
                self.assertEqual(report["fixture_count"], count)
                self.assertEqual(report["total_raw_chars"], raw_c)
                self.assertEqual(report["total_nfc_chars"], nfc_c)
                self.assertEqual(report["worst_case_calls"], worst)
                for fx in report["fixtures"]:
                    if fx["language"] in ("en-IN", "hi-IN"):
                        self.assertFalse(fx["speaker_is_fallback"])
                    else:
                        self.assertTrue(fx["speaker_is_fallback"])
                        self.assertTrue(fx["speaker_fallback_note"])

    def test_locale_batch_stops_on_budget_exhaustion_and_empty_transcript(self):
        wav_b64 = _make_wav_b64()
        calls = {"tts": 0, "stt": 0}

        def fake_tts(**kw):
            calls["tts"] += 1
            return SimpleNamespace(audios=[wav_b64], request_id=f"bt_{calls['tts']}")

        def fake_stt(**kw):
            calls["stt"] += 1
            return SimpleNamespace(transcript="ok text", request_id=f"bs_{calls['stt']}")

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key"}),
            patch("sarvamai.SarvamAI", return_value=_FakeSarvamAI(fake_tts, fake_stt)),
        ):
            r_budget = live_validate.run_locale_batch(
                batch="D4", confirm_live=True, max_calls=3, max_retries=0
            )
        self.assertEqual(r_budget["calls_used"], 3)
        self.assertEqual(r_budget["completed_fixtures"], 1)
        self.assertEqual(r_budget["stopped_early_reason"], "budget_exhausted")

        def empty_stt(**kw):
            return SimpleNamespace(transcript="  ", request_id="bs_empty")

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "fake-key"}),
            patch("sarvamai.SarvamAI", return_value=_FakeSarvamAI(fake_tts, empty_stt)),
        ):
            r_empty = live_validate.run_locale_batch(
                batch="D4", confirm_live=True, max_calls=4, max_retries=0
            )
        self.assertEqual(r_empty["completed_fixtures"], 0)
        self.assertEqual(r_empty["stopped_early_reason"], "empty_transcript")


if __name__ == "__main__":
    unittest.main()
