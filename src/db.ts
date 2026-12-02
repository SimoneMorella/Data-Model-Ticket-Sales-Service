// PROVIDED FILE - you don't need to edit this.
//
// A "pool" is a set of reusable database connections. Opening a connection is
// slow, so the app keeps several open and lends them out per query.
// This matters for the race exercise: two requests running at the same time
// use TWO different connections, which is exactly how a double sale happens.
//
// Tip: pool.query(sql, params) runs one statement. For several statements that
// must succeed or fail together (a transaction) use:
//   const client = await pool.connect();
//   try { await client.query("BEGIN"); ...; await client.query("COMMIT"); }
//   catch (e) { await client.query("ROLLBACK"); throw e; }
//   finally { client.release(); }
import pg from "pg";

export const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://tickets:tickets@localhost:5433/tickets";

export const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 20 });
