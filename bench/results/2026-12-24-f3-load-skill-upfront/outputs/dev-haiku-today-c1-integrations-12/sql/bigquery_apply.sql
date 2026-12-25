-- BigQuery apply script for one run (UNTESTED; review before use).
-- Preconditions (done by the job before this script):
--   1. staging.orders_stg and staging.orders_keys have been cleared for @run_id and reloaded
--      from the GCS files written by postgres_extract.sql.
--   2. sync_control.runs has a row for @run_id with status RUNNING.
--
-- Everything from BEGIN TRANSACTION to COMMIT is one transaction. An ASSERT or any DML error rolls
-- back the whole script, including the checkpoint move, so a failed run cannot advance the checkpoint.

DECLARE n_keys INT64;
DECLARE n_target INT64;
DECLARE n_delete INT64;
DECLARE n_upserted INT64;
DECLARE n_deleted INT64;

BEGIN TRANSACTION;

-- Guards: refuse to apply an empty key list or a suspicious mass delete.
SET n_keys = (SELECT COUNT(*) FROM staging.orders_keys WHERE run_id = @run_id);
SET n_target = (SELECT COUNT(*) FROM raw.orders);
SET n_delete = (
  SELECT COUNT(*) FROM raw.orders AS t
  WHERE NOT EXISTS (SELECT 1 FROM staging.orders_keys AS k WHERE k.run_id = @run_id AND k.id = t.id));

ASSERT n_keys > 0 AS 'empty key list: refusing to apply';
ASSERT n_target = 0 OR n_delete <= @max_delete_fraction * n_target
  AS 'delete guard tripped: too many keys missing from source';

-- Step 1: upsert changed rows. Dedupe staging defensively; MERGE fails if one key matches twice.
MERGE raw.orders AS t
USING (
  SELECT * EXCEPT (rn) FROM (
    SELECT s.*, ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY s.updated_at DESC) AS rn
    FROM staging.orders_stg AS s
    WHERE s.run_id = @run_id
  )
  WHERE rn = 1
) AS s
ON t.id = s.id
WHEN MATCHED AND t.row_hash <> s.row_hash THEN
  UPDATE SET customer_id = s.customer_id, status = s.status, total_cents = s.total_cents,
             created_at = s.created_at, updated_at = s.updated_at, row_hash = s.row_hash,
             synced_run_id = @run_id, synced_at = CURRENT_TIMESTAMP()
WHEN NOT MATCHED THEN
  INSERT (id, customer_id, status, total_cents, created_at, updated_at, row_hash, synced_run_id, synced_at)
  VALUES (s.id, s.customer_id, s.status, s.total_cents, s.created_at, s.updated_at, s.row_hash,
          @run_id, CURRENT_TIMESTAMP());
SET n_upserted = @@row_count;   -- verify @@row_count behaviour for MERGE in your project

-- Step 2: hard deletes. Any target key absent from the full key list for this run no longer exists at source.
DELETE FROM raw.orders AS t
WHERE NOT EXISTS (SELECT 1 FROM staging.orders_keys AS k WHERE k.run_id = @run_id AND k.id = t.id);
SET n_deleted = @@row_count;

-- Step 3: advance the checkpoint and mark the run, inside the same transaction.
UPDATE sync_control.checkpoints
SET high_watermark = @window_end, last_run_id = @run_id, updated_at = CURRENT_TIMESTAMP()
WHERE table_name = 'orders';

UPDATE sync_control.runs
SET status = 'SUCCEEDED', rows_upserted = n_upserted, rows_deleted = n_deleted,
    error = NULL, finished_at = CURRENT_TIMESTAMP()
WHERE run_id = @run_id;

COMMIT TRANSACTION;
