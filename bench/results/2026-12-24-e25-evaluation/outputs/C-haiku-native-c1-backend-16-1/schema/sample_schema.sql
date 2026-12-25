-- ASSUMED SCHEMA for the isolated test database only.
-- Replace with your real customers schema before using any of this against a real database.
-- Assumes PostgreSQL 13+ and that customers.email is plain text (not citext).

CREATE TABLE customers (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id  bigint NOT NULL,
  name        text   NOT NULL,
  email       text   NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz NULL
);

CREATE TABLE orders (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id  bigint NOT NULL REFERENCES customers(id),
  total_cents  integer NOT NULL
);

CREATE TABLE support_tickets (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id  bigint NOT NULL REFERENCES customers(id),
  subject      text NOT NULL
);

CREATE TABLE customer_identities (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id  bigint NOT NULL REFERENCES customers(id),
  provider     text NOT NULL,
  subject      text NOT NULL,
  UNIQUE (provider, subject)
);
