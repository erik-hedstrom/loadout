-- Reconciliation and monitoring queries. Run after each nightly run, and on a schedule for drift.

-- R1. Bucket checksums (run on BigQuery and on PostgreSQL with the same bucket count).
--     Any bucket whose (n, sum_total, xor_fp) differs is where to look. Keys are positive here.
-- BigQuery:
SELECT MOD(order_id, 997) AS bucket,
       COUNT(*)                       AS n,
       COALESCE(SUM(total_cents), 0)  AS sum_total,
       COALESCE(BIT_XOR(row_fp), 0)   AS xor_fp
FROM `raw_pg.orders`
GROUP BY bucket
ORDER BY bucket;
-- PostgreSQL: same shape, using the fingerprint CTE from postgres_extract.sql (2c) with GROUP BY order_id % 997.

-- R2. Freshness: hours since the last APPLIED checkpoint. Alert above 26.
SELECT TIMESTAMP_DIFF(CURRENT_TIMESTAMP(), MAX(recorded_at), HOUR) AS hours_since_apply
FROM `sync_control.sync_checkpoints`
WHERE entity = 'orders' AND status = 'APPLIED';

-- R3. Delete volume trend. Alert when today's deletes exceed 3x the 14-day median.
SELECT DATE(recorded_at) AS run_date, rows_deleted
FROM `sync_control.sync_checkpoints`
WHERE entity = 'orders' AND status = 'APPLIED'
  AND recorded_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 14 DAY)
ORDER BY run_date;

-- R4. Checkpoint chain: watermarks must strictly increase. Any row returned is a bug.
SELECT run_id, watermark, prev_watermark
FROM (
  SELECT run_id, watermark,
         LAG(watermark) OVER (PARTITION BY entity ORDER BY watermark) AS prev_watermark
  FROM `sync_control.sync_checkpoints`
  WHERE entity = 'orders' AND status = 'APPLIED'
)
WHERE prev_watermark IS NOT NULL AND watermark <= prev_watermark;

-- R5. Duplicate keys in target. Expected zero rows.
SELECT order_id, COUNT(*) AS n
FROM `raw_pg.orders`
GROUP BY order_id
HAVING COUNT(*) > 1;

-- R6. Stuck or orphaned runs: STARTED with no matching APPLIED or FAILED.
SELECT s.run_id
FROM `sync_control.sync_runs` s
WHERE s.entity = 'orders' AND s.status = 'STARTED'
  AND NOT EXISTS (SELECT 1 FROM `sync_control.sync_runs` e
                  WHERE e.run_id = s.run_id AND e.status IN ('OK', 'FAILED', 'GUARD_TRIPPED'));

-- R7. Post-run aggregate check: the last checkpoint's source aggregates must match the live target
--     when no source writes happened in between. Use only as an informational check; the authoritative
--     check is the in-transaction ASSERT in bigquery_apply.sql.
SELECT
  (SELECT COUNT(*) FROM `raw_pg.orders`)                       AS live_count,
  (SELECT src_count FROM `sync_control.sync_checkpoints`
   WHERE entity = 'orders' AND status = 'APPLIED'
   ORDER BY recorded_at DESC LIMIT 1)                          AS last_src_count;

-- P1. PostgreSQL: long-running transactions. The 6-hour lookback is only safe if none exceed it.
--     Run on the source before each extract. Alert when any row returns.
SELECT pid, usename, now() - xact_start AS xact_age, state, left(query, 120) AS query
FROM pg_stat_activity
WHERE xact_start IS NOT NULL
  AND now() - xact_start > interval '6 hours';
