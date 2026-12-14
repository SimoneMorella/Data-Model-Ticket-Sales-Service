// Builds the HTTP server and plugs in the two endpoints.
// Kept separate from server.ts so tests can call the app without opening a port.
import Fastify from "fastify";
import { freeSeatsRoute } from "./routes/freeSeats.js";
import { reserveRoute } from "./routes/reserve.js";

export function buildApp() {
  const app = Fastify({ logger: false });
  app.register(freeSeatsRoute); // GET /events/:eventId/seats/free
  app.register(reserveRoute); // POST /orders
  return app;
}
