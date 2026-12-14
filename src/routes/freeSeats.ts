// =============================================================================
// List the free seats of an event.
//
//   GET /events/:eventId/seats/free
//   200 -> { "seats": [ { "id": 1, "section": "A", ... }, ... ] }
//          only seats of that event whose status is 'free'
//   404 -> { "error": "event not found" } if the event doesn't exist
//   400 -> if :eventId is not a positive integer
//
// A route maps "HTTP method + URL pattern" to a function. `:eventId` is a path
// parameter: for GET /events/3/seats/free, request.params.eventId is "3"
// (always a string, so it is converted with Number() and validated).
//
// Values always go through $1, $2 placeholders and the params array, never
// glued into the SQL string, which is how SQL injection happens.
//
// Performance: the WHERE clause (event_id and status) is served by the index
// seats_event_status_idx. EXPLAIN ANALYZE shows a Bitmap Index Scan instead of a
// Seq Scan (which would read every row). Only the needed columns are selected,
// because serialising thousands of rows to JSON also costs time.
//
// Nothing is cached: other requests can reserve seats at any moment, so the
// list must always reflect the current state.
// =============================================================================
import type { FastifyInstance } from "fastify";
import { pool } from "../db.js";

export async function freeSeatsRoute(app: FastifyInstance) {
  app.get<{ Params: { eventId: string } }>("/events/:eventId/seats/free", async (request, reply) => {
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
