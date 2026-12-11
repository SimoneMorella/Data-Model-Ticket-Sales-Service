# Ticket Sales Service - guided exercise

Backend data-modeling exercise (brief B): model **events, seats and orders**, seed
**10,000+ seats**, and build two endpoints:

1. list the free seats of an event (fast: < 200 ms);
2. reserve a specific seat so that **two concurrent requests can never both succeed**.

This repo is a **guided exercise**. Every file you must write contains a comment block
at the top with instructions and an explanation of the concepts. Do the steps in
order; each has a command that tells you when you're done.

## Stack

TypeScript (Node 22) · Fastify · PostgreSQL 16 (Docker) · `pg` · Vitest

## Step 0 - Setup

```bash
# Install Docker Desktop first: https://www.docker.com/products/docker-desktop (or: brew install --cask docker)
npm install
npm run db:up        # starts Postgres in a container on port 5432
npm run typecheck    # should pass
```

## The steps

| # | Goal | File to edit | Done when |
|---|------|--------------|-----------|
| 1 | Design the schema (tables, keys, types, constraints) | `migrations/001_schema.sql` | `npm run db:reset && npm run test:step1` |
| 2 | Seed 10k+ seats across several events | `src/seed.ts` | `npm run seed && npm run test:step2` |
| 3 | Endpoint: list free seats (+ index) | `src/routes/freeSeats.ts` | `npm run test:step3` |
| 4 | Endpoint: reserve a seat via `POST /orders`, race-safe | `src/routes/reserve.ts` | `npm run test:step4` |
| 5 | Script that demonstrates the race | `scripts/race.ts` | `npm run dev` + `npm run race` |
| 6 | Document the demo below | `README.md` | commands + real output pasted |

Files marked `PROVIDED` (`src/db.ts`, `src/migrate.ts`, `src/app.ts`, ...) need no changes.

Useful commands: `npm run db:reset` (wipe + migrate; re-seed after it), `npm run dev`
(start server on :3000), `npm test` (everything), `docker compose exec db psql -U tickets`
(SQL shell for `EXPLAIN ANALYZE`).

## Reviewer checklist (what you're graded on)

- [ ] Three or more related tables with foreign keys
- [ ] At least 10,000 seeded rows
- [ ] Listing free seats responds in under 200 ms on that data
- [ ] Two concurrent reservations of one seat cannot both succeed
- [ ] README shows how the race was demonstrated, with commands and output

## Step 6 - Race demonstration (fill this in)

> Replace this section with your own evidence. Include:
> - how to start everything (commands),
> - the two commands you ran to fire concurrent reservations at one seat,
> - the real output (status codes + the DB row count for that seat),
> - ideally a **before** (naive code double-sells) and **after** (fixed) run,
> - the measured time of the free-seats endpoint (e.g. from `test:step3` or `curl -w '%{time_total}'`),
> - a sentence on *why* it can't double-sell (which constraint/lock guarantees it).

_TODO_
