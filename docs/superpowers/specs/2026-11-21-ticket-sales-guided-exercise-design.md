# Design: guided ticket-sales exercise (2026-11-21)

**Intent:** a learning repo for a backend data-modeling brief (events, seats, orders; 10k+ seeded seats; race-safe seat reservation). The learner writes the core pieces; the repo supplies scaffolding, teaching comments and tests.

**Goals:** step-by-step exercises with instructions in comments above each one; tests per step so progress is verifiable; README ends with a learner-written race demo.
**Non-goals:** solutions, auth, a UI, production deployment.

**Approaches considered:** Postgres via Docker (chosen: realistic concurrency, `timestamptz`, reproducible), Postgres via brew (same code, machine-dependent), SQLite (single writer, weak race demo).

**Calls made (assistant):** Fastify + `pg` with raw SQL (no ORM, so constraints/locks stay visible); plain SQL migrations with a tiny runner; Vitest; `app.inject` for tests.
