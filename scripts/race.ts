// =============================================================================
// Race demonstration: proves that concurrent reservations of one seat cannot
// both succeed.
//
// Run (the server must be running in another terminal: npm run dev):
//   npm run race              # event 1
//   npm run race -- 3         # event 3
//   BASE_URL=http://localhost:4000 npm run race
//
// What it does
//  1. Finds a free seat: GET /events/:eventId/seats/free, takes the first one.
//  2. Fires 20 POST /orders for that seat at the same time. "At the same time"
//     means starting every request before awaiting any of them
//     (`Promise.all`); awaiting inside a loop would run them one after another
//     and there would be no race at all.
//  3. Counts the status codes (201 vs 409 vs anything else).
//  4. Asks the DATABASE, not the API, how many orders exist for that seat. That
//     is the real verdict: API answers can lie, rows can't.
//  5. Prints a summary and sets process.exitCode = 1 unless exactly one order
//     exists:
//        seat 123: 20 parallel requests -> { '201': 1, '409': 19 }
//        orders in DB for seat 123: 1   => PASS
//
// The same race can be run with plain curl (the trailing & starts both at once):
//   curl -s -X POST localhost:3000/orders \
//        -H 'content-type: application/json' -d '{"seatId":42,"customerId":1}' &
//   curl -s -X POST localhost:3000/orders \
//        -H 'content-type: application/json' -d '{"seatId":42,"customerId":1}' &
//   wait
// =============================================================================
import { pool } from "../src/db.js";

async function main() {
    const baseUrl = process.env.BASE_URL || "http://localhost:3000";
    const eventId = process.argv[2] || "1";
    const freeSeatsResponse = await fetch(`${baseUrl}/events/${eventId}/seats/free`);
    const freeSeatsData = await freeSeatsResponse.json();
    if (!freeSeatsResponse.ok || !freeSeatsData.seats || freeSeatsData.seats.length === 0) {
        console.error(`No free seats found for event ${eventId}.`);
        process.exit(1);
    }
    const seatId = freeSeatsData.seats[0].id;

    const N = 20;
    const requests = Array.from({ length: N }, () =>
        fetch(`${baseUrl}/orders`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ seatId, customerId: 1 }),
        })
    );

    const responses = await Promise.all(requests);
    const statusCounts: Record<number, number> = {};

    for (const response of responses) {
        statusCounts[response.status] = (statusCounts[response.status] || 0) + 1;
    }

    const dbResult = await pool.query("SELECT count(*) FROM orders WHERE seat_id = $1", [seatId]);
    const ordersInDb = parseInt(dbResult.rows[0].count, 10);

    console.log(`seat ${seatId}: ${N} parallel requests ->`, statusCounts);
    console.log(`orders in DB for seat ${seatId}: ${ordersInDb}   =>`, ordersInDb === 1 ? "PASS" : "FAIL");

    if (ordersInDb !== 1) {
        process.exitCode = 1;
    }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
