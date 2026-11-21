// PROVIDED FILE - wipes ALL tables so you can re-run migrations from scratch.
// Run via: npm run db:reset  (development only!)
import { pool } from "./db.js";

pool
  .query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
  .then(() => console.log("database wiped"))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
