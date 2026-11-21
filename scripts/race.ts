// =============================================================================
// STEP 5 - DEMONSTRATE THE RACE                                  [YOUR TURN]
// =============================================================================
// "Two concurrent reservations cannot both succeed" must be SHOWN, not claimed.
// This script is your proof. Its output goes into the README (step 6).
//
// RUN (server must be running in another terminal: npm run dev):
//   npm run race
//
// WHAT THE SCRIPT MUST DO
//  1. Find a free seat: GET /events/1/seats/free and take seats[0].id
//     (use the built-in global `fetch`, available in Node 22).
//  2. Fire N requests (e.g. 20) AT THE SAME TIME to
//     POST /events/1/seats/<seatId>/reserve with { customerId: 1 }.
//     "At the same time" means starting them all BEFORE awaiting any:
//         const requests = Array.from({ length: N }, () => fetch(...));
//         const responses = await Promise.all(requests);
//     (If you `await` inside a for-loop they run one after another and there is
//     no race at all - the classic mistake.)
//  3. Count the status codes: how many 201 vs 409 vs anything else.
//  4. Ask the DATABASE, not the API, how many orders exist for that seat
//     (SELECT count(*) FROM orders WHERE seat_id = $1, using pool from ../src/db.js).
//     This is the real verdict; API answers can lie, rows can't.
//  5. Print a clear summary, e.g.
//        seat 123: 20 parallel requests -> 1x 201, 19x 409
//        orders in DB for seat 123: 1   => PASS
//     and set process.exitCode = 1 if more than one order exists.
//
// OPTIONAL: accept the base URL / event id from argv so the script is reusable.
//
// ALSO USEFUL FOR THE README: a pure-shell version using curl, e.g.
//   curl -s -X POST localhost:3000/events/1/seats/42/reserve \
//        -H 'content-type: application/json' -d '{"customerId":1}' &
//   curl -s -X POST localhost:3000/events/1/seats/42/reserve \
//        -H 'content-type: application/json' -d '{"customerId":1}' &
//   wait
// (the trailing & runs both in the background so they start together).
// =============================================================================
import { pool } from "../src/db.js";

async function main() {
  // TODO(step 5): implement the race demonstration described above.
  void pool;
  throw new Error("Step 5 not implemented yet: see the comments in scripts/race.ts");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
