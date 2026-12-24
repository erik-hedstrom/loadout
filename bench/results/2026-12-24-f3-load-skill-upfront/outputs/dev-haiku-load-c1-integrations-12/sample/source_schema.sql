-- SAMPLE source schema (PostgreSQL 15+). Assumed for design purposes; replace with the real DDL.
-- Assumed volumes/behaviour are listed in docs/design.md section 1.

CREATE TABLE customers (
  id          bigint PRIMARY KEY,
  email       text        NOT NULL,
  full_name   text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id           bigint PRIMARY KEY,            -- stable, never reused, never updated
  customer_id  bigint      NOT NULL REFERENCES customers (id),
  status       text        NOT NULL,          -- pending | shipped | cancelled ...
  total_cents  integer     NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()  -- ASSUMED: app sets on every UPDATE
);

CREATE TABLE order_items (
  id           bigint PRIMARY KEY,
  order_id     bigint      NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  sku          text        NOT NULL,
  qty          integer     NOT NULL,
  price_cents  integer     NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- NOTE: ON DELETE CASCADE means deleting an order silently hard-deletes its order_items
-- rows. Their updated_at is never touched, so a watermark query cannot see those deletes.

-- Sample seed rows (for manual testing against a scratch database only)
INSERT INTO customers (id, email, full_name, updated_at) VALUES
  (1, 'ana@example.test', 'Ana Ruiz',  '2026-12-20 09:00+00'),
  (2, 'bo@example.test',  'Bo Chen',   '2026-12-20 09:00+00');

INSERT INTO orders (id, customer_id, status, total_cents, updated_at) VALUES
  (100, 1, 'pending', 4500, '2026-12-20 10:00+00'),
  (101, 2, 'pending', 1200, '2026-12-20 10:00+00');

INSERT INTO order_items (id, order_id, sku, qty, price_cents, updated_at) VALUES
  (5000, 100, 'SKU-A', 2, 2250, '2026-12-20 10:00+00'),
  (5001, 101, 'SKU-B', 1, 1200, '2026-12-20 10:00+00');
