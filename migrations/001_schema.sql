-- =============================================================================
-- STEP 1 - DESIGN THE SCHEMA                                    [YOUR TURN]
-- =============================================================================
-- A schema is the set of tables, columns, types and rules of your database.
-- It is the hardest thing to change later (everything depends on it and the
-- data inside must survive), so this step is where careful thinking pays off.
--
-- WHAT YOU MUST PRODUCE
-- Write CREATE TABLE statements below for (at least) these four tables.
-- The tests and later steps rely on the table and column NAMES in bold:
--
--   customers : id, email, name, created_at
--   events    : id, name, venue, starts_at, created_at
--   seats     : id, event_id, section, row_label, seat_number, price_cents, status
--   orders    : id, customer_id, seat_id, event_id (optional), price_cents,
--               status, created_at
--
-- HOW TO RUN IT
--   npm run db:up        (starts Postgres in Docker)
--   npm run db:reset     (wipes the DB and applies this file - repeat as you edit)
--   npm run test:step1   (checks your schema; tells you what's missing)
--
-- -----------------------------------------------------------------------------
-- RULES FROM THE LESSON, AND HOW TO APPLY EACH ONE
-- -----------------------------------------------------------------------------
-- 1) PRIMARY KEY THAT MEANS NOTHING
--    Every table gets `id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY`.
--    The database hands out 1, 2, 3... Do NOT use email or "seat A-12" as the
--    key: people change emails, and every table pointing at it would break.
--    Keep such real-world values as normal columns (add UNIQUE where they must
--    not repeat, e.g. customers.email).
--
-- 2) FOREIGN KEYS ARE NOT DECORATION
--    `customer_id integer NOT NULL REFERENCES customers(id)` makes it
--    impossible to store an order for a customer that doesn't exist.
--    Decide ON DELETE deliberately for each one:
--      CASCADE   -> deleting the parent deletes the children
--      RESTRICT  -> refuse to delete the parent while children exist
--      SET NULL  -> keep children, forget the parent (column must be nullable)
--    Think: should deleting a customer erase their orders (money records)?
--    Should deleting an event erase its seats? Pick and justify in a comment.
--
-- 3) ONE FACT IN ONE PLACE
--    A seat belongs to an event via seats.event_id. The venue/event name lives
--    on events, not repeated on every seat or order.
--    The deliberate exception: orders.price_cents copies the seat's price AT
--    THE TIME OF SALE. Today's price and the price paid are different facts.
--
-- 4) CHOOSE TYPES NARROWLY
--    * Money: NEVER float. Use integer cents (price_cents integer) or numeric.
--      0.1 + 0.2 != 0.3 in floating point, and the books drift.
--    * Time: ALWAYS `timestamptz` (timestamp WITH time zone), never plain
--      `timestamp`. Default created_at to now().
--    * Status: don't use free-form text. Either a Postgres ENUM
--      (CREATE TYPE seat_status AS ENUM (...)) or text with a CHECK constraint
--      (CHECK (status IN ('free','reserved'))). Then the DB rejects typos.
--
-- 5) NULLABLE ONLY WHEN ABSENCE IS LEGITIMATE
--    Default to NOT NULL, with a DEFAULT where sensible (status DEFAULT 'free').
--    NULL breaks comparisons: `status != 'done'` silently skips NULL rows.
--
-- 6) NO REPEATED COLUMN GROUPS
--    Not needed in this brief, but remember it: tag1, tag2, tag3 columns ->
--    a separate table instead.
--
-- -----------------------------------------------------------------------------
-- DESIGN QUESTIONS THAT PREPARE STEP 4 (the race)
-- -----------------------------------------------------------------------------
-- Think now, because the schema is where "a seat can't be sold twice" can be
-- guaranteed best:
--   * A seat has a status (free / reserved). Reserving = flipping it once.
--   * Should one seat be allowed to have two orders? How could the DATABASE
--     itself refuse the second one? (Hint: a UNIQUE constraint on
--     orders.seat_id. A constraint is enforced even when two requests run at
--     the same instant - application code checks are not.)
--   * Make (event_id, section, row_label, seat_number) UNIQUE so the seed can't
--     create duplicate seats.
--
-- -----------------------------------------------------------------------------
-- STEP 3 PREPARATION
-- -----------------------------------------------------------------------------
-- "List free seats for an event" must answer in < 200 ms over 10k+ rows.
-- Look at that query's WHERE clause (event_id and status) and add a CREATE INDEX
-- that serves it. Come back here in step 3 once you've measured with EXPLAIN.
--
-- Write your SQL below this line.
-- =============================================================================
CREATE TABLE customers (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email text NOT NULL UNIQUE,
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE events (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE,
    venue text NOT NULL,
    starts_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TYPE seat_status AS ENUM ('free', 'reserved');

CREATE TABLE seats (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    section text NOT NULL,
    row_label text NOT NULL,
    seat_number integer NOT NULL,
    price_cents integer NOT NULL CHECK (price_cents >= 0),
    status seat_status NOT NULL DEFAULT 'free',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (event_id, section, row_label, seat_number)
);

CREATE INDEX seats_event_status_idx ON seats (event_id, status);

CREATE TYPE order_status AS ENUM('pending', 'paid', 'cancelled');

CREATE TABLE orders (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id integer NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    seat_id integer NOT NULL UNIQUE REFERENCES seats(id) ON DELETE RESTRICT,
    price_cents integer NOT NULL CHECK (price_cents >= 0),
    status order_status NOT NULL DEFAULT 'pending',
    created_at timestamptz NOT NULL DEFAULT now()
);
