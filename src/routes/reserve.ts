// =============================================================================
// STEP 4 - RESERVE A SPECIFIC SEAT (THE REAL EXERCISE)           [YOUR TURN]
// =============================================================================
// CONTRACT (the tests rely on this):
//   POST /events/:eventId/seats/:seatId/reserve
//   body: { "customerId": 1 }
//   201 -> { "order": { "id": ..., "seatId": ..., "customerId": ..., "priceCents": ... } }
//   409 -> { "error": "seat already taken" }   seat exists but is not free
//   404 -> seat doesn't exist FOR THAT EVENT, or customer doesn't exist
//   400 -> ids/body invalid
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
    Params: { eventId: string; seatId: string };
    Body: { customerId?: number };
  }>("/events/:eventId/seats/:seatId/reserve", async (request, reply) => {
    // TODO(step 4): implement following the comments above.
    void pool;
    void request;
    return reply.code(501).send({ error: "Step 4 not implemented yet" });
  });
}
