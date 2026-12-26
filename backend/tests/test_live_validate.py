import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

import live_validate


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


if __name__ == "__main__":
    unittest.main()
