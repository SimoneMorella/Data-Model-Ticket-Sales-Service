// =============================================================================
// STEP 4 - RESERVE A SPECIFIC SEAT (THE REAL EXERCISE)           [YOUR TURN]
// =============================================================================
// DESIGN NOTE: reserving a seat CREATES AN ORDER, so the URL names the thing
// being created (a noun: /orders) instead of an action (/seats/42/reserve).
// The seat id travels in the body. The order is a real resource you can later
// fetch, pay or cancel, and it matches the orders table (orders.seat_id UNIQUE).
//
// CONTRACT (the tests rely on this):
//   POST /orders
//   body: { "seatId": 42, "customerId": 1 }
//   201 -> { "order": { "id": ..., "seatId": ..., "customerId": ..., "priceCents": ... } }
//   409 -> { "error": "seat already taken" }   seat exists but is not free
//   404 -> seat doesn't exist, or customer doesn't exist
//   400 -> body invalid (seatId/customerId must be positive integers)
//   Two concurrent requests for the same seat: EXACTLY ONE gets 201,
//   the other gets 409. Never two 201s.
//
// CHECK:  npm run test:step4   (fires many parallel requests at one seat)
//
// -----------------------------------------------------------------------------
// WHAT IS A RACE CONDITION? (read this carefully)
// -----------------------------------------------------------------------------
// The obvious implementation is "check, then act":
//     1. SELECT status FROM seats WHERE id = $1        -> 'free'
//     2. INSERT INTO orders ...; UPDATE seats SET status='reserved' ...
// Requests A and B run on different connections at the same moment:
//     A: step 1 -> free        B: step 1 -> free      (both see "free"!)
//     A: step 2 -> sold        B: step 2 -> sold      (double sale)
// Nothing is wrong in either request alone; the bug is in the GAP between
// the check and the action. The fix is to make check+act ONE atomic step that
// the database serialises for you. Three standard ways (you only need one;
// understand all three):
//
//  (a) CONDITIONAL UPDATE - simplest, usually the best
//        UPDATE seats SET status = 'reserved'
//        WHERE id = $1 AND event_id = $2 AND status = 'free'
//        RETURNING id, price_cents
//      The check lives inside the UPDATE. If two requests race, Postgres
//      locks the row for the first; the second waits, then re-evaluates
//      `status = 'free'`, finds it false, and updates ZERO rows
//      (result.rowCount === 0 -> answer 409). Exactly one winner.
//
//  (b) PESSIMISTIC LOCK - SELECT ... FOR UPDATE inside a transaction
//        BEGIN;
//        SELECT status FROM seats WHERE id = $1 FOR UPDATE;   -- others WAIT here
//        -- if status isn't 'free': ROLLBACK, 409
//        UPDATE ...; INSERT INTO orders ...;
//        COMMIT;
//      FOR UPDATE locks the row until COMMIT/ROLLBACK, so the check and the
//      write can't be interleaved with another request's.
//
//  (c) UNIQUE CONSTRAINT as a safety net (works with either of the above)
//      If orders.seat_id is UNIQUE, a second INSERT for the same seat fails
//      with Postgres error code '23505' (unique_violation). Catch it and
//      answer 409. This guarantees "no double sale" even if someone later
//      writes buggy application code. Defence in depth: use it too.
//
// WHAT IS A TRANSACTION? A group of statements that either ALL succeed
// (COMMIT) or ALL are undone (ROLLBACK). Creating the order and flipping the
// seat's status must be one transaction: a crash between them would otherwise
// leave a paid seat that's still "free", or a "reserved" seat with no order.
// Use `const client = await pool.connect()` (see src/db.ts), run BEGIN/COMMIT
// on that same client, and always `client.release()` in a finally block.
//
// -----------------------------------------------------------------------------
// SUGGESTED PATH (this is how you learn it, and it feeds the README demo)
// -----------------------------------------------------------------------------
//  1. First write the NAIVE version (SELECT then UPDATE/INSERT, no unique
//     constraint, no locking). Make it "work" for a single request.
//  2. Do step 5 (scripts/race.ts) and watch it double-sell. SAVE that output:
//     "before" evidence is gold in the README.
//  3. Replace it with the safe version using (a) and/or (b), plus (c) in the
//     schema. Re-run the race and save the "after" output.
//
// OTHER DETAILS
//  - price_cents on the order is copied from the seat (price at time of sale).
//  - Inside the transaction, validate customer exists (or let the foreign key
//    fail with code '23503' and map it to 404).
//  - Return 409 for "taken", NOT 500: a lost race is a normal outcome.
// =============================================================================
import type { FastifyInstance } from "fastify";
import { pool } from "../db.js";

export async function reserveRoute(app: FastifyInstance) {
  app.post<{
    Body: { seatId?: number; customerId?: number };
  }>("/orders", async (request, reply) => {
    // 1. Validate the input. `undefined` fails Number.isInteger, so one check covers "missing" too.
    const { seatId, customerId } = request.body ?? {};
    if (!Number.isInteger(seatId) || seatId! <= 0 || !Number.isInteger(customerId) || customerId! <= 0) {
      return reply.code(400).send({ error: "seatId and customerId must be positive integers" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      // 2. THE RACE GUARD (option a): check and write in ONE statement. Postgres locks the row,
      //    so a second request waits, re-checks status = 'free', and updates 0 rows.
      const { rows } = await client.query(
        "UPDATE seats SET status = 'reserved' WHERE id = $1 AND status = 'free' RETURNING price_cents",
        [seatId],
      );

      if (rows.length === 0) {
        // 0 rows: either the seat doesn't exist (404) or someone else got it (409).
        await client.query("ROLLBACK");
        const exists = await client.query("SELECT 1 FROM seats WHERE id = $1", [seatId]);
        return exists.rowCount === 0
          ? reply.code(404).send({ error: "seat not found" })
          : reply.code(409).send({ error: "seat already taken" });
      }

      // 3. Price at time of sale is copied from the seat. If the customer doesn't exist,
      //    the foreign key fails (23503) and the whole transaction, including step 2, is undone.
      const priceCents = rows[0].price_cents;
      const order = await client.query(
        "INSERT INTO orders (seat_id, customer_id, price_cents) VALUES ($1, $2, $3) RETURNING id",
        [seatId, customerId, priceCents],
      );

      await client.query("COMMIT");
      return reply.code(201).send({
        order: { id: order.rows[0].id, seatId, customerId, priceCents },
      });
    } catch (err) {
      await client.query("ROLLBACK");
      const code = (err as { code?: string }).code;
      if (code === "23503") return reply.code(404).send({ error: "customer not found" });
      // Safety net (option c): orders.seat_id is UNIQUE, so a double sale is refused by the DB.
      if (code === "23505") return reply.code(409).send({ error: "seat already taken" });
      throw err;
    } finally {
      client.release();
    }
  });
}

