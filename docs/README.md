# EchoBreak Documentation Index

Navigation guide for all architecture, engineering, audit, validation, and handover documents in `docs/`.

---

## Core Architecture & Readiness

- [ECHOBREAK_V030_BLOCKER_REMEDIATION_REPORT.md](ECHOBREAK_V030_BLOCKER_REMEDIATION_REPORT.md) — Latest blocker remediation report (TTS/STT validation fixes, D1–D4 batch CLI, Linux hash-pinned lockfile, preview blueprint, 62/62 offline tests).
- [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md) — Complete system design, Sarvam integrations, telephone loop, auth/isolation, caching, redaction, and 5 verified Mermaid diagrams.
- [REPOSITORY_ARCHITECTURE.md](REPOSITORY_ARCHITECTURE.md) — Actual repository tree, module responsibility/callers/deps/tests table, env variable names, and commands.
- [BACKEND_FINAL_READINESS.md](BACKEND_FINAL_READINESS.md) — Final offline release preparation, 22-endpoint audit, `requirements.lock` verification, 59/59 test results, and open blockers.
- [FINAL_RELEASE_READINESS_REPORT.md](FINAL_RELEASE_READINESS_REPORT.md) — Release-readiness summary across backend, frontend, and live evidence.
- [FINAL_READINESS_CHECKLIST.md](FINAL_READINESS_CHECKLIST.md) — Checklist of verified vs blocked readiness items.

## Departmental Handover

- [FRONTEND_DEPARTMENT_HANDOVER.md](FRONTEND_DEPARTMENT_HANDOVER.md) — Contracts, auth headers, demo/reviewer modes, error states, and integration guide for frontend engineers.
- [QA_TESTER_HANDOVER.md](QA_TESTER_HANDOVER.md) — Test scenarios, setup, fixtures, expected outputs, regression checks, and failure cases for QA.

## Validation, Ledgers & Protocols

- [LIVE_SARVAM_API_RESULTS.md](LIVE_SARVAM_API_RESULTS.md) — Authorized live API evidence (2 calls: `bulbul:v4-flash` and `saaras:v4`).
- [ECHOBREAK_VALIDATION_LEDGER.md](ECHOBREAK_VALIDATION_LEDGER.md) — Phase-by-phase validation ledger.
- [ECHOBREAK_BUDGET_LEDGER.md](ECHOBREAK_BUDGET_LEDGER.md) — Credit allocation (750 max / 250 reserve) and cost-tracking ledger.
- [ELEVEN_LOCALE_MATRIX.md](ELEVEN_LOCALE_MATRIX.md) — 11-locale / 19-preset coverage matrix and live batch plan (D1–D4).
- [EARLY_PREVIEW_STATUS.md](EARLY_PREVIEW_STATUS.md) — Official Early Preview (`PREVIEW_TTS_MODEL`) blocker status.
- [BETA_TESTING_METHODOLOGY.md](BETA_TESTING_METHODOLOGY.md) — Evaluation methodology and scoring definitions.
- [HUMAN_BASELINE_PROTOCOL.md](HUMAN_BASELINE_PROTOCOL.md) — Protocol for collecting genuine human reference baselines (`backend/baselines.json` is currently `[]`).
- [HUMAN_EVALUATION_TEMPLATE.md](HUMAN_EVALUATION_TEMPLATE.md) — Empty template for independent human evaluations.
- [ECHOBREAK_HUMAN_EVALUATION_PROTOCOL.md](ECHOBREAK_HUMAN_EVALUATION_PROTOCOL.md) — Consolidated human evaluation workflow notes.

## Technical Audits & Historical Reports (Preserved)

- [PROJECT_AUDIT.md](PROJECT_AUDIT.md) — Initial project audit.
- [ARCHITECTURE.md](ARCHITECTURE.md) — Earlier architecture overview (superseded for `v0.3.0` details by `SYSTEM_ARCHITECTURE.md`).
- [SPEAKER_CATALOG_AUDIT.md](SPEAKER_CATALOG_AUDIT.md) — Speaker catalog and cross-locale fallback audit.
- [METRICS_AND_NLP_AUDIT.md](METRICS_AND_NLP_AUDIT.md) — WER/CER, NFC, pronoun, time-marker, and currency audit.
- [ECHOBREAK_TELEPHONE_LOOP_FIX_REPORT.md](ECHOBREAK_TELEPHONE_LOOP_FIX_REPORT.md) — Root cause and regression proof for the R1→R2→R3 transcript propagation fix.
- [TEST_RESULTS.md](TEST_RESULTS.md) — Historical test result log.
- [LIMITATIONS.md](LIMITATIONS.md) — Known limitations and integrity boundaries.
- [MASTER_EXECUTION_BASELINE.md](MASTER_EXECUTION_BASELINE.md) — Baseline snapshot prior to execution campaigns.
- [ECHOBREAK_MASTER_REPORT.md](ECHOBREAK_MASTER_REPORT.md) — Phase 1 multi-agent consolidation report.
- [ECHOBREAK_MASTER_EXECUTION_REPORT.md](ECHOBREAK_MASTER_EXECUTION_REPORT.md) — Master execution report.
- [ECHOBREAK_MASTER_VALIDATION_CAMPAIGN.md](ECHOBREAK_MASTER_VALIDATION_CAMPAIGN.md) — Validation campaign plan and status.
- [SPECIAL_TRACK_EVIDENCE_INDEX.md](SPECIAL_TRACK_EVIDENCE_INDEX.md) — Evidence index for Sarvam End Hackathon Special Track.
- [SUBMISSION_README.md](SUBMISSION_README.md) — Hackathon submission narrative notes.
- [DEMO_SCRIPT.md](DEMO_SCRIPT.md) — Walkthrough demo script.
