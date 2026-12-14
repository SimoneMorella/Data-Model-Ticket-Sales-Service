// Reservation checks, including concurrent requests for one seat. Run: npm test
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { pool } from "../src/db.js";

const app = buildApp();
let eventId: number;
let customerId: number;

beforeAll(async () => {
  await app.ready();
  customerId = (await pool.query("SELECT id FROM customers LIMIT 1")).rows[0].id;
  eventId = (await pool.query("SELECT id FROM events ORDER BY id LIMIT 1")).rows[0].id;
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

async function freeSeatId(): Promise<number> {
  const { rows } = await pool.query(
    "SELECT id FROM seats WHERE event_id = $1 AND status = 'free' ORDER BY random() LIMIT 1",
    [eventId],
  );
  return rows[0].id;
}

const reserve = (seatId: number) =>
  app.inject({
    method: "POST",
    url: "/orders",
    payload: { seatId, customerId },
  });

describe("reserve", () => {
  it("reserves a free seat once, then answers 409", async () => {
    const seatId = await freeSeatId();
    expect((await reserve(seatId)).statusCode).toBe(201);
    expect((await reserve(seatId)).statusCode).toBe(409);
  });

  it("the seat leaves the free list after being reserved", async () => {
    const seatId = await freeSeatId();
    await reserve(seatId);
    const res = await app.inject({ method: "GET", url: `/events/${eventId}/seats/free` });
    const ids = res.json().seats.map((s: { id: number }) => s.id);
    expect(ids).not.toContain(seatId);
  });

  it("404 for an unknown seat, 400 for an invalid body", async () => {
    expect((await reserve(999999999)).statusCode).toBe(404);
    const bad = await app.inject({ method: "POST", url: "/orders", payload: { customerId } });
    expect(bad.statusCode).toBe(400);
  });

  it("50 concurrent requests for one seat: exactly one wins", async () => {
    for (let round = 0; round < 5; round++) {
      const seatId = await freeSeatId();
      const responses = await Promise.all(Array.from({ length: 50 }, () => reserve(seatId)));
      const codes = responses.map((r) => r.statusCode);
      expect(codes.filter((c) => c === 201), `round ${round}: ${codes}`).toHaveLength(1);
      expect(codes.filter((c) => c === 409)).toHaveLength(49);

      const { rows } = await pool.query("SELECT count(*)::int AS n FROM orders WHERE seat_id = $1", [seatId]);
      expect(rows[0].n).toBe(1);
    }
  });
});
