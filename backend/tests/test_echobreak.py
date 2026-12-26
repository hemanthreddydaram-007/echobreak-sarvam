import base64
import io
import os
import sys
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from drift_eval import categorize_error, compute_metrics_and_diff, inspect_wav_metadata, normalize_for_metrics
import history_store
import main as api_main


def make_test_wav_b64(duration_s: float = 0.2, rate: int = 16000) -> str:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(b"\x00\x00" * int(rate * duration_s))
    return base64.b64encode(buf.getvalue()).decode("ascii")


class DriftEvalTests(unittest.TestCase):
    def test_normalize_preserves_indic_matras(self):
        self.assertEqual(normalize_for_metrics("మీ, train ticket!"), "మీ train ticket")

    def test_time_marker_loss_is_critical(self):
        res = categorize_error("delete", "am", "")
        self.assertEqual(res["category"], "time_marker_loss")
        self.assertEqual(res["severity"], "critical")
        self.assertFalse(res["is_harmless_candidate"])

    def test_currency_format_is_harmless_candidate(self):
        res = categorize_error("replace", "rs 400", "₹400")
        self.assertEqual(res["category"], "currency_format")
        self.assertTrue(res["is_harmless_candidate"])

    def test_number_change_is_critical(self):
        res = categorize_error("replace", "651209", "651299")
        self.assertEqual(res["category"], "number_or_date_change")
        self.assertEqual(res["severity"], "critical")
        self.assertFalse(res["is_harmless_candidate"])

    def test_pronoun_flip_is_high_severity(self):
        res = categorize_error("replace", "మీ", "నా")
        self.assertEqual(res["category"], "pronoun_change")
        self.assertEqual(res["severity"], "high")
        self.assertFalse(res["is_harmless_candidate"])

    def test_script_normalization_is_harmless_candidate(self):
        res = categorize_error("replace", "mee", "మీ")
        self.assertEqual(res["category"], "script_normalization")
        self.assertTrue(res["is_harmless_candidate"])

    def test_compute_metrics_and_diff_categorizes_errors(self):
        words = [
            {"text": "మీ", "start": 0.0, "end": 0.3},
            {"text": "train", "start": 0.3, "end": 0.6},
            {"text": "7:15", "start": 0.6, "end": 1.0},
        ]
        metrics = compute_metrics_and_diff("Mee train 7:15 AM", "మీ train 7:15", words)
        cats = [e["category"] for e in metrics["errors"]]
        self.assertIn("script_normalization", cats)
        self.assertIn("time_marker_loss", cats)
        self.assertGreaterEqual(metrics["harmless_candidate_count"], 1)
        self.assertGreaterEqual(metrics["critical_or_high_count"], 1)

    def test_inspect_wav_metadata_reads_real_headers(self):
        b64 = make_test_wav_b64(duration_s=0.25, rate=16000)
        meta = inspect_wav_metadata(b64)
        self.assertEqual(meta["format"], "wav")
        self.assertEqual(meta["sample_rate_hz"], 16000)
        self.assertEqual(meta["channels"], 1)
        self.assertAlmostEqual(meta["duration_seconds"], 0.25, places=2)


