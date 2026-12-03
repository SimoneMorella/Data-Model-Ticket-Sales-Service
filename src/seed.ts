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
  // A dedicated connection, so BEGIN/COMMIT apply to every statement below.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Empty everything so the seed can be re-run. RESTART IDENTITY makes ids start at 1 again.
    await client.query("TRUNCATE orders, seats, events, customers RESTART IDENTITY CASCADE");

    // TODO(step 2a): insert 3 customers (email, name).
      await client.query("INSERT INTO customers (email, name) VALUES ($1, $2), ($3, $4), ($5, $6)", [
          "nicole@example.com", "Nicole",
          "simon@example.com", "Simon",
          "alex@example.com", "Alex"
      ])
    // TODO(step 2b): insert 6 events (name, venue, starts_at).
      await client.query(`
      INSERT INTO events (name, venue, starts_at)
      SELECT 'Event ' || n,
             'Venue ' || n,
             now() + (n * interval '1 month 1 day')
      FROM generate_series(1, 6) AS n`);

    // TODO(step 2c): insert the seats with generate_series.
      await client.query(`
      INSERT INTO seats (event_id, section, row_label, seat_number, price_cents)
      SELECT e.id,
             s.section,
             chr(96 + r.row_label_num) AS row_label,
             n.num AS seat_number,
             CASE WHEN s.section = 'A' THEN 5000
             WHEN s.section = 'B' THEN 4000
             ELSE 3000 END AS price_cents
    FROM events e,
      unnest(ARRAY['A','B','C','D', 'E', 'F', 'G', 'H']) AS s(section),
      generate_series(1, 10) AS r(row_label_num),
      generate_series(1, 25) AS n(num)
      `);


    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

seed()
  .then(() => console.log("seeded"))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
