// Checks for STEP 1. Run: npm run test:step1
// Failure messages explain what to fix. Read them - they are part of the lesson.
import { afterAll, describe, expect, it } from "vitest";
import { pool } from "../src/db.js";

afterAll(() => pool.end());

const USER_TABLES = `
  SELECT table_name FROM information_schema.tables
  WHERE table_schema = 'public' AND table_name <> 'schema_migrations'`;

describe("step 1: schema", () => {
  it("has the four tables (customers, events, seats, orders)", async () => {
    const { rows } = await pool.query(USER_TABLES);
    const names = rows.map((r) => r.table_name);
    for (const t of ["customers", "events", "seats", "orders"]) {
      expect(names, `table "${t}" missing - did you run npm run db:reset?`).toContain(t);
    }
  });

  it("has at least 3 foreign keys", async () => {
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY' AND table_schema = 'public'",
    );
    expect(rows[0].n).toBeGreaterThanOrEqual(3);
  });

  it("every table has a primary key", async () => {
    const { rows } = await pool.query(
      `SELECT t.table_name FROM information_schema.tables t
       WHERE t.table_schema = 'public' AND t.table_name <> 'schema_migrations'
         AND NOT EXISTS (SELECT 1 FROM information_schema.table_constraints c
           WHERE c.table_schema = 'public' AND c.table_name = t.table_name AND c.constraint_type = 'PRIMARY KEY')`,
    );
    expect(rows.map((r) => r.table_name), "tables without a primary key").toEqual([]);
  });

  it("uses no float types and no timezone-less timestamps", async () => {
    const { rows } = await pool.query(
      `SELECT table_name, column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name <> 'schema_migrations'
         AND data_type IN ('real','double precision','timestamp without time zone')`,
    );
    expect(rows, "use integer cents/numeric for money and timestamptz for time").toEqual([]);
  });

  it("has the columns the later steps need", async () => {
    const need: Record<string, string[]> = {
      customers: ["id", "email", "name", "created_at"],
      events: ["id", "name", "venue", "starts_at", "created_at"],
      seats: ["id", "event_id", "section", "row_label", "seat_number", "price_cents", "status"],
      orders: ["id", "customer_id", "seat_id", "price_cents", "status", "created_at"],
    };
    for (const [table, cols] of Object.entries(need)) {
      const { rows } = await pool.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1",
        [table],
      );
      const have = rows.map((r) => r.column_name);
      for (const c of cols) expect(have, `${table}.${c} missing`).toContain(c);
    }
  });

  it("created_at/starts_at are timestamptz", async () => {
    const { rows } = await pool.query(
      `SELECT table_name, column_name, data_type FROM information_schema.columns
       WHERE table_schema='public' AND column_name IN ('created_at','starts_at')`,
    );
    for (const r of rows) {
      expect(r.data_type, `${r.table_name}.${r.column_name}`).toBe("timestamp with time zone");
    }
  });

  it("the database itself refuses two orders for one seat (UNIQUE on orders.seat_id)", async () => {
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n
       FROM pg_index i
       JOIN pg_class c ON c.oid = i.indrelid
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = i.indkey[0]
       WHERE c.relname = 'orders' AND i.indisunique AND i.indnatts = 1 AND a.attname = 'seat_id'`,
    );
    expect(rows[0].n, "add UNIQUE on orders.seat_id (see step 4, option c)").toBeGreaterThan(0);
  });
});
