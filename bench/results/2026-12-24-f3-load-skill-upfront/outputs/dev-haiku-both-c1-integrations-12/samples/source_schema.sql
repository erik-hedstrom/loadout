-- SAMPLE source schema (assumed; replace with the real DDL after confirming).
-- Assumptions:
--   * bigint identity primary keys, never reused
--   * updated_at set by the application on every UPDATE (verify; see trigger below)
--   * no soft-delete column; hard DELETEs happen

CREATE TABLE customers (
  customer_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email        text        NOT NULL,
  status       text        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  order_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id  bigint      NOT NULL REFERENCES customers (customer_id),
  total_cents  bigint      NOT NULL,
  order_status text        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- FLAG (schema change, needs approval): index for the incremental extract.
-- CREATE INDEX CONCURRENTLY orders_updated_at_idx ON orders (updated_at);

-- FLAG (schema change, needs approval): enforce updated_at in the database
-- so application code that bypasses the ORM cannot skip it.
-- CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger
--   LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
-- CREATE TRIGGER orders_touch BEFORE UPDATE ON orders
--   FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
