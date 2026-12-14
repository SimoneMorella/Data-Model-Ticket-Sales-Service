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

- [x] Three or more related tables with foreign keys: `customers`, `events`, `seats`, `orders` (3 foreign keys, see `migrations/001_schema.sql`)
- [x] At least 10,000 seeded rows: 12,000 seats (6 events x 8 sections x 10 rows x 25 seats) plus 6 events and 3 customers
- [x] Listing free seats responds in under 200 ms on that data (about 8-13 ms warm, see below)
- [x] Two concurrent reservations of one seat cannot both succeed (demonstrated below)
- [x] README shows how the race was demonstrated, with commands and output

## Data model

```
customers 1 --- * orders * --- 1 seats * --- 1 events
                  (customer_id)  (seat_id UNIQUE)  (event_id)
```

- Primary keys are meaningless identity integers. Money is integer cents. Times are `timestamptz`. Statuses are enums.
- `orders.price_cents` is copied from the seat at the time of sale, because the price paid and today's price are different facts.
- `orders.seat_id` is `UNIQUE`: the database itself refuses a second order for the same seat.
- Foreign keys: `seats.event_id` is `ON DELETE CASCADE`; `orders.customer_id` and `orders.seat_id` are `ON DELETE RESTRICT`, so money records never vanish.
- Trade-off: a `seats` row is "this physical seat for this event" (a ticket). A fully normalised model would add a `venues` table and a per-event availability table. For this brief the simpler model is enough.

## API

| Method and path | Purpose | Responses |
|---|---|---|
| `GET /events/:eventId/seats/free` | List the free seats of an event | 200, 400 (bad id), 404 (no event) |
| `POST /orders` with `{ "seatId", "customerId" }` | Reserve a seat (creates an order) | 201, 400, 404 (seat or customer), 409 (seat taken) |

## Step 6 - Race demonstration

### Setup

```bash
npm install
npm run db:up          # Postgres 16 in Docker, on port 5433
npm run db:reset       # wipe the database and apply the migrations
npm run seed           # 12,000 seats, 6 events, 3 customers
npm run start          # API on http://localhost:3000 (leave it running)
```

### Free-seats speed

`curl` against event 1 (2,000 free seats, 155 KB of JSON), five consecutive runs:

```
$ curl -s -o /dev/null -w "HTTP %{http_code}  %{time_total}s  %{size_download} bytes\n" localhost:3000/events/1/seats/free
HTTP 200  0.077367s  155438 bytes     (first request: connection setup)
HTTP 200  0.013387s  155438 bytes
HTTP 200  0.010427s  155438 bytes
HTTP 200  0.008189s  155438 bytes
HTTP 200  0.007904s  155438 bytes
```

The query is served by the index `seats_event_status_idx (event_id, status)`.
`EXPLAIN ANALYZE` shows a `Bitmap Index Scan` and an execution time of about 1.8 ms, not a sequential scan.

### The two commands: two simultaneous requests for one seat

Both are started in the background with `&` so they hit the server at the same moment:

```bash
curl -s -w " -> HTTP %{http_code}\n" -X POST localhost:3000/orders -H 'content-type: application/json' -d '{"seatId":100,"customerId":1}' &
curl -s -w " -> HTTP %{http_code}\n" -X POST localhost:3000/orders -H 'content-type: application/json' -d '{"seatId":100,"customerId":1}' &
wait
```

Output with the final (safe) code:

```
{"order":{"id":1,"seatId":100,"customerId":1,"priceCents":4000}} -> HTTP 201
{"error":"seat already taken"} -> HTTP 409
```

Then ask the database, not the API, how many orders exist for that seat:

```
$ docker compose exec db psql -U tickets -tc "SELECT count(*) FROM orders WHERE seat_id = 100"
 1
```

Exactly one winner, one order.

### Heavier version: `scripts/race.ts`

It reads the free seats, fires 20 parallel `POST /orders` for the first one, counts the status codes, and checks the order count in the database (exit code 1 if it is not exactly 1).

```bash
npm run race           # event 1 by default; npm run race -- 3 for event 3
```

```
seat 1: 20 parallel requests -> { '201': 1, '409': 19 }
orders in DB for seat 1: 1   => PASS
seat 481: 20 parallel requests -> { '201': 1, '409': 19 }
orders in DB for seat 481: 1   => PASS
```

`npm test` also fires 50 concurrent requests at one seat, five times in a row, and expects exactly one 201 each time.

### Before: the same demo against a naive version

To prove the demo can actually detect a bug, I temporarily replaced the handler with a check-then-act version (and dropped the unique constraint with `ALTER TABLE orders DROP CONSTRAINT orders_seat_id_key`):

```ts
const seat = await pool.query("SELECT status, price_cents FROM seats WHERE id = $1", [seatId]);
if (seat.rows[0].status !== "free") return reply.code(409).send({ error: "seat already taken" });
await pool.query("UPDATE seats SET status = 'reserved' WHERE id = $1", [seatId]);
await pool.query("INSERT INTO orders (seat_id, customer_id, price_cents) VALUES ($1, $2, $3) ...", [...]);
```

Same two `curl` commands, on seat 200:

```
{"order":{"id":4,"seatId":200,"customerId":1}} -> HTTP 201
{"order":{"id":5,"seatId":200,"customerId":1}} -> HTTP 201
 2        <- orders in the database for seat 200: a double sale
```

And `npm run race`:

```
seat 961: 20 parallel requests -> { '201': 2, '409': 18 }
orders in DB for seat 961: 2   => FAIL
seat 1441: 20 parallel requests -> { '201': 11, '409': 9 }
orders in DB for seat 1441: 11   => FAIL
```

Both requests read `status = 'free'` before either one wrote, so both proceeded. After restoring the real code and constraint, the results above (1x 201) came back. The naive code is not kept in the repo.

### Why the final code cannot double-sell

1. **One atomic statement does check and write together** (`src/routes/reserve.ts`):
   `UPDATE seats SET status = 'reserved' WHERE id = $1 AND status = 'free' RETURNING price_cents`.
   Postgres locks the row for the first request. The second one waits, re-evaluates `status = 'free'` against the committed row, finds it false, and updates 0 rows, which becomes a 409.
2. **It runs inside a transaction** with the `INSERT INTO orders`, so a seat is never marked reserved without an order (and vice versa). A missing customer fails the foreign key and rolls back the seat change too.
3. **Safety net in the schema:** `orders.seat_id` is `UNIQUE`. Even if the application code were wrong, a second order for the same seat fails with error `23505`, which is mapped to a 409.

