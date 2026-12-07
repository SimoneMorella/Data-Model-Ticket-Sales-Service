// =============================================================================
// STEP 3 - LIST THE FREE SEATS OF AN EVENT                       [YOUR TURN]
// =============================================================================
// CONTRACT (the tests rely on this):
//   GET /events/:eventId/seats/free
//   200 -> { "seats": [ { "id": 1, "section": "A", ... }, ... ] }
//          only seats of that event whose status is free
//   404 -> { "error": "event not found" } if the event doesn't exist
//   400 -> if :eventId is not a positive integer
//   Must answer in < 200 ms with 10k+ seats in the table.
//
// CHECK:  npm run test:step3   (start nothing: the test calls the app directly)
//
// WHAT IS A ROUTE?
//  A route maps "HTTP method + URL pattern" to a function. `:eventId` is a path
//  parameter: for GET /events/3/seats/free, request.params.eventId === "3"
//  (always a STRING - convert it with Number() and validate it).
//
// HOW TO IMPLEMENT
//  1. Validate eventId: `Number.isInteger(id) && id > 0`, otherwise
//     `reply.code(400).send({ error: "invalid event id" })`.
//  2. Check the event exists: `pool.query("SELECT 1 FROM events WHERE id = $1", [id])`.
//     No rows -> 404.
//  3. Select the free seats:
//       SELECT id, section, row_label, seat_number, price_cents
//       FROM seats WHERE event_id = $1 AND status = 'free'
//       ORDER BY section, row_label, seat_number
//     ALWAYS pass values via $1, $2 placeholders and the params array, never by
//     gluing strings together: that is how SQL injection happens.
//  4. Return `{ seats: result.rows }`.
//
// MAKING IT FAST (the part that teaches you something)
//  - Run in psql or any client:
//       EXPLAIN ANALYZE SELECT ... (your query with a real event id);
//    "Seq Scan on seats" means Postgres reads EVERY row. With 10k rows it's
//    still quick; with millions it isn't. After adding an index in
//    migrations/001_schema.sql (e.g. on seats(event_id, status)) and re-running
//    db:reset + seed, EXPLAIN should show an "Index Scan"/"Bitmap Index Scan".
//    Note: Postgres may still prefer a seq scan on small tables - that's fine,
//    the planner is measuring costs. What counts is the measured time.
//  - Don't SELECT * if you don't need every column, and the response itself
//    (thousands of rows of JSON) costs time too: keep rows small.
//  - Optional stretch: add `?limit=&offset=` pagination.
//
// DO NOT cache or hardcode anything: other requests can reserve seats at any
// moment and the list must always reflect the current state.
// =============================================================================
import type { FastifyInstance } from "fastify";
import { pool } from "../db.js";

export async function freeSeatsRoute(app: FastifyInstance) {
  app.get<{ Params: { eventId: string } }>("/events/:eventId/seats/free", async (request, reply) => {
    // TODO(step 3): implement following the comments above.
    const eventId = Number(request.params.eventId);
    if (!Number.isInteger(eventId) || eventId <= 0) {
      return reply.code(400).send({ error: "invalid event id" });
    }

    const eventExists = await pool.query("SELECT 1 FROM events WHERE id = $1", [eventId]);
    if (eventExists.rowCount === 0) {
      return reply.code(404).send({ error: "event not found" });
    }

    const freeSeats = await pool.query(
        `SELECT id, section, row_label, seat_number, price_cents
        FROM seats
         WHERE event_id = $1 AND status = 'free'
         ORDER BY section, row_label, seat_number`,
        [eventId]
    );

    return { seats: freeSeats.rows };

  });
}
