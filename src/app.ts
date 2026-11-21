// PROVIDED FILE - builds the HTTP server and plugs in your two endpoints.
// Kept separate from server.ts so tests can call the app without opening a port.
import Fastify from "fastify";
import { freeSeatsRoute } from "./routes/freeSeats.js";
import { reserveRoute } from "./routes/reserve.js";

export function buildApp() {
  const app = Fastify({ logger: false });
  app.register(freeSeatsRoute); // step 3
  app.register(reserveRoute); // step 4
  return app;
}
