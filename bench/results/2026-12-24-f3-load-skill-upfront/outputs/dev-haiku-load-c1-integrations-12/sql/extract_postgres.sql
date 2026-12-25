-- PostgreSQL extract, run by the extractor on the nightly job.
-- Every statement runs inside ONE transaction so that all reads share one snapshot.
-- Prefer a read replica / hot standby so long snapshots do not hold back vacuum on the primary (needs approval).

BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;

-- 0. Snapshot time from the SOURCE clock. This first statement takes the snapshot.
--    The watermark is always a source-clock value; the runner's clock is never used.
SELECT clock_timestamp() AS snapshot_at;          -- bind as @snapshot_at

-- 1. Schema fingerprint input (compare with sync_state.schema_fingerprint; halt on mismatch)
SELECT table_name, column_name, data_type, is_nullable, ordinal_position
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name IN ('customers', 'orders', 'order_items')
ORDER BY table_name, ordinal_position;

-- 2. Changed rows. Window start = last committed watermark minus overlap (1 hour).
--    The overlap catches rows whose transaction started before the last snapshot but committed after it.
--    Explicit column list: never SELECT *.
SELECT id, customer_id, status, total_cents, created_at, updated_at,
       md5(concat_ws('|', id, customer_id, status, total_cents, created_at, updated_at)) AS _row_hash
FROM orders
WHERE updated_at >= @window_start                 -- bind: watermark - INTERVAL '1 hour'
ORDER BY id;                                      -- for large tables, page by id: WHERE id > @last_id ... LIMIT n

-- 3. Full key set for delete detection. Index-only scan on the primary key; ids only.
SELECT id FROM orders ORDER BY id;

-- 4. Row count and key count from the same snapshot (feeds reconciliation).
SELECT count(*) AS source_rows FROM orders;

COMMIT;
