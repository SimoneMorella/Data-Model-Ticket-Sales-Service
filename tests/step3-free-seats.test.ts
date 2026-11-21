// Checks for STEP 3. Run: npm run test:step3
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { pool } from "../src/db.js";

const app = buildApp();
let eventId: number;

beforeAll(async () => {
  await app.ready();
  // Pick the event with the most seats: the hardest case for performance.
  const { rows } = await pool.query(
    "SELECT event_id FROM seats GROUP BY event_id ORDER BY count(*) DESC LIMIT 1",
  );
  eventId = rows[0].event_id;
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("step 3: list free seats", () => {
  it("returns only free seats of that event", async () => {
    const res = await app.inject({ method: "GET", url: `/events/${eventId}/seats/free` });
    expect(res.statusCode).toBe(200);
    const { seats } = res.json();
    expect(Array.isArray(seats)).toBe(true);
    expect(seats.length).toBeGreaterThan(0);

    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM seats WHERE event_id = $1 AND status = 'free'",
      [eventId],
    );
    expect(seats.length).toBe(rows[0].n);
  });

  it("answers in under 200 ms", async () => {
    await app.inject({ method: "GET", url: `/events/${eventId}/seats/free` }); // warm-up
    const start = performance.now();
    await app.inject({ method: "GET", url: `/events/${eventId}/seats/free` });
    const ms = performance.now() - start;
    console.log(`list free seats took ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(200);
  });

  it("404 for an unknown event and 400 for a bad id", async () => {
    const missing = await app.inject({ method: "GET", url: "/events/999999999/seats/free" });
    expect(missing.statusCode).toBe(404);
    const bad = await app.inject({ method: "GET", url: "/events/abc/seats/free" });
    expect(bad.statusCode).toBe(400);
  });
});
