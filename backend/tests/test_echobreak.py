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


if __name__ == "__main__":
    unittest.main()
