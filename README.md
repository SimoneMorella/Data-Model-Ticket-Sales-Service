# Ticket Sales Service

A small backend for selling tickets: events, seats and orders in PostgreSQL, with
10,000+ seeded seats and two endpoints:

1. list the free seats of an event (fast: < 200 ms);
2. reserve a specific seat, so that **two concurrent requests can never both succeed**.

## Stack

TypeScript (Node 22) · Fastify · PostgreSQL 16 (Docker) · `pg` · Vitest

## Getting started

```bash
# Docker Desktop is required: https://www.docker.com/products/docker-desktop (or: brew install --cask docker)
npm install
npm run db:up        # starts Postgres in a container on port 5433
npm run db:reset     # wipes the database and applies the migrations
npm run seed         # 12,000 seats, 6 events, 3 customers
npm run start        # API on http://localhost:3000
```

Useful commands: `npm run db:reset` (wipe + migrate; re-seed after it), `npm run dev`
(start the server with reload on :3000), `npm test` (all tests), `npm run race`
(concurrency demo, see below), `npm run typecheck`, and
`docker compose exec db psql -U tickets` (SQL shell, e.g. for `EXPLAIN ANALYZE`).

## Requirements covered

- [x] Three or more related tables with foreign keys: `customers`, `events`, `seats`, `orders` (3 foreign keys, see `migrations/001_schema.sql`)
- [x] At least 10,000 seeded rows: 12,000 seats (6 events x 8 sections x 10 rows x 25 seats) plus 6 events and 3 customers
- [x] Listing free seats responds in under 200 ms on that data (about 8-13 ms warm, see below)
- [x] Two concurrent reservations of one seat cannot both succeed (demonstrated below)
- [x] The race is demonstrated with commands and output

## Data model

```
customers 1 --- * orders * --- 1 seats * --- 1 events
                  (customer_id)  (seat_id UNIQUE)  (event_id)
```

- Primary keys are meaningless identity integers. Money is integer cents. Times are `timestamptz`. Statuses are enums.
- `orders.price_cents` is copied from the seat at the time of sale, because the price paid and today's price are different facts.
- `orders.seat_id` is `UNIQUE`: the database itself refuses a second order for the same seat.
- Foreign keys: `seats.event_id` is `ON DELETE CASCADE`; `orders.customer_id` and `orders.seat_id` are `ON DELETE RESTRICT`, so money records never vanish.
- Trade-off: a `seats` row is "this physical seat for this event" (a ticket). A fully normalised model would add a `venues` table and a per-event availability table. For this service the simpler model is enough.

## API

| Method and path | Purpose | Responses |
|---|---|---|
| `GET /events/:eventId/seats/free` | List the free seats of an event | 200, 400 (bad id), 404 (no event) |
| `POST /orders` with `{ "seatId", "customerId" }` | Reserve a seat (creates an order) | 201, 400, 404 (seat or customer), 409 (seat taken) |

## Race demonstration

Start the API first (see Getting started) and leave it running.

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

