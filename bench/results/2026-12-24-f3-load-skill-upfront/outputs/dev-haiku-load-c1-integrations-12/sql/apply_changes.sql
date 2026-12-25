-- BigQuery apply script for one table (orders). Run after staging loads have completed.
-- Parameters bound by the orchestrator:
--   @run_id              STRING
--   @expected_watermark  TIMESTAMP  -- the watermark this run was planned against
--   @snapshot_at         TIMESTAMP  -- the PostgreSQL snapshot time this run represents
--
-- Staging tables are fixed names (app_stage.orders, app_stage.orders_keys) and are overwritten by
-- each run. This is safe only because the run lease guarantees a single writer.
-- Not executed against BigQuery yet: verify the transaction and ASSERT behaviour in a scratch dataset first.

BEGIN TRANSACTION;

DECLARE v_upserted INT64 DEFAULT 0;
DECLARE v_deleted  INT64 DEFAULT 0;

-- 0. Fencing: the checkpoint must still be the value this run was planned against.
ASSERT (SELECT watermark FROM `project.app_ops.sync_state` WHERE table_name = 'orders') = @expected_watermark
  AS 'fenced: checkpoint moved since this run was planned';

-- 1. Deduplicate staging. Retries and overlapping windows can deliver the same key more than once.
CREATE TEMP TABLE changes AS
SELECT * EXCEPT (rn)
FROM (
  SELECT s.*,
         ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY s.updated_at DESC, s._row_hash) AS rn
  FROM `project.app_stage.orders` AS s
)
WHERE rn = 1;

-- 2. Upsert. The guard on updated_at means an older source version can never overwrite a newer one.
MERGE `project.app_raw.orders` AS T
USING changes AS S
ON T.id = S.id
WHEN MATCHED AND S.updated_at >= T.updated_at THEN
  UPDATE SET customer_id    = S.customer_id,
             status         = S.status,
             total_cents    = S.total_cents,
             created_at     = S.created_at,
             updated_at     = S.updated_at,
             _row_hash      = S._row_hash,
             _synced_run_id = @run_id,
             _synced_at     = CURRENT_TIMESTAMP()
WHEN NOT MATCHED THEN
  INSERT (id, customer_id, status, total_cents, created_at, updated_at,
          _row_hash, _synced_run_id, _synced_at)
  VALUES (S.id, S.customer_id, S.status, S.total_cents, S.created_at, S.updated_at,
          S._row_hash, @run_id, CURRENT_TIMESTAMP());

SET v_upserted = @@row_count;   -- must read immediately after the MERGE

-- 3. Hard deletes: anything in the target that is absent from the full key set of THIS snapshot.
--    Only ids are compared. The key set came from the same PostgreSQL transaction as the rows above.
DELETE FROM `project.app_raw.orders` AS T
WHERE NOT EXISTS (SELECT 1 FROM `project.app_stage.orders_keys` AS K WHERE K.id = T.id);

SET v_deleted = @@row_count;    -- must read immediately after the DELETE

-- 3b. Gate inside the transaction: if the target does not equal the snapshot key set, nothing commits.
ASSERT (SELECT COUNT(*) FROM `project.app_raw.orders`) = (SELECT COUNT(*) FROM `project.app_stage.orders_keys`)
  AS 'post-apply row count != snapshot key count';

-- 4. Checkpoint and run status are written in the SAME transaction as the data.
--    If anything above fails, none of this commits and the watermark does not move.
UPDATE `project.app_ops.sync_state`
SET watermark = @snapshot_at, last_run_id = @run_id, updated_at = CURRENT_TIMESTAMP()
WHERE table_name = 'orders';

UPDATE `project.app_ops.sync_runs`
SET status = 'success', snapshot_at = @snapshot_at, finished_at = CURRENT_TIMESTAMP(),
    rows_upserted = v_upserted, rows_deleted = v_deleted
WHERE run_id = @run_id AND table_name = 'orders';

COMMIT TRANSACTION;