class ApiIntegrationTests(unittest.TestCase):
    def setUp(self):
        from fastapi.testclient import TestClient

        self.tmp_dir = tempfile.TemporaryDirectory()
        self.orig_hist = history_store.HISTORY_FILE
        self.orig_eval = history_store.EVALUATIONS_FILE
        history_store.HISTORY_FILE = Path(self.tmp_dir.name) / "history.json"
        history_store.EVALUATIONS_FILE = Path(self.tmp_dir.name) / "evaluations.json"
        self.client = TestClient(api_main.app)

    def tearDown(self):
        history_store.HISTORY_FILE = self.orig_hist
        history_store.EVALUATIONS_FILE = self.orig_eval
        self.tmp_dir.cleanup()

    def test_health_and_status_do_not_leak_secrets(self):
        with patch.dict(os.environ, {"SARVAM_API_KEY": "super-secret-value-123"}):
            r = self.client.get("/api/status")
            self.assertEqual(r.status_code, 200)
            body = r.text
            self.assertNotIn("super-secret-value-123", body)
            data = r.json()
            self.assertTrue(data["api_key_configured"])
            self.assertIn("preview_tts_status", data)

    def test_cases_reports_coverage_matrix(self):
        r = self.client.get("/api/cases")
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertEqual(len(data["cases"]), 19)
        self.assertEqual(len(data["coverage"]), 11)
        self.assertTrue(all(c["status"] == "NOT TESTED" for c in data["coverage"]))

    def test_validation_rejects_bad_language_and_model(self):
        r1 = self.client.post(
            "/api/telephone",
            json={"text": "hello", "language": "xx-YY", "model": "bulbul:v4-flash"},
        )
        self.assertEqual(r1.status_code, 422)

        r2 = self.client.post(
            "/api/telephone",
            json={"text": "hello", "language": "en-IN", "model": "fake-preview-99"},
        )
        self.assertEqual(r2.status_code, 422)

    def test_telephone_history_human_eval_and_exports(self):
        fake_wav = make_test_wav_b64(0.15, 16000)
        with (
            patch.object(
                api_main,
                "run_tts",
                return_value={
                    "audio_base64": fake_wav,
                    "latency_ms": 120.5,
                    "model": "bulbul:v4-flash",
                    "model_tier": "production",
                    "speaker": "simran_en_customer",
                    "request_id": "req_tts_unit_1",
                },
            ),
            patch.object(
                api_main,
                "run_stt",
                return_value={
                    "transcript": "Mee train 7:15",
                    "words": [{"text": "Mee", "start": 0.0, "end": 0.2}],
                    "latency_ms": 95.2,
                    "request_id": "req_stt_unit_1",
                },
            ),
            patch.object(api_main, "get_cached", return_value=None),
            patch.object(api_main, "set_cached"),
        ):
            r = self.client.post(
                "/api/telephone",
                json={
                    "text": "Mee train 7:15 AM",
                    "language": "te-IN",
                    "model": "bulbul:v4-flash",
                    "rounds": 1,
                    "use_cache": False,
                },
            )
            self.assertEqual(r.status_code, 200)
            payload = r.json()
            test_id = payload["test_id"]
            self.assertEqual(payload["rounds"][0]["tts_request_id"], "req_tts_unit_1")
            self.assertEqual(payload["rounds"][0]["audio_metadata"]["sample_rate_hz"], 16000)

            # History
            h = self.client.get("/api/history")
            self.assertEqual(h.status_code, 200)
            self.assertEqual(len(h.json()["items"]), 1)

            # Human evaluation (separate from automated)
            ev = self.client.post(
                "/api/evaluations",
                json={
                    "test_id": test_id,
                    "round_or_run": 1,
                    "verdict": "confirmed_real",
                    "pronunciation_rating": 4,
                    "intelligibility_rating": 3,
                    "reviewer": "qa_tester",
                    "comment": "AM marker was genuinely dropped in audio.",
                },
            )
            self.assertEqual(ev.status_code, 200)
            self.assertEqual(ev.json()["source"], "human_reviewer")

            # Exports
            ej = self.client.get(f"/api/export/{test_id}?format=json")
            self.assertEqual(ej.status_code, 200)
            self.assertEqual(len(ej.json()["human_evaluations"]), 1)

            ec = self.client.get(f"/api/export/{test_id}?format=csv")
            self.assertEqual(ec.status_code, 200)
            self.assertIn("text/csv", ec.headers["content-type"])
            self.assertIn(test_id, ec.text)

            em = self.client.get(f"/api/export/{test_id}?format=markdown")
            self.assertEqual(em.status_code, 200)
            self.assertIn("Human Evaluations", em.text)

    def test_compare_models_returns_deltas(self):
        fake_wav = make_test_wav_b64(0.1, 16000)

        def fake_tts(**kwargs):
            return {
                "audio_base64": fake_wav,
                "latency_ms": 200.0 if kwargs["model"] == "bulbul:v3" else 110.0,
                "model": kwargs["model"],
                "model_tier": "production",
                "speaker": kwargs["speaker"],
                "request_id": f"tts_{kwargs['model']}",
            }

        with (
            patch.object(api_main, "run_tts", side_effect=fake_tts),
            patch.object(
                api_main,
                "run_stt",
                return_value={
                    "transcript": "Your PNR 482910",
                    "words": [],
                    "latency_ms": 80.0,
                    "request_id": "stt_1",
                },
            ),
            patch.object(api_main, "get_cached", return_value=None),
            patch.object(api_main, "set_cached"),
        ):
            r = self.client.post(
                "/api/compare",
                json={
                    "text": "Your PNR 482910",
                    "language": "en-IN",
                    "baseline_model": "bulbul:v3",
                    "candidate_model": "bulbul:v4-flash",
                    "rounds": 1,
                    "use_cache": False,
                },
            )
            self.assertEqual(r.status_code, 200)
            d = r.json()["deltas"]
            self.assertEqual(d["tts_latency_delta_ms"], -90.0)


if __name__ == "__main__":
    unittest.main()
