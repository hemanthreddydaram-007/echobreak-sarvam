import base64
import io
import os
import sys
import tempfile
import time
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from drift_eval import categorize_error, compute_metrics_and_diff, inspect_wav_metadata, normalize_for_metrics
import cache_store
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


class IsolatedStoreMixin:
    def _setup_isolated_stores(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        d = Path(self.tmp_dir.name)
        self._orig_files = (
            history_store.DEMO_HISTORY_FILE,
            history_store.DEMO_EVALUATIONS_FILE,
            history_store.REVIEWER_HISTORY_FILE,
            history_store.REVIEWER_EVALUATIONS_FILE,
        )
        history_store.DEMO_HISTORY_FILE = d / "demo_history.json"
        history_store.DEMO_EVALUATIONS_FILE = d / "demo_evaluations.json"
        history_store.REVIEWER_HISTORY_FILE = d / "reviewer_history.json"
        history_store.REVIEWER_EVALUATIONS_FILE = d / "reviewer_evaluations.json"

    def _teardown_isolated_stores(self):
        (
            history_store.DEMO_HISTORY_FILE,
            history_store.DEMO_EVALUATIONS_FILE,
            history_store.REVIEWER_HISTORY_FILE,
            history_store.REVIEWER_EVALUATIONS_FILE,
        ) = self._orig_files
        self.tmp_dir.cleanup()


class DriftEvalTests(unittest.TestCase):
    def test_normalize_preserves_indic_matras(self):
        self.assertEqual(normalize_for_metrics("మీ, train ticket!"), "మీ train ticket")

    def test_time_marker_loss_is_critical(self):
        res = categorize_error("delete", "am", "")
        self.assertEqual(res["category"], "time_marker_loss")
        self.assertEqual(res["severity"], "critical")
        self.assertFalse(res["is_harmless_candidate"])

    def test_attached_time_marker_loss_is_critical(self):
        res = categorize_error("replace", "7pm", "7")
        self.assertEqual(res["category"], "time_marker_loss")
        self.assertEqual(res["severity"], "critical")
        self.assertFalse(res["is_harmless_candidate"])

    def test_indic_currency_word_expansion_requires_verification(self):
        res = categorize_error("replace", "rs 400", "चार सौ रुपये")
        self.assertEqual(res["category"], "currency_format")
        self.assertEqual(res["severity"], "warning")
        self.assertFalse(res["is_harmless_candidate"])

    def test_currency_format_is_harmless_candidate(self):
        res = categorize_error("replace", "rs 400", "₹400")
        self.assertEqual(res["category"], "currency_format")
        self.assertTrue(res["is_harmless_candidate"])

    def test_currency_word_expansion_requires_listening_verification(self):
        res = categorize_error("replace", "rs 400", "five hundred rupees")
        self.assertEqual(res["category"], "currency_format")
        self.assertEqual(res["severity"], "warning")
        self.assertFalse(res["is_harmless_candidate"])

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

    def test_cross_script_pronoun_flip_is_high_severity(self):
        res = categorize_error("replace", "mee", "నా")
        self.assertEqual(res["category"], "pronoun_change")
        self.assertEqual(res["severity"], "high")
        self.assertFalse(res["is_harmless_candidate"])

    def test_multi_number_currency_not_conflated(self):
        res = categorize_error("replace", "rs 1 20", "rs 12 0")
        self.assertNotEqual(res["category"], "currency_format")
        self.assertFalse(res["is_harmless_candidate"])

    def test_nfc_normalization_for_indic(self):
        import unicodedata

        composed = "क़"
        decomposed = unicodedata.normalize("NFD", composed)
        self.assertEqual(normalize_for_metrics(composed), normalize_for_metrics(decomposed))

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


class ApiIntegrationTests(IsolatedStoreMixin, unittest.TestCase):
    def setUp(self):
        from fastapi.testclient import TestClient

        self._setup_isolated_stores()
        self.client = TestClient(api_main.app)

    def tearDown(self):
        self._teardown_isolated_stores()

    def test_health_and_status_do_not_leak_secrets(self):
        with patch.dict(
            os.environ,
            {"SARVAM_API_KEY": "super-secret-value-123", "ADMIN_API_TOKEN": "admin-secret-xyz"},
        ):
            h = self.client.get("/health")
            self.assertEqual(h.status_code, 200)
            self.assertEqual(h.json()["version"], "0.3.0")
            self.assertNotIn("super-secret-value-123", h.text)
            self.assertNotIn("admin-secret-xyz", h.text)

            r = self.client.get("/api/status")
            self.assertEqual(r.status_code, 200)
            self.assertNotIn("super-secret-value-123", r.text)
            self.assertNotIn("admin-secret-xyz", r.text)
            data = r.json()
            self.assertTrue(data["api_key_configured"])
            self.assertTrue(data["access_control"]["admin_auth_configured"])
            self.assertFalse(data["access_control"]["reviewer_identity_verified"])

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

    def test_translate_validation_and_error_redaction(self):
        # Whitespace-only -> 400
        self.assertEqual(
            self.client.post(
                "/api/translate",
                json={"text": "   ", "target_language_code": "hi-IN"},
            ).status_code,
            400,
        )
        # Invalid source_language_code -> 422
        self.assertEqual(
            self.client.post(
                "/api/translate",
                json={"text": "hello", "source_language_code": "xx-YY", "target_language_code": "hi-IN"},
            ).status_code,
            422,
        )
        # Invalid mode -> 422
        self.assertEqual(
            self.client.post(
                "/api/translate",
                json={"text": "hello", "target_language_code": "hi-IN", "mode": "bogus-mode"},
            ).status_code,
            422,
        )
        # Oversized (> 1000 chars) -> 422
        self.assertEqual(
            self.client.post(
                "/api/translate",
                json={"text": "a" * 1001, "target_language_code": "hi-IN"},
            ).status_code,
            422,
        )
        # Valid mocked call
        with (
            patch.object(api_main, "get_cached", return_value=None),
            patch.object(api_main, "set_cached"),
            patch.object(
                api_main,
                "run_translate",
                return_value={
                    "translated_text": "नमस्ते 4829",
                    "source_language_code": "en-IN",
                    "target_language_code": "hi-IN",
                    "model": "mayura:v1",
                    "mode": "code-mixed",
                    "output_script": None,
                    "latency_ms": 140.2,
                    "request_id": "tr_mock_1",
                },
            ),
        ):
            ok = self.client.post(
                "/api/translate",
                json={"text": "Hello 4829", "source_language_code": "en-IN", "target_language_code": "hi-IN"},
            )
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(ok.json()["request_id"], "tr_mock_1")
            self.assertFalse(ok.json()["cached"])

        # SDK failure -> 502 with secret redacted
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "secret-tr-key-123"}),
            patch.object(api_main, "get_cached", return_value=None),
            patch.object(api_main, "run_translate", side_effect=RuntimeError("fail secret-tr-key-123")),
        ):
            err = self.client.post(
                "/api/translate",
                json={"text": "Hello 4829", "target_language_code": "hi-IN"},
            )
            self.assertEqual(err.status_code, 502)
            self.assertNotIn("secret-tr-key-123", err.text)
            self.assertIn("[REDACTED]", err.text)

    def test_analyze_drift_with_meta_captures_latency_and_request_id(self):
        import sarvam_adapter
        from types import SimpleNamespace

        fake_client = SimpleNamespace(
            chat=SimpleNamespace(
                completions=lambda **kwargs: SimpleNamespace(
                    request_id="llm_meta_1",
                    choices=[SimpleNamespace(message=SimpleNamespace(content="- mock bullet"))],
                )
            )
        )
        with patch.object(sarvam_adapter, "get_client", return_value=fake_client):
            meta = sarvam_adapter.analyze_drift_with_meta("orig", ["heard"])
            self.assertEqual(meta["text"], "- mock bullet")
            self.assertEqual(meta["request_id"], "llm_meta_1")
            self.assertEqual(meta["model"], "sarvam-105b")
            self.assertIsInstance(meta["latency_ms"], float)

    def test_analyze_endpoint_returns_metadata_and_redacts_errors(self):
        with (
            patch.object(api_main, "get_cached", return_value=None),
            patch.object(api_main, "set_cached"),
            patch.object(
                api_main,
                "analyze_drift_with_meta",
                return_value={
                    "text": "- AM marker dropped",
                    "model": "sarvam-105b",
                    "latency_ms": 210.5,
                    "request_id": "llm_api_1",
                },
            ),
        ):
            r = self.client.post(
                "/api/analyze",
                json={"original": "7:15 AM", "heard": ["7:15"], "use_cache": False},
            )
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertEqual(body["text"], "- AM marker dropped")
            self.assertEqual(body["model"], "sarvam-105b")
            self.assertEqual(body["request_id"], "llm_api_1")
            self.assertEqual(body["latency_ms"], 210.5)

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "secret-llm-key-77"}),
            patch.object(api_main, "get_cached", return_value=None),
            patch.object(
                api_main,
                "analyze_drift_with_meta",
                side_effect=RuntimeError("boom secret-llm-key-77"),
            ),
        ):
            err = self.client.post(
                "/api/analyze",
                json={"original": "7:15 AM", "heard": ["7:15"], "use_cache": False},
            )
            self.assertEqual(err.status_code, 502)
            self.assertNotIn("secret-llm-key-77", err.text)
            self.assertIn("[REDACTED]", err.text)

    def test_bug_check_recurrence_and_markdown_report(self):
        fake_wav = make_test_wav_b64(0.1, 16000)
        stt_seq = iter(["Mee train 7:15", "Mee train 7:15", "Mee train 7:15 AM"])
        with (
            patch.object(api_main, "get_cached", return_value=None),
            patch.object(api_main, "set_cached"),
            patch.object(
                api_main,
                "run_tts",
                return_value={
                    "audio_base64": fake_wav,
                    "latency_ms": 100.0,
                    "model": "bulbul:v4-flash",
                    "model_tier": "production",
                    "speaker": "simran_en_customer",
                    "request_id": "tts_bug_1",
                },
            ),
            patch.object(
                api_main,
                "run_stt",
                side_effect=lambda **kw: {
                    "transcript": next(stt_seq),
                    "words": [],
                    "latency_ms": 80.0,
                    "request_id": "stt_bug_1",
                },
            ),
        ):
            r = self.client.post(
                "/api/bug",
                json={
                    "text": "Mee train 7:15 AM",
                    "language": "te-IN",
                    "model": "bulbul:v4-flash",
                    "runs": 3,
                    "use_cache": False,
                },
            )
            self.assertEqual(r.status_code, 200)
            data = r.json()
            self.assertTrue(data["voice_suspect"])
            self.assertIn("2/3", data["report"])
            self.assertIn("stt_bug_1", data["report"])

    def test_baseline_save_with_bearer_and_list(self):
        orig_file = api_main.BASELINES_FILE
        api_main.BASELINES_FILE = Path(self.tmp_dir.name) / "baselines.json"
        try:
            with (
                patch.dict(os.environ, {"ADMIN_API_TOKEN": "tok-base-1"}),
                patch.object(
                    api_main,
                    "run_stt_bytes",
                    return_value={
                        "transcript": "hello world",
                        "words": [],
                        "latency_ms": 50.0,
                        "request_id": "stt_base_1",
                    },
                ),
            ):
                r = self.client.post(
                    "/api/baseline",
                    data={"text": "hello world", "language": "en-IN", "case_id": "c1", "save": "true"},
                    files={"audio": ("sample.wav", b"RIFFdemo", "audio/wav")},
                    headers={"Authorization": "Bearer tok-base-1"},
                )
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.json()["wer"], 0.0)
                listed = self.client.get("/api/baselines")
                self.assertEqual(listed.status_code, 200)
                self.assertEqual(len(listed.json()["baselines"]), 1)
        finally:
            api_main.BASELINES_FILE = orig_file

    def test_telephone_demo_flow_history_eval_and_exports(self):
        fake_wav = make_test_wav_b64(0.15, 16000)
        with (
            patch.dict(os.environ, {"ADMIN_API_TOKEN": "admin-tok", "DEMO_MODE": "true"}),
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
            self.assertEqual(payload["storage_scope"], "demo")
            self.assertFalse(payload["access_authenticated"])

            # Demo history contains it; reviewer history does NOT
            dh = self.client.get("/api/demo/history")
            self.assertEqual(dh.status_code, 200)
            self.assertEqual(len(dh.json()["items"]), 1)
            rh = self.client.get("/api/history", headers={"Authorization": "Bearer admin-tok"})
            self.assertEqual(rh.status_code, 200)
            self.assertEqual(len(rh.json()["items"]), 0)

            # Demo evaluation remains explicitly unverified
            ev = self.client.post(
                "/api/demo/evaluations",
                json={
                    "test_id": test_id,
                    "round_or_run": 1,
                    "verdict": "confirmed_real",
                    "pronunciation_rating": 4,
                    "intelligibility_rating": 3,
                    "reviewer": "demo_visitor",
                    "comment": "Testing demo eval isolation.",
                },
            )
            self.assertEqual(ev.status_code, 200)
            self.assertFalse(ev.json()["access_authenticated"])
            self.assertFalse(ev.json()["reviewer_identity_verified"])
            self.assertFalse(ev.json()["reviewer_verified"])
            self.assertEqual(ev.json()["source"], "public_demo_unverified")

            # Demo exports are clearly labelled unverified
            ej = self.client.get(f"/api/demo/export/{test_id}?format=json")
            self.assertEqual(ej.status_code, 200)
            self.assertTrue(ej.json()["unverified_export"])

            ec = self.client.get(f"/api/demo/export/{test_id}?format=csv")
            self.assertEqual(ec.status_code, 200)
            self.assertIn("UNVERIFIED_PUBLIC_DEMO", ec.text)

            em = self.client.get(f"/api/demo/export/{test_id}?format=markdown")
            self.assertEqual(em.status_code, 200)
            self.assertIn("UNVERIFIED PUBLIC DEMO EXPORT", em.text)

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
            self.assertEqual(r.json()["deltas"]["tts_latency_delta_ms"], -90.0)
            self.assertTrue(any("Speakers differ" in w for w in r.json()["warnings"]))


class AccessControlAndIsolationTests(IsolatedStoreMixin, unittest.TestCase):
    def setUp(self):
        from fastapi.testclient import TestClient

        self._setup_isolated_stores()
        history_store.save_test_run(
            {
                "test_id": "rev-secret-run-1",
                "timestamp": "2026-12-26T00:00:00+00:00",
                "run_type": "telephone",
                "original": "Private reviewer sentence",
                "language": "en-IN",
                "model": "bulbul:v4-flash",
                "rounds": [],
            },
            scope="reviewer",
        )
        history_store.save_evaluation(
            {
                "test_id": "rev-secret-run-1",
                "verdict": "confirmed_real",
                "reviewer": "rev_label",
                "access_authenticated": True,
                "reviewer_identity_verified": False,
                "reviewer_verified": False,
            },
            scope="reviewer",
        )
        self.client = TestClient(api_main.app)

    def tearDown(self):
        self._teardown_isolated_stores()

    def test_public_users_cannot_access_reviewer_endpoints_even_in_demo_mode(self):
        with patch.dict(os.environ, {"ADMIN_API_TOKEN": "top-secret-admin-tok", "DEMO_MODE": "true"}):
            self.assertEqual(self.client.get("/api/history").status_code, 401)
            self.assertEqual(self.client.get("/api/history/rev-secret-run-1").status_code, 401)
            self.assertEqual(self.client.get("/api/evaluations").status_code, 401)
            self.assertEqual(self.client.delete("/api/history/rev-secret-run-1").status_code, 401)
            self.assertEqual(self.client.get("/api/export/rev-secret-run-1?format=json").status_code, 401)
            self.assertEqual(self.client.post("/api/cache/prune").status_code, 401)
            self.assertEqual(
                self.client.post(
                    "/api/evaluations",
                    json={"test_id": "rev-secret-run-1", "verdict": "confirmed_real"},
                    headers={"Authorization": "Bearer wrong-token"},
                ).status_code,
                401,
            )

    def test_demo_endpoints_cannot_cross_into_reviewer_storage(self):
        with patch.dict(os.environ, {"ADMIN_API_TOKEN": "top-secret-admin-tok", "DEMO_MODE": "true"}):
            dh = self.client.get("/api/demo/history")
            self.assertEqual(dh.status_code, 200)
            self.assertEqual(dh.headers.get("x-echobreak-demo-mode"), "true")
            self.assertNotIn("rev-secret-run-1", dh.text)

            de = self.client.get("/api/demo/evaluations")
            self.assertEqual(de.status_code, 200)
            self.assertNotIn("rev-secret-run-1", de.text)

            self.assertEqual(self.client.get("/api/demo/export/rev-secret-run-1").status_code, 404)
            self.assertEqual(
                self.client.post(
                    "/api/demo/evaluations",
                    json={"test_id": "rev-secret-run-1", "verdict": "confirmed_real"},
                ).status_code,
                404,
            )

    def test_valid_shared_token_does_not_claim_verified_identity(self):
        with patch.dict(os.environ, {"ADMIN_API_TOKEN": "top-secret-admin-tok"}):
            headers = {"Authorization": "Bearer top-secret-admin-tok"}
            ev = self.client.post(
                "/api/evaluations",
                json={"test_id": "rev-secret-run-1", "verdict": "confirmed_real", "reviewer": "lead"},
                headers=headers,
            )
            self.assertEqual(ev.status_code, 200)
            body = ev.json()
            self.assertTrue(body["access_authenticated"])
            self.assertFalse(body["reviewer_identity_verified"])
            self.assertFalse(body["reviewer_verified"])
            self.assertEqual(body["auth_mode"], "shared_admin_token")

            # Authenticated export works and does not leak token
            exp = self.client.get("/api/export/rev-secret-run-1?format=json", headers=headers)
            self.assertEqual(exp.status_code, 200)
            self.assertNotIn("top-secret-admin-tok", exp.text)

            # Authenticated delete works
            self.assertEqual(
                self.client.delete("/api/history/rev-secret-run-1", headers=headers).status_code,
                200,
            )

    def test_reviewer_endpoints_fail_closed_when_token_unset(self):
        with patch.dict(os.environ, {"ADMIN_API_TOKEN": "", "DEMO_MODE": "true"}):
            self.assertEqual(self.client.get("/api/history").status_code, 403)
            self.assertEqual(self.client.get("/api/evaluations").status_code, 403)
            self.assertEqual(self.client.get("/api/export/rev-secret-run-1").status_code, 403)
            self.assertEqual(self.client.delete("/api/history/rev-secret-run-1").status_code, 403)
            self.assertEqual(self.client.post("/api/cache/prune").status_code, 403)

    def test_demo_store_delete_always_rejected(self):
        with self.assertRaises(PermissionError):
            history_store.delete_test_run("anything", scope="demo")

    def test_legacy_x_echobreak_token_header_rejected(self):
        with patch.dict(os.environ, {"ADMIN_API_TOKEN": "top-secret-admin-tok", "DEMO_MODE": "true"}):
            # Legacy header alone must fail with 401
            self.assertEqual(
                self.client.get(
                    "/api/history",
                    headers={"X-EchoBreak-Token": "top-secret-admin-tok"},
                ).status_code,
                401,
            )
            self.assertEqual(
                self.client.get(
                    "/api/export/rev-secret-run-1?format=json",
                    headers={"X-EchoBreak-Token": "top-secret-admin-tok"},
                ).status_code,
                401,
            )
            # Supplying valid legacy header must NOT override an invalid Bearer token
            self.assertEqual(
                self.client.get(
                    "/api/history",
                    headers={
                        "Authorization": "Bearer wrong-token",
                        "X-EchoBreak-Token": "top-secret-admin-tok",
                    },
                ).status_code,
                401,
            )
            # Non-Bearer Authorization scheme must also fail with 401
            self.assertEqual(
                self.client.get(
                    "/api/history",
                    headers={"Authorization": "Basic top-secret-admin-tok"},
                ).status_code,
                401,
            )
            # Valid Bearer token succeeds and keeps identity unverified
            ok = self.client.get(
                "/api/history",
                headers={"Authorization": "Bearer top-secret-admin-tok"},
            )
            self.assertEqual(ok.status_code, 200)
            self.assertTrue(ok.json()["access_authenticated"])
            self.assertFalse(ok.json()["reviewer_identity_verified"])

    def test_non_ascii_bearer_token_returns_401_not_500(self):
        with patch.dict(os.environ, {"ADMIN_API_TOKEN": "top-secret-admin-tok"}):
            # TestClient encodes latin-1; verify helper directly with non-ASCII UTF-8 bytes
            from types import SimpleNamespace

            req = SimpleNamespace(headers={"authorization": "Bearer tökén-नमस्ते"})
            self.assertFalse(api_main._has_valid_admin_token(req))

    def test_baseline_save_requires_reviewer_auth(self):
        with patch.dict(os.environ, {"ADMIN_API_TOKEN": "top-secret-admin-tok"}):
            r = self.client.post(
                "/api/baseline",
                data={"text": "hello", "language": "en-IN", "save": "true"},
                files={"audio": ("test.wav", b"RIFFdemo", "audio/wav")},
            )
            self.assertEqual(r.status_code, 401)

    def test_csv_export_neutralizes_formula_injection(self):
        csv_text = history_store.test_run_to_csv(
            {
                "test_id": "csv-test-1",
                "timestamp": "2026-12-26T00:00:00+00:00",
                "run_type": "telephone",
                "original": "=HYPERLINK(\"http://evil\")",
                "rounds": [
                    {
                        "round": 1,
                        "input": "=SUM(A1:A2)",
                        "heard": "+CMD|' /C calc'!A0",
                    }
                ],
            },
            [],
            scope="demo",
        )
        self.assertIn("'=SUM(A1:A2)", csv_text)
        self.assertIn("'+CMD", csv_text)


class ProxyAndRateLimitTests(unittest.TestCase):
    def _make_req(self, client_host: str, xff: str = ""):
        from types import SimpleNamespace

        headers = {"x-forwarded-for": xff} if xff else {}
        return SimpleNamespace(client=SimpleNamespace(host=client_host), headers=headers)

    def test_ignores_xff_when_trusted_proxy_count_zero(self):
        with patch.dict(os.environ, {"TRUSTED_PROXY_COUNT": "0"}):
            req = self._make_req("203.0.113.10", "1.2.3.4, 5.6.7.8")
            self.assertEqual(api_main._client_ip(req), "203.0.113.10")

    def test_rightmost_hop_defeats_spoofed_prepended_xff(self):
        with patch.dict(os.environ, {"TRUSTED_PROXY_COUNT": "1"}):
            req = self._make_req("10.0.0.1", "9.9.9.9, 198.51.100.42")
            self.assertEqual(api_main._client_ip(req), "198.51.100.42")

    def test_malformed_xff_falls_back_to_client_host(self):
        with patch.dict(os.environ, {"TRUSTED_PROXY_COUNT": "1"}):
            req = self._make_req("10.0.0.1", "not-an-ip-address")
            self.assertEqual(api_main._client_ip(req), "10.0.0.1")

    def test_spoofed_xff_cannot_bypass_rate_limit(self):
        from fastapi import HTTPException

        orig_limiter = api_main.rate_limiter
        api_main.rate_limiter = cache_store.SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
        try:
            with patch.dict(os.environ, {"TRUSTED_PROXY_COUNT": "0"}):
                api_main.enforce_rate_limit(self._make_req("203.0.113.5", "1.1.1.1"))
                api_main.enforce_rate_limit(self._make_req("203.0.113.5", "2.2.2.2"))
                with self.assertRaises(HTTPException) as ctx:
                    api_main.enforce_rate_limit(self._make_req("203.0.113.5", "3.3.3.3"))
                self.assertEqual(ctx.exception.status_code, 429)
        finally:
            api_main.rate_limiter = orig_limiter


class CacheRetentionTests(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.orig_cache_dir = cache_store.CACHE_DIR
        cache_store.CACHE_DIR = Path(self.tmp_dir.name)

    def tearDown(self):
        cache_store.CACHE_DIR = self.orig_cache_dir
        self.tmp_dir.cleanup()

    def test_expired_cache_entry_is_removed_and_returns_none(self):
        key = "expired_key"
        cache_store.set_cached(key, {"audio": "AAAA"})
        p = cache_store.CACHE_DIR / f"{key}.json"
        old = time.time() - 120
        os.utime(p, (old, old))
        self.assertIsNone(cache_store.get_cached(key, ttl_seconds=60))
        self.assertFalse(p.exists())

    def test_prune_cache_enforces_max_entries(self):
        for i in range(5):
            p = cache_store.CACHE_DIR / f"k{i}.json"
            p.write_text('{"ok": true}', encoding="utf-8")
            t = time.time() - (10 - i)
            os.utime(p, (t, t))
        res = cache_store.prune_cache(ttl_seconds=3600, max_entries=2)
        self.assertEqual(res["removed_overflow"], 3)
        self.assertEqual(res["remaining"], 2)

    def test_sanitize_error_message_redacts_both_secrets(self):
        import sarvam_adapter

        with patch.dict(
            os.environ,
            {"SARVAM_API_KEY": "sarvam-key-secret-99", "ADMIN_API_TOKEN": "admin-tok-secret-88"},
        ):
            msg = sarvam_adapter.sanitize_error_message(
                RuntimeError("boom sarvam-key-secret-99 and admin-tok-secret-88")
            )
            self.assertNotIn("sarvam-key-secret-99", msg)
            self.assertNotIn("admin-tok-secret-88", msg)
            self.assertIn("[REDACTED]", msg)

    def test_rate_limiter_stale_ip_eviction_is_thread_safe(self):
        limiter = cache_store.SlidingWindowRateLimiter(max_requests=2, window_seconds=1)
        old = time.time() - 5
        for i in range(1001):
            limiter._hits[f"10.0.{i // 250}.{i % 250}"].append(old)
        self.assertTrue(limiter.check("203.0.113.99"))
        self.assertLessEqual(len(limiter._hits), 2)


class LogRedactionAndSpeakerCatalogTests(unittest.TestCase):
    def setUp(self):
        from fastapi.testclient import TestClient

        self.client = TestClient(api_main.app)

    def test_server_logs_redact_secrets_and_preserve_stack_frames(self):
        secret_api = "sarvam-fake-log-secret-777"
        secret_admin = "admin-fake-log-token-888"
        raw_err = (
            f"Upstream error Bearer my.jwt.tok api_subscription_key=subkey999 "
            f"sk-abcdef1234567890 {secret_api} {secret_admin}"
        )

        def boom(*args, **kwargs):
            raise RuntimeError(raw_err)

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": secret_api, "ADMIN_API_TOKEN": secret_admin}),
            patch.object(api_main, "analyze_drift_with_meta", side_effect=boom),
            patch.object(api_main, "run_translate", side_effect=boom),
        ):
            with self.assertLogs("echobreak.api", level="ERROR") as cm:
                r1 = self.client.post(
                    "/api/analyze",
                    json={"original": "Pay Rs 500", "heard": ["Pay Rs 50"], "use_cache": False},
                )
                r2 = self.client.post(
                    "/api/translate",
                    json={
                        "text": "Hello world",
                        "source_language_code": "en-IN",
                        "target_language_code": "hi-IN",
                        "mode": "formal",
                        "use_cache": False,
                    },
                )

        self.assertEqual(r1.status_code, 502)
        self.assertEqual(r2.status_code, 502)
        combined_logs = "\n".join(cm.output)
        for forbidden in (
            "my.jwt.tok",
            "subkey999",
            "sk-abcdef1234567890",
            secret_api,
            secret_admin,
        ):
            self.assertNotIn(forbidden, combined_logs)
            self.assertNotIn(forbidden, r1.text)
            self.assertNotIn(forbidden, r2.text)
        self.assertIn("[REDACTED]", combined_logs)
        self.assertIn("File ", combined_logs)
        self.assertIn(", line ", combined_logs)

    def test_cases_expose_explicit_speaker_fallback_flags(self):
        r = self.client.get("/api/cases")
        self.assertEqual(r.status_code, 200)
        cases = r.json()["cases"]
        self.assertEqual(len(cases), 19)
        non_fallback = [c for c in cases if not c["default_v4_is_fallback"]]
        fallback = [c for c in cases if c["default_v4_is_fallback"]]
        self.assertEqual(len(non_fallback), 6)
        self.assertEqual(len(fallback), 13)
        for c in non_fallback:
            self.assertIn(c["language"], ("en-IN", "hi-IN"))
            self.assertIsNone(c["speaker_fallback_note"])
        for c in fallback:
            self.assertNotIn(c["language"], ("en-IN", "hi-IN"))
            self.assertTrue(c["speaker_fallback_note"])
            self.assertIn(c["default_v4_speaker"], c["speaker_fallback_note"])

    def test_speaker_locale_warning_covers_en_hi_and_enhi_tags(self):
        import sarvam_adapter

        self.assertIsNone(sarvam_adapter.get_speaker_locale_warning("bulbul:v4-flash", "en-IN", "simran_en_customer"))
        self.assertIsNone(sarvam_adapter.get_speaker_locale_warning("bulbul:v4-flash", "hi-IN", "aparna_hi_customer"))
        self.assertIsNone(sarvam_adapter.get_speaker_locale_warning("bulbul:v4-flash", "en-IN", "shubh_enhi_banking"))
        self.assertIsNone(sarvam_adapter.get_speaker_locale_warning("bulbul:v4-flash", "hi-IN", "shubh_enhi_banking"))
        self.assertIsNotNone(sarvam_adapter.get_speaker_locale_warning("bulbul:v4-flash", "hi-IN", "simran_en_customer"))
        self.assertIsNotNone(sarvam_adapter.get_speaker_locale_warning("bulbul:v4-flash", "te-IN", "simran_en_customer"))
        self.assertIsNotNone(sarvam_adapter.get_speaker_locale_warning("bulbul:v4-flash", "en-IN", "aparna_hi_customer"))
        self.assertIsNotNone(sarvam_adapter.get_speaker_locale_warning("bulbul:v4-flash", "ta-IN", "shubh_enhi_banking"))


class Day3PrismAndMilestone5Tests(unittest.TestCase):
    def setUp(self):
        from fastapi.testclient import TestClient

        self.tmp_dir = tempfile.TemporaryDirectory()
        self.orig_cache_dir = cache_store.CACHE_DIR
        cache_store.CACHE_DIR = Path(self.tmp_dir.name)
        self.client = TestClient(api_main.app)

    def tearDown(self):
        cache_store.CACHE_DIR = self.orig_cache_dir
        self.tmp_dir.cleanup()

    def test_status_reports_all_7_products(self):
        r = self.client.get("/api/status")
        self.assertEqual(r.status_code, 200)
        names = [p["name"] for p in r.json()["products"]]
        self.assertEqual(len(names), 7)
        for expected in (
            "Bulbul TTS",
            "Saaras STT",
            "Mayura Translate",
            "Sarvam Prism Decisions",
            "Sarvam 105B LLM",
            "Sarvam Dictate",
            "Sarvam Document AI",
        ):
            self.assertIn(expected, names)

    def test_prism_gate_triggers_critical_risk_on_high_conf_category(self):
        import sarvam_adapter
        from types import SimpleNamespace

        fake_resp = SimpleNamespace(
            model="sarvam-prism",
            answers={
                "critical_fact_loss": SimpleNamespace(noul=0.43),
                "pronoun_or_role_flip": SimpleNamespace(noul=0.02),
                "failure_category": SimpleNamespace(
                    choice="time_or_date_error",
                    confidence=0.91,
                    probabilities={"time_or_date_error": 0.91, "none": 0.05},
                ),
                "severity": SimpleNamespace(
                    score=1.2,
                    confidence=0.32,
                    legend={"0": "trivial", "1": "minor", "2": "moderate", "3": "major", "4": "critical"},
                    probabilities={"1": 0.32, "0": 0.25},
                ),
            },
            usage=SimpleNamespace(input_tokens=120, output_tokens=0),
        )
        fake_client = SimpleNamespace(
            decisions=SimpleNamespace(create=lambda **kw: fake_resp)
        )
        with patch.object(sarvam_adapter, "get_client", return_value=fake_client):
            out = sarvam_adapter.run_prism_gate(
                "7:15 AM ki reach avvandi",
                ["7:15 కి reach అవ్వండి"],
                language="te-IN",
            )
        self.assertEqual(out["critical_fact_loss"], 0.43)
        self.assertEqual(out["severity"]["label"], "minor")
        self.assertTrue(out["critical_risk"])
        self.assertIn("time_or_date_error=0.91", out["risk_reason"])

        # Cache v2 must ignore stale v1 entry
        v1_key = cache_store.make_cache_key(
            "prism",
            {
                "original": "7:15 AM",
                "heard": ["7:15"],
                "language": "te-IN",
                "model": "sarvam-prism",
                "v": 1,
            },
        )
        cache_store.set_cached(v1_key, {"critical_risk": False, "stale": True})
        with patch.object(api_main, "run_prism_gate", return_value={**out}) as mock_gate:
            res = self.client.post(
                "/api/prism",
                json={"original": "7:15 AM", "heard": ["7:15"], "language": "te-IN", "use_cache": True},
            )
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.json()["cached"])
        self.assertTrue(res.json()["critical_risk"])
        self.assertEqual(mock_gate.call_count, 1)

    def test_dictate_adapter_maps_odia_and_omits_empty_vocab(self):
        import sarvam_adapter
        from types import SimpleNamespace

        captured = {}

        def fake_transcribe(**kw):
            captured.update(kw)
            return SimpleNamespace(
                transcript="otp 192837",
                text="OTP 192837",
                model="dictate-v1-2026-11-11",
                language_code="or-IN",
                corrections=[],
                degraded=None,
                request_id="dict_1",
                usage=SimpleNamespace(audio_duration_s=1.2, words=2, llm_input_tokens=10, llm_output_tokens=5),
            )

        fake_client = SimpleNamespace(dictate=SimpleNamespace(transcribe=fake_transcribe))
        with patch.object(sarvam_adapter, "get_client", return_value=fake_client):
            out = sarvam_adapter.run_dictate_stt(b"RIFF", language_code="od-IN", vocabulary=[])
        self.assertEqual(captured["language_code"], "or-IN")
        self.assertNotIn("vocabulary", captured)
        self.assertEqual(out["request_id"], "dict_1")

    def test_dictate_compare_validation_cache_and_redaction(self):
        # Invalid language -> 422
        self.assertEqual(
            self.client.post(
                "/api/dictate-compare",
                json={"text": "PNR 651209", "language": "xx-XX"},
            ).status_code,
            422,
        )
        # Whitespace-only -> 422
        self.assertEqual(
            self.client.post(
                "/api/dictate-compare",
                json={"text": "   ", "language": "en-IN"},
            ).status_code,
            422,
        )
        # Vocab entry > 80 chars -> 422
        self.assertEqual(
            self.client.post(
                "/api/dictate-compare",
                json={"text": "PNR 651209", "language": "en-IN", "vocabulary": ["x" * 81]},
            ).status_code,
            422,
        )

        fake_wav = make_test_wav_b64(0.1, 16000)
        payload = {
            "text": "Mee train 7:15 AM",
            "language": "te-IN",
            "model": "bulbul:v4-flash",
            "vocabulary": ["7:15 AM", " ", "7:15 am"],
            "use_cache": True,
        }
        with (
            patch.object(
                api_main,
                "run_tts",
                return_value={
                    "audio_base64": fake_wav,
                    "latency_ms": 100.0,
                    "model": "bulbul:v4-flash",
                    "model_tier": "production",
                    "speaker": "simran_en_customer",
                    "request_id": "tts_d_1",
                },
            ) as mock_tts,
            patch.object(
                api_main,
                "run_stt_bytes",
                return_value={
                    "transcript": "Mee train 7:15",
                    "words": [],
                    "stt_model": "saaras:v4",
                    "latency_ms": 90.0,
                    "request_id": "saaras_d_1",
                },
            ) as mock_saaras,
            patch.object(
                api_main,
                "run_dictate_stt",
                return_value={
                    "transcript": "mee train 7 15 am",
                    "text": "Mee train 7:15 AM",
                    "stt_model": "dictate-v1",
                    "vocabulary_used": ["7:15 AM"],
                    "corrections": [{"heard": "7 15 am", "wrote": "7:15 AM", "source": "vocabulary"}],
                    "degraded": None,
                    "latency_ms": 120.0,
                    "request_id": "dictate_d_1",
                    "usage": {},
                },
            ) as mock_dictate,
        ):
            r1 = self.client.post("/api/dictate-compare", json=payload)
            self.assertEqual(r1.status_code, 200)
            b1 = r1.json()
            self.assertFalse(b1["cached"])
            self.assertEqual(b1["winner"], "dictate")
            self.assertEqual(b1["vocabulary"], ["7:15 AM"])
            self.assertEqual(len(b1["dictate"]["corrections"]), 1)

            # Second identical call hits disk cache (0 upstream calls)
            r2 = self.client.post("/api/dictate-compare", json=payload)
            self.assertEqual(r2.status_code, 200)
            self.assertTrue(r2.json()["cached"])
            self.assertEqual(mock_tts.call_count, 1)
            self.assertEqual(mock_saaras.call_count, 1)
            self.assertEqual(mock_dictate.call_count, 1)

        # Redaction on SDK failure
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "secret-dictate-key-99"}),
            patch.object(api_main, "run_tts", side_effect=RuntimeError("boom secret-dictate-key-99")),
        ):
            err = self.client.post(
                "/api/dictate-compare",
                json={"text": "Unique redaction check", "language": "en-IN", "use_cache": False},
            )
        self.assertEqual(err.status_code, 502)
        self.assertNotIn("secret-dictate-key-99", err.text)
        self.assertIn("[REDACTED]", err.text)

    def test_doc_ai_parse_polling_and_failure_redaction(self):
        import sarvam_adapter
        from types import SimpleNamespace

        statuses = iter([
            SimpleNamespace(status="running", error=None),
            SimpleNamespace(status="completed", error=None),
        ])
        fake_results = SimpleNamespace(
            documents=[
                SimpleNamespace(
                    pages=[
                        SimpleNamespace(
                            page_num=1,
                            blocks=[
                                SimpleNamespace(reading_order=2, text="7:15 AM Platform 4"),
                                SimpleNamespace(reading_order=1, text="PNR 651209 Confirmed"),
                            ],
                        )
                    ]
                )
            ]
        )
        fake_client = SimpleNamespace(
            doc_ai=SimpleNamespace(
                parse=lambda **kw: SimpleNamespace(job_id="job_poll_1", status="pending"),
                get_status=lambda job_id: next(statuses),
                get_results=lambda job_id, format="json": fake_results,
            )
        )
        with patch.object(sarvam_adapter, "get_client", return_value=fake_client):
            res = sarvam_adapter.run_doc_ai_parse(
                b"%PDF-1.4", "ticket.pdf", "application/pdf", language="od-IN", poll_interval_s=0.0
            )
        self.assertEqual(res["status"], "completed")
        self.assertEqual(res["language"], "or-IN")
        self.assertEqual(res["page_count"], 1)
        self.assertEqual(res["block_count"], 2)
        self.assertEqual(res["full_text"], "PNR 651209 Confirmed\n7:15 AM Platform 4")

        # Failed terminal status raises with redacted message
        fail_client = SimpleNamespace(
            doc_ai=SimpleNamespace(
                parse=lambda **kw: SimpleNamespace(job_id="job_fail_1", status="pending"),
                get_status=lambda job_id: SimpleNamespace(status="failed", error="secret-doc-key-55"),
            )
        )
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "secret-doc-key-55"}),
            patch.object(sarvam_adapter, "get_client", return_value=fail_client),
        ):
            with self.assertRaises(RuntimeError) as ctx:
                sarvam_adapter.run_doc_ai_parse(
                    b"%PDF-1.4", "bad.pdf", "application/pdf", poll_interval_s=0.0
                )
        self.assertNotIn("secret-doc-key-55", str(ctx.exception))
        self.assertIn("[REDACTED]", str(ctx.exception))

    def test_doc_extract_validation_size_limit_and_cache(self):
        # Unsupported extension -> 400
        self.assertEqual(
            self.client.post(
                "/api/doc-extract",
                data={"language": "en-IN"},
                files={"file": ("notes.txt", b"hello", "text/plain")},
            ).status_code,
            400,
        )
        # Unsupported language -> 400
        self.assertEqual(
            self.client.post(
                "/api/doc-extract",
                data={"language": "xx-XX"},
                files={"file": ("doc.pdf", b"%PDF-1.4", "application/pdf")},
            ).status_code,
            400,
        )
        # Empty file -> 400
        self.assertEqual(
            self.client.post(
                "/api/doc-extract",
                data={"language": "en-IN"},
                files={"file": ("empty.pdf", b"", "application/pdf")},
            ).status_code,
            400,
        )
        # Oversized (> 5 MB) -> 413
        oversized = b"x" * (api_main.MAX_DOC_BYTES + 1)
        self.assertEqual(
            self.client.post(
                "/api/doc-extract",
                data={"language": "en-IN"},
                files={"file": ("big.png", oversized, "image/png")},
            ).status_code,
            413,
        )

        long_text = " ".join(f"word{i}" for i in range(120))
        with patch.object(
            api_main,
            "run_doc_ai_parse",
            return_value={
                "job_id": "job_api_1",
                "status": "completed",
                "model": "sarvam-vision-v1",
                "language": "en-IN",
                "full_text": long_text,
                "page_count": 1,
                "block_count": 1,
                "download_url": None,
                "latency_ms": 320.0,
            },
        ) as mock_parse:
            r1 = self.client.post(
                "/api/doc-extract",
                data={"language": "en-IN", "use_cache": "true"},
                files={"file": ("ticket.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
            )
            self.assertEqual(r1.status_code, 200)
            b1 = r1.json()
            self.assertFalse(b1["cached"])
            self.assertTrue(b1["truncated"])
            self.assertLessEqual(len(b1["preview_text"]), 500)

            r2 = self.client.post(
                "/api/doc-extract",
                data={"language": "en-IN", "use_cache": "true"},
                files={"file": ("ticket.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
            )
            self.assertEqual(r2.status_code, 200)
            self.assertTrue(r2.json()["cached"])
            self.assertEqual(mock_parse.call_count, 1)

    def test_whitespace_rejected_422_on_all_tts_endpoints(self):
        with patch.object(api_main, "run_tts") as mock_tts:
            for path, extra in (
                ("/api/telephone", {}),
                ("/api/bug", {}),
                ("/api/compare", {}),
                ("/api/dictate-compare", {}),
            ):
                r = self.client.post(path, json={"text": "   ", "language": "en-IN", **extra})
                self.assertEqual(r.status_code, 422, f"Expected 422 for whitespace on {path}")
            self.assertEqual(mock_tts.call_count, 0)

    def test_invalid_or_mismatched_speaker_rejected_422_without_calling_tts(self):
        with patch.object(api_main, "run_tts") as mock_tts:
            bad_cases = [
                ("/api/telephone", {"text": "Hi", "model": "bulbul:v3", "speaker": "simran_en_customer"}),
                ("/api/telephone", {"text": "Hi", "model": "bulbul:v4-flash", "speaker": "nonexistent_speaker_999"}),
                ("/api/bug", {"text": "Hi", "model": "bulbul:v3", "speaker": "simran_en_customer"}),
                ("/api/dictate-compare", {"text": "Hi", "model": "bulbul:v3", "speaker": "simran_en_customer"}),
                ("/api/compare", {"text": "Hi", "baseline_model": "bulbul:v3", "baseline_speaker": "simran_en_customer"}),
                ("/api/compare", {"text": "Hi", "candidate_model": "bulbul:v4-flash", "candidate_speaker": "shubh"}),
            ]
            for path, payload in bad_cases:
                r = self.client.post(path, json=payload)
                self.assertEqual(r.status_code, 422, f"Expected 422 for {path} {payload}")
            self.assertEqual(mock_tts.call_count, 0)

    def test_doc_extract_rejects_spoofed_magic_bytes_without_calling_upstream(self):
        with patch.object(api_main, "run_doc_ai_parse") as mock_parse:
            for fname, content, mime in (
                ("fake.pdf", b"hello world", "application/pdf"),
                ("fake.png", b"not-a-png", "image/png"),
                ("fake.jpg", b"not-a-jpeg", "image/jpeg"),
            ):
                r = self.client.post(
                    "/api/doc-extract",
                    data={"language": "en-IN", "use_cache": "true"},
                    files={"file": (fname, content, mime)},
                )
                self.assertEqual(r.status_code, 400, f"Expected 400 for spoofed {fname}")
            self.assertEqual(mock_parse.call_count, 0)

    def test_sanitize_error_message_strips_headers_and_redacts_body(self):
        import sarvam_adapter

        class FakeApiError(Exception):
            def __init__(self):
                self.status_code = 400
                self.headers = {"date": "Sun, 27 Dec 2026", "server": "uvicorn"}
                self.body = {"error": {"message": "Invalid speaker secret-xyz-123"}}
                super().__init__(f"headers: {self.headers}, body: {self.body}")

        with patch.dict(os.environ, {"SARVAM_API_KEY": "secret-xyz-123"}):
            cleaned = sarvam_adapter.sanitize_error_message(FakeApiError())
        self.assertNotIn("headers:", cleaned)
        self.assertNotIn("uvicorn", cleaned)
        self.assertNotIn("secret-xyz-123", cleaned)
        self.assertIn("HTTP 400: Invalid speaker [REDACTED]", cleaned)

        # Raw headers/body string fallback
        raw_exc = RuntimeError("headers: {'server': 'uvicorn'}, body: {'detail': 'Text cannot be blank'}")
        cleaned_raw = sarvam_adapter.sanitize_error_message(raw_exc)
        self.assertNotIn("uvicorn", cleaned_raw)
        self.assertIn("Text cannot be blank", cleaned_raw)

    def test_doc_extract_unescapes_markdown_punctuation(self):
        with patch.object(
            api_main,
            "run_doc_ai_parse",
            return_value={
                "job_id": "job_unesc_1",
                "status": "completed",
                "model": "sarvam-vision-v1",
                "language": "en-IN",
                "full_text": r"PNR: 651209 \(Confirmed\) \[A\*1\] \_ok \- done",
                "page_count": 1,
                "block_count": 1,
                "download_url": None,
                "latency_ms": 120.0,
            },
        ):
            r = self.client.post(
                "/api/doc-extract",
                data={"language": "en-IN", "use_cache": "false"},
                files={"file": ("ticket.pdf", b"%PDF-1.4\nbody", "application/pdf")},
            )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["full_text"], "PNR: 651209 (Confirmed) [A*1] _ok - done")
        self.assertEqual(r.json()["preview_text"], "PNR: 651209 (Confirmed) [A*1] _ok - done")

    def test_reviewer_403_does_not_leak_env_var_name(self):
        with patch.dict(os.environ, {"ADMIN_API_TOKEN": ""}):
            r = self.client.get("/api/history")
        self.assertEqual(r.status_code, 403)
        self.assertNotIn("ADMIN_API_TOKEN", r.text)
        self.assertEqual(r.json()["detail"], "Admin reviewer authentication is not configured.")


if __name__ == "__main__":
    unittest.main()
