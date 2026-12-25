-- TEST FIXTURE ONLY. Builds a sample customers schema with deliberate duplicates.
-- Assumed production shape (unverified, the real repo was not available):
--   accounts(id), customers(id, account_id, email, created_at, updated_at),
--   orders(customer_id), support_tickets(customer_id)
-- Refuses to run unless the current database name contains "test".

DO $$
BEGIN
  IF current_database() NOT LIKE '%test%' THEN
    RAISE EXCEPTION 'refusing to drop/recreate tables in non-test database: %', current_database();
  END IF;
END $$;

DROP TABLE IF EXISTS support_tickets, orders, customers, accounts CASCADE;

CREATE TABLE accounts (
  id   bigint PRIMARY KEY,
  name text   NOT NULL
);

CREATE TABLE customers (
  id         bigint PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts(id),
  email      text,                       -- nullable today; blanks are possible
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id          bigint PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES customers(id),
  total_cents integer NOT NULL
);

CREATE TABLE support_tickets (
  id          bigint PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES customers(id),
  subject     text NOT NULL
);

INSERT INTO accounts (id, name) VALUES (1, 'Acme'), (2, 'Globex');

-- Deliberate cases:
--  1,2   exact duplicate 'ana@example.com' across two accounts (global conflict, scoped OK)
--  3,4   case variant 'Ben@' vs 'ben@' (no conflict under exact rule)
--  5,6   NULL emails (multiple NULLs must remain allowed)
--  7,8   blank '' duplicates (conflict under exact rule; need a decision)
--  9,10  whitespace variant ' carl@' vs 'carl@' (no conflict under exact rule)
--  11    unique control row
INSERT INTO customers (id, account_id, email, created_at) VALUES
  (1,  1, 'ana@example.com',  '2026-01-05'),
  (2,  2, 'ana@example.com',  '2026-02-05'),
  (3,  1, 'Ben@Example.com',  '2026-01-06'),
  (4,  2, 'ben@example.com',  '2026-02-06'),
  (5,  1, NULL,               '2026-01-07'),
  (6,  1, NULL,               '2026-01-08'),
  (7,  1, '',                 '2026-01-09'),
  (8,  2, '',                 '2026-02-09'),
  (9,  1, ' carl@example.com','2026-01-10'),
  (10, 2, 'carl@example.com', '2026-02-10'),
  (11, 1, 'dee@example.com',  '2026-01-11');

INSERT INTO orders (id, customer_id, total_cents) VALUES
  (201, 2, 1000), (202, 2, 2500), (203, 11, 500);

INSERT INTO support_tickets (id, customer_id, subject) VALUES
  (301, 2, 'Refund question'), (302, 4, 'Login');
