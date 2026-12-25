-- BigQuery apply for orders: one multi-statement transaction.
-- Parameters (bound by the job): @run_id STRING, @snapshot_ts TIMESTAMP,
--   @src_count INT64, @src_sum INT64, @src_xor INT64  (from the PostgreSQL snapshot)
-- Precondition: the load jobs have finished. Staging holds exactly this run's rows.
-- Any failing ASSERT or DML error aborts the transaction, so the checkpoint is not written
-- and the watermark does not move. This is the only place the watermark can advance.
-- Verify rollback behaviour in a sandbox dataset before relying on it.

-- All DECLAREs go first.
DECLARE n_target INT64;
DECLARE n_pending INT64;
DECLARE n_up INT64;
DECLARE n_del INT64;
DECLARE t_count INT64;
DECLARE t_sum INT64;
DECLARE t_xor INT64;

BEGIN TRANSACTION;

-- 0. Staging sanity.
ASSERT @src_count > 0
  AS 'source snapshot returned zero rows; refusing to apply';
ASSERT (SELECT COUNT(*) FROM `raw_pg_staging.orders_keys` WHERE run_id = @run_id) = @src_count
  AS 'staged key count does not match source snapshot count';
ASSERT (SELECT COUNT(DISTINCT order_id) FROM `raw_pg_staging.orders_changes` WHERE run_id = @run_id)
     = (SELECT COUNT(*) FROM `raw_pg_staging.orders_changes` WHERE run_id = @run_id)
  AS 'duplicate order_id in staged changes';

-- 1. Delete guard: refuse large deletes. Small absolute counts are allowed (ratio is noise on small tables).
SET n_target = (SELECT COUNT(*) FROM `raw_pg.orders`);
SET n_pending = (
  SELECT COUNT(*) FROM `raw_pg.orders` t
  WHERE NOT EXISTS (SELECT 1 FROM `raw_pg_staging.orders_keys` k
                    WHERE k.run_id = @run_id AND k.order_id = t.order_id)
);
ASSERT n_pending <= 100 OR n_pending <= 0.05 * n_target
  AS 'delete guard: too many pending deletes; needs human approval';

-- 2. Upserts. Change detection by row_fp, so unchanged rows are not rewritten.
MERGE `raw_pg.orders` T
USING (SELECT * FROM `raw_pg_staging.orders_changes` WHERE run_id = @run_id) S
ON T.order_id = S.order_id
WHEN MATCHED AND T.row_fp <> S.row_fp THEN
  UPDATE SET customer_id  = S.customer_id,
             total_cents  = S.total_cents,
             order_status = S.order_status,
             created_at   = S.created_at,
             updated_at   = S.updated_at,
             row_fp       = S.row_fp,
             synced_at    = CURRENT_TIMESTAMP()
WHEN NOT MATCHED BY TARGET THEN
  INSERT (order_id, customer_id, total_cents, order_status, created_at, updated_at, row_fp, synced_at)
  VALUES (S.order_id, S.customer_id, S.total_cents, S.order_status,
          S.created_at, S.updated_at, S.row_fp, CURRENT_TIMESTAMP());
SET n_up = @@row_count;

-- 3. Hard deletes: target rows whose key is absent from the snapshot key set.
DELETE FROM `raw_pg.orders` T
WHERE NOT EXISTS (SELECT 1 FROM `raw_pg_staging.orders_keys` K
                  WHERE K.run_id = @run_id AND K.order_id = T.order_id);
SET n_del = @@row_count;

-- 4. Reconcile the target against the source snapshot. A mismatch rolls back everything above.
SET t_count = (SELECT COUNT(*) FROM `raw_pg.orders`);
SET t_sum   = (SELECT COALESCE(SUM(total_cents), 0) FROM `raw_pg.orders`);
SET t_xor   = (SELECT COALESCE(BIT_XOR(row_fp), 0) FROM `raw_pg.orders`);
ASSERT t_count = @src_count AND t_sum = @src_sum AND t_xor = @src_xor
  AS 'reconcile mismatch: target differs from source snapshot (check for updates without updated_at bump)';

-- 5. Checkpoint. Inserted last, in the same transaction, so it exists only if steps 0-4 committed.
INSERT INTO `sync_control.sync_checkpoints`
  (entity, run_id, status, watermark, rows_upserted, rows_deleted,
   src_count, src_sum, src_xor, recorded_at)
VALUES
  ('orders', @run_id, 'APPLIED', @snapshot_ts, n_up, n_del,
   @src_count, @src_sum, @src_xor, CURRENT_TIMESTAMP());

COMMIT TRANSACTION;
