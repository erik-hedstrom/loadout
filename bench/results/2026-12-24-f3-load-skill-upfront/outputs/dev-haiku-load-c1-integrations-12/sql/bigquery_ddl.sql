-- BigQuery DDL. Replace `project` with the real project id. Location must match the GCS staging bucket.
-- Latest-state tables (no history), per the stated assumption.

CREATE SCHEMA IF NOT EXISTS `project.app_raw`   OPTIONS (location = 'US');
CREATE SCHEMA IF NOT EXISTS `project.app_stage` OPTIONS (location = 'US');
CREATE SCHEMA IF NOT EXISTS `project.app_ops`   OPTIONS (location = 'US');

-- ---- Target: latest state of each source table ----
CREATE TABLE IF NOT EXISTS `project.app_raw.orders` (
  id             INT64     NOT NULL,
  customer_id    INT64     NOT NULL,
  status         STRING    NOT NULL,
  total_cents    INT64     NOT NULL,
  created_at     TIMESTAMP NOT NULL,
  updated_at     TIMESTAMP NOT NULL,
  _row_hash      STRING,              -- md5 of the extracted columns, computed in PostgreSQL
  _synced_run_id STRING,
  _synced_at     TIMESTAMP,
  PRIMARY KEY (id) NOT ENFORCED       -- NOT ENFORCED: uniqueness must be checked (see reconciliation.sql)
)
CLUSTER BY id;                        -- MERGE and anti-join filter on id

-- order_items and customers follow the same pattern (omitted here for brevity; see design.md section 6).

-- ---- Staging: overwritten by each run; only one run holds the lease at a time ----
-- Created by the load job (WRITE_TRUNCATE), so no DDL is needed; shown for the column contract.
CREATE TABLE IF NOT EXISTS `project.app_stage.orders` (
  id INT64, customer_id INT64, status STRING, total_cents INT64,
  created_at TIMESTAMP, updated_at TIMESTAMP, _row_hash STRING
);
CREATE TABLE IF NOT EXISTS `project.app_stage.orders_keys` (id INT64);

-- ---- Checkpoint: one row per source table. watermark = source snapshot time of the last COMMITTED run ----
CREATE TABLE IF NOT EXISTS `project.app_ops.sync_state` (
  table_name          STRING    NOT NULL,
  watermark           TIMESTAMP NOT NULL,
  last_run_id         STRING,
  schema_fingerprint  STRING,   -- sha256 of ordered (column, type, nullable) from information_schema
  updated_at          TIMESTAMP
);

-- ---- Run log: observational. Correctness does NOT depend on it. Written by DML, not streaming inserts,
--      because rows written by the streaming API cannot be UPDATEd for a while. ----
CREATE TABLE IF NOT EXISTS `project.app_ops.sync_runs` (
  run_id         STRING    NOT NULL,
  table_name     STRING    NOT NULL,
  status         STRING    NOT NULL,   -- running | success | failed
  attempt        INT64,
  window_start   TIMESTAMP,
  snapshot_at    TIMESTAMP,
  started_at     TIMESTAMP NOT NULL,
  heartbeat_at   TIMESTAMP,
  finished_at    TIMESTAMP,
  rows_extracted INT64,
  keys_extracted INT64,
  rows_upserted  INT64,
  rows_deleted   INT64,
  bytes_billed   INT64,
  error          STRING
)
PARTITION BY DATE(started_at)
CLUSTER BY table_name, status;

CREATE TABLE IF NOT EXISTS `project.app_ops.recon_results` (
  run_id      STRING    NOT NULL,
  table_name  STRING    NOT NULL,
  check_name  STRING    NOT NULL,
  expected    STRING,
  actual      STRING,
  passed      BOOL      NOT NULL,
  checked_at  TIMESTAMP NOT NULL
)
PARTITION BY DATE(checked_at);
