// Checks for STEP 2. Run: npm run test:step2
import { afterAll, describe, expect, it } from "vitest";
import { pool } from "../src/db.js";

afterAll(() => pool.end());

describe("step 2: seed", () => {
  it("has at least 10,000 seats", async () => {
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM seats");
    expect(rows[0].n, "run npm run seed").toBeGreaterThanOrEqual(10_000);
  });

  it("spreads seats over at least 3 events", async () => {
    const { rows } = await pool.query("SELECT count(DISTINCT event_id)::int AS n FROM seats");
    expect(rows[0].n).toBeGreaterThanOrEqual(3);
  });

  it("has at least one customer", async () => {
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM customers");
    expect(rows[0].n).toBeGreaterThanOrEqual(1);
  });

  it("starts with free seats", async () => {
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM seats WHERE status = 'free'");
    expect(rows[0].n).toBeGreaterThan(0);
  });
});
