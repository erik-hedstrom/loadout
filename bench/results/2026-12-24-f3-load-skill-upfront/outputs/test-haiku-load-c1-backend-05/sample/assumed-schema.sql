-- ASSUMED invoice schema, for local development and integration tests only.
-- The real project schema was not available in this folder. Replace this with the
-- real table definitions and confirm each assumption listed in OPERATIONS.md.
--
-- Assumptions:
--   * invoices.status is one of 'draft', 'open', 'paid', 'void'. Only 'open' is
--     collectible; anything else (including 'canceled' if you add it) is ineligible.
--   * invoices.due_date is a calendar DATE, interpreted in the account's timezone.
--   * invoices.amount_due_cents is the unpaid balance in minor units (2 decimals assumed).
--   * accounts.timezone is an IANA name such as 'America/New_York'.

CREATE TABLE accounts (
  id        uuid PRIMARY KEY,
  name      text NOT NULL,
  timezone  text NOT NULL
);

CREATE TABLE customers (
  id          uuid PRIMARY KEY,
  account_id  uuid NOT NULL REFERENCES accounts (id),
  name        text,
  email       text
);

CREATE TABLE invoices (
  id                uuid PRIMARY KEY,
  account_id        uuid NOT NULL REFERENCES accounts (id),
  customer_id       uuid NOT NULL REFERENCES customers (id),
  number            text NOT NULL,
  status            text NOT NULL CHECK (status IN ('draft', 'open', 'paid', 'void')),
  due_date          date NOT NULL,
  amount_due_cents  bigint NOT NULL CHECK (amount_due_cents >= 0),
  currency          char(3) NOT NULL
);

-- Sample rows (realistic shape, fictional data)
INSERT INTO accounts (id, name, timezone) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'Harbor Print Co', 'America/New_York'),
  ('a0000000-0000-4000-8000-000000000002', 'Kauai Surf Supply', 'Pacific/Honolulu');

INSERT INTO customers (id, account_id, name, email) VALUES
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Ada Sample', 'ada.sample@example.com'),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'No Email Ltd', NULL);

INSERT INTO invoices (id, account_id, customer_id, number, status, due_date, amount_due_cents, currency) VALUES
  ('10000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'INV-1001', 'open', '2026-12-20', 125000, 'USD'),
  ('10000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'INV-1002', 'paid', '2026-12-10', 80000, 'USD'),
  ('10000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'INV-1003', 'void', '2026-12-10', 45000, 'USD'),
  ('10000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'INV-1004', 'open', '2026-12-24', 30000, 'USD'),
  ('10000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'INV-1005', 'open', '2026-12-15', 99900, 'USD'),
  ('10000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'INV-2001', 'open', '2026-12-23', 15000, 'USD');
