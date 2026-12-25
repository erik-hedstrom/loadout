-- PROPOSED source-schema changes. DO NOT APPLY without approval.
-- Each block is independent. Option A is needed only if updated_at is not reliably set by the app.
-- Option B is the escape hatch if the nightly key scan becomes too expensive (see design.md section 3).

-- ---- Option A (recommended if updated_at is not guaranteed): trigger that stamps updates ----
-- clock_timestamp() is used instead of now(), because now() is the START time of the transaction
-- and a long transaction would stamp an old value.
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER orders_touch_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER order_items_touch_updated_at BEFORE UPDATE ON order_items
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER customers_touch_updated_at BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---- Option A2: index that makes the watermark query cheap (write overhead + storage cost) ----
CREATE INDEX CONCURRENTLY orders_updated_at_idx      ON orders (updated_at);
CREATE INDEX CONCURRENTLY order_items_updated_at_idx ON order_items (updated_at);
CREATE INDEX CONCURRENTLY customers_updated_at_idx   ON customers (updated_at);

-- ---- Option B (only if key-set scans become too costly): tombstone table fed by delete trigger ----
-- Captures hard deletes including ON DELETE CASCADE, because row-level triggers fire for cascades.
CREATE TABLE sync_tombstones (
  table_name  text        NOT NULL,
  pk          bigint      NOT NULL,
  deleted_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (table_name, deleted_at, pk)
);

CREATE OR REPLACE FUNCTION record_tombstone() RETURNS trigger AS $$
BEGIN
  INSERT INTO sync_tombstones (table_name, pk) VALUES (TG_TABLE_NAME, OLD.id);
  RETURN OLD;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER orders_tombstone AFTER DELETE ON orders
  FOR EACH ROW EXECUTE FUNCTION record_tombstone();
CREATE TRIGGER order_items_tombstone AFTER DELETE ON order_items
  FOR EACH ROW EXECUTE FUNCTION record_tombstone();
-- A tombstone cleanup job (delete rows older than the retention window that is
-- longer than the longest gap between successful syncs) is also needed.

-- ---- Read-only role for the extractor (needed regardless of option) ----
-- CREATE ROLE sync_reader LOGIN PASSWORD '<from secret manager>';
-- GRANT CONNECT ON DATABASE app TO sync_reader;
-- GRANT USAGE ON SCHEMA public TO sync_reader;
-- GRANT SELECT ON customers, orders, order_items TO sync_reader;
