-- PostgreSQL extract for orders (one read-only snapshot for everything the run needs).
-- Run as a single transaction by the sync job; write each result set to its own file.
-- Bind parameter: :lower_bound (timestamptz). NULL = initial load or forced full reload.
-- Lower bound = last APPLIED watermark minus LOOKBACK (6 hours, see DESIGN.md).

BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';                       -- row text (and so the md5) must be deterministic
SET LOCAL statement_timeout = '30min';
SET LOCAL idle_in_transaction_session_timeout = '5min';

-- 1. Snapshot time. Run this first: it becomes the next watermark if the apply commits.
SELECT now() AS snapshot_ts;

-- 2a. Changed rows (incremental). Each row carries row_fp, an int64 fingerprint of the synced columns.
WITH fp AS (
  SELECT o.order_id, o.customer_id, o.total_cents, o.order_status, o.created_at, o.updated_at,
         ('x' || substr(md5(row(o.order_id, o.customer_id, o.total_cents, o.order_status,
                                o.created_at, o.updated_at)::text), 1, 16))::bit(64)::bigint AS row_fp
  FROM orders o
)
SELECT *
FROM fp
WHERE :lower_bound::timestamptz IS NULL
   OR updated_at >= :lower_bound::timestamptz;

-- 2b. Full primary-key set (for hard-delete detection). Same snapshot, so no race with 2a.
SELECT order_id FROM orders;

-- 2c. Aggregates for reconciliation. Same snapshot as 2a and 2b.
WITH fp AS (
  SELECT o.order_id, o.total_cents,
         ('x' || substr(md5(row(o.order_id, o.customer_id, o.total_cents, o.order_status,
                                o.created_at, o.updated_at)::text), 1, 16))::bit(64)::bigint AS row_fp
  FROM orders o
)
SELECT COUNT(*)                          AS src_count,
       COALESCE(SUM(total_cents), 0)     AS src_sum,
       COALESCE(BIT_XOR(row_fp), 0)      AS src_xor
FROM fp;

COMMIT;
