-- =============================================================================
-- Schema: customers, events, seats and orders
-- =============================================================================
-- A schema is the set of tables, columns, types and rules of the database. It is
-- the hardest part of a service to change later (everything depends on it and
-- the data inside must survive), so the rules live here, in the database.
--
--   customers : people who buy tickets
--   events    : a show at a venue, on a date
--   seats     : one row per seat PER EVENT (the same physical seat at two
--               events is two rows, each with its own status and price)
--   orders    : one row per sold seat
--
-- Design decisions
--
-- 1) Primary keys carry no meaning.
--    Every table uses `id integer GENERATED ALWAYS AS IDENTITY`. Real-world
--    values such as an email stay in normal columns (UNIQUE where they must not
--    repeat), because people change emails and every table pointing at the key
--    would break.
--
-- 2) Foreign keys, with a deliberate ON DELETE for each one.
--    CASCADE removes the children, RESTRICT refuses while children exist,
--    SET NULL keeps the children and forgets the parent.
--      * orders.customer_id -> RESTRICT: money records must never vanish
--        because a customer was tidied up.
--      * orders.seat_id     -> RESTRICT: same reason.
--      * seats.event_id     -> CASCADE: deleting an event removes its seats,
--        but the delete is refused as a whole while any of those seats has an
--        order (the RESTRICT above wins).
--
-- 3) One fact in one place.
--    A seat reaches its event through seats.event_id, so orders do not repeat
--    the event. The deliberate exception is orders.price_cents, a copy of the
--    seat's price AT THE TIME OF SALE: the price paid and today's price are
--    different facts.
--
-- 4) Narrow types.
--    * Money is integer cents, never a float (0.1 + 0.2 != 0.3 in binary
--      floating point).
--    * Times are timestamptz, never a timestamp without a time zone.
--    * Statuses are enums, so the database rejects typos.
--
-- 5) NOT NULL by default.
--    Nothing here is legitimately absent, and NULL breaks comparisons
--    (`status != 'x'` silently skips NULL rows).
--
-- 6) A seat cannot be sold twice, and the database enforces it.
--    orders.seat_id is UNIQUE, so a second order for the same seat is refused
--    even when two requests run at the same instant. UNIQUE (event_id,
--    section, row_label, seat_number) stops duplicate seats inside an event.
--
-- 7) The free-seats query filters on event_id and status, so seats has an index
--    on exactly those columns (seats_event_status_idx).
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
