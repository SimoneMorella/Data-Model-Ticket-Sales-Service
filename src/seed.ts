// =============================================================================
// STEP 2 - SEED THE DATABASE                                     [YOUR TURN]
// =============================================================================
// "Seeding" = filling the database with realistic test data so you can test
// against a meaningful size. The brief requires AT LEAST 10,000 seat rows
// spread across SEVERAL events.
//
// RUN:  npm run seed      CHECK:  npm run test:step2
//
// WHAT TO DO
//  1. Insert a few customers (at least 1; the reserve endpoint needs one).
//  2. Insert several events (e.g. 5), with different names/venues/dates.
//  3. For each event insert a grid of seats, e.g. 4 sections x 50 rows x 10
//     seats = 2,000 seats per event -> 5 events = 10,000. Aim a little above
//     (e.g. 6 events) so you're safely over the line.
//  4. All seats start with status 'free'. Give seats a price in CENTS (integer).
//
// HOW (two options, pick one and understand it)
//  A) SQL generate_series - let Postgres generate rows itself, very fast:
//       INSERT INTO seats (event_id, section, row_label, seat_number, price_cents)
//       SELECT e.id, s.section, r.row_label, n.num, 5000
//       FROM events e,
//            unnest(ARRAY['A','B','C','D']) AS s(section),
//            generate_series(1, 50) AS r(row_label_num) ...
//     (generate_series(1, 10) gives you the numbers 1..10; cross joins multiply
//     the sets together, which is exactly what a grid is.)
//  B) A loop in TypeScript that builds arrays and inserts in BATCHES of ~1000
//     rows using one multi-row INSERT or `unnest($1::int[], $2::text[], ...)`.
//     Avoid awaiting 10,000 separate single-row INSERTs: it works but is slow.
//
// MAKE IT RE-RUNNABLE
//  Running the seed twice shouldn't double the data or crash on UNIQUE
//  constraints. Simplest: at the start, `TRUNCATE orders, seats, events,
//  customers RESTART IDENTITY CASCADE` (adjust to your table names), or use
//  `ON CONFLICT DO NOTHING`. Wrap everything in a transaction so a failure
//  leaves no half-filled data.
//
// WHY IT MATTERS
//  A query that's instant on 20 rows can crawl on 10,000+. Seeding early is
//  how you catch that before a reviewer does (step 3).
// =============================================================================
import { pool } from "./db.js";

async function seed() {
  // TODO(step 2): implement the seed described above.
  throw new Error("Step 2 not implemented yet: see the comments in src/seed.ts");
}

seed()
  .then(() => console.log("seeded"))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
