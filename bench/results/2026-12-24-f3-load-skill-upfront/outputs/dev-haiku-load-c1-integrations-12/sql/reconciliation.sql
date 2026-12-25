-- Reconciliation checks, run AFTER a successful apply (BigQuery). Results go to app_ops.recon_results.
-- Expected after a successful run: target key set == snapshot key set exactly, because the target
-- has just been made equal to the snapshot. Any difference is a failure, not a tolerance.
-- The staging key table is kept until these checks pass.

-- R1. Key-set equality and uniqueness (one row, all checks)
WITH t AS (SELECT id FROM `project.app_raw.orders`),
     k AS (SELECT id FROM `project.app_stage.orders_keys`)
SELECT
  (SELECT COUNT(*) FROM t)                                        AS target_rows,
  (SELECT COUNT(*) FROM k)                                        AS snapshot_keys,      -- expect = target_rows
  (SELECT COUNT(*) FROM t WHERE id NOT IN (SELECT id FROM k))     AS target_only,        -- expect 0
  (SELECT COUNT(*) FROM k WHERE id NOT IN (SELECT id FROM t))     AS source_only,        -- expect 0
  (SELECT COUNT(*) FROM (SELECT id FROM t GROUP BY id HAVING COUNT(*) > 1)) AS duplicate_keys; -- expect 0
-- Pass when: target_rows = snapshot_keys AND target_only = 0 AND source_only = 0 AND duplicate_keys = 0.
-- NOT IN is safe here because id is NOT NULL in both tables.

-- R2. Freshness and clock sanity (watermark is a source-clock value)
SELECT
  (SELECT watermark FROM `project.app_ops.sync_state` WHERE table_name = 'orders') AS watermark,
  (SELECT MAX(updated_at) FROM `project.app_raw.orders`)                           AS max_target_updated_at,
  TIMESTAMP_DIFF(CURRENT_TIMESTAMP(),
    (SELECT watermark FROM `project.app_ops.sync_state` WHERE table_name = 'orders'), HOUR) AS lag_hours;
-- Pass when: max_target_updated_at <= watermark (a row cannot be newer than the snapshot it came from).
--            lag_hours <= 26 (alert threshold).

-- R3. Delete plausibility (catches a source read that silently returned partial data)
SELECT rows_deleted, rows_upserted,
       SAFE_DIVIDE(rows_deleted, rows_deleted + (SELECT COUNT(*) FROM `project.app_raw.orders`)) AS delete_ratio
FROM `project.app_ops.sync_runs`
WHERE run_id = @run_id AND table_name = 'orders';
-- Alert when delete_ratio > 0.01 (tune after one month of baseline).

-- R4. Full row-hash verification (weekly, not nightly: needs a full source hash scan).
--     app_stage.orders_hash is loaded from: SELECT id, md5(...) AS _row_hash FROM orders  (same snapshot)
SELECT COUNT(*) AS mismatched_rows
FROM `project.app_raw.orders` AS T
JOIN `project.app_stage.orders_hash` AS H USING (id)
WHERE T._row_hash IS DISTINCT FROM H._row_hash;   -- expect 0

-- R5. Cross-table consistency (orders vs order_items). Run only when both tables synced at the same snapshot.
--     Expect zero orphans after cascades are applied: order_items whose order no longer exists.
SELECT COUNT(*) AS orphan_items
FROM `project.app_raw.order_items` AS I
WHERE NOT EXISTS (SELECT 1 FROM `project.app_raw.orders` AS O WHERE O.id = I.order_id);
