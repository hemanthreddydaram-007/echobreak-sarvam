# EchoBreak — Human Evaluation Protocol (Reference Pointer)

> **Dataset Status:** `backend/baselines.json` is **empty (`[]`)** — zero fabricated human ratings or synthetic baseline recordings exist.

Full protocol and empty schema:
- **Consent, Recording Specs, Speaker Metadata & 1–5 Rubric:** [HUMAN_BASELINE_PROTOCOL.md](HUMAN_BASELINE_PROTOCOL.md)
- **Empty `NOT_COLLECTED` JSON Template (`records: []`):** [HUMAN_EVALUATION_TEMPLATE.md](HUMAN_EVALUATION_TEMPLATE.md)

## Quick Rules
1. Never invent participant identities, audio recordings, or human ratings.
2. Always label results distinctly: `LIVE API RESULT`, `MOCKED TEST RESULT`, `HUMAN EVALUATION`, `SIMULATED FIXTURE`, or `NOT TESTED`.
3. Under shared `ADMIN_API_TOKEN` auth, `reviewer_identity_verified` and `reviewer_verified` remain `false`.
4. Do not commit private voice recordings to Git.
