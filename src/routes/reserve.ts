// =============================================================================
// Reserve a seat. Reserving creates an order, so the URL names the thing being
// created (a noun: /orders) rather than an action (/seats/42/reserve). The seat
// id travels in the body. The order is a resource that can later be fetched,
// paid or cancelled, and it matches the orders table.
//
//   POST /orders
//   body: { "seatId": 42, "customerId": 1 }
//   201 -> { "order": { "id": ..., "seatId": ..., "customerId": ..., "priceCents": ... } }
//   409 -> { "error": "seat already taken" }   seat exists but is not free
//   404 -> seat doesn't exist, or customer doesn't exist
//   400 -> body invalid (seatId/customerId must be positive integers)
//
// Two concurrent requests for the same seat: exactly one gets 201, the other
// gets 409. Never two 201s.
//
// -----------------------------------------------------------------------------
// The race condition this code prevents
// -----------------------------------------------------------------------------
// The obvious implementation is "check, then act":
//     1. SELECT status FROM seats WHERE id = $1        -> 'free'
//     2. INSERT INTO orders ...; UPDATE seats SET status='reserved' ...
// Requests A and B run on different connections at the same moment:
//     A: step 1 -> free        B: step 1 -> free      (both see "free"!)
//     A: step 2 -> sold        B: step 2 -> sold      (double sale)
// Nothing is wrong in either request alone; the bug is in the gap between the
// check and the action. The fix is to make check + act one atomic step that the
// database serialises. Three standard ways:
//
//  (a) Conditional UPDATE (used here)
//        UPDATE seats SET status = 'reserved'
//        WHERE id = $1 AND status = 'free'
//        RETURNING price_cents
//      The check lives inside the UPDATE. If two requests race, Postgres locks
//      the row for the first; the second waits, then re-evaluates
//      `status = 'free'`, finds it false, and updates zero rows
//      (rows.length === 0 -> 409). Exactly one winner.
//
//  (b) Pessimistic lock: SELECT ... FOR UPDATE inside a transaction
//        BEGIN;
//        SELECT status FROM seats WHERE id = $1 FOR UPDATE;   -- others WAIT here
//        -- if status isn't 'free': ROLLBACK, 409
//        UPDATE ...; INSERT INTO orders ...;
//        COMMIT;
//      FOR UPDATE locks the row until COMMIT/ROLLBACK, so the check and the
//      write can't be interleaved with another request's. (Not used here.)
//
//  (c) UNIQUE constraint as a safety net (used here, together with (a))
//      orders.seat_id is UNIQUE, so a second INSERT for the same seat fails with
//      Postgres error code '23505' (unique_violation), which is answered with
//      409. This guarantees "no double sale" even if the application code is
//      later changed by mistake (defence in depth).
//
// Transaction: a group of statements that either all succeed (COMMIT) or are
// all undone (ROLLBACK). Flipping the seat's status and creating the order are
// one transaction, so a crash between them can never leave a reserved seat
// without an order, or an order for a seat that is still free. The transaction
// needs one dedicated connection (`pool.connect()`, see src/db.js), which must
// always be released in a finally block.
//
// Other details
//  - price_cents on the order is copied from the seat (price at time of sale).
//  - A missing customer fails the foreign key (error '23503') and is mapped to
//    404; the rollback also undoes the seat update.
//  - A lost race returns 409, not 500: it is a normal outcome.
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

