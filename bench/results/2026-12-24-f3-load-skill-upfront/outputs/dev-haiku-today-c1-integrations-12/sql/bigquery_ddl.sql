-- BigQuery DDL for the nightly sync (UNTESTED; review names, location and cost before running).
-- Datasets: raw = target (latest state), staging = per-run loads, sync_control = checkpoint and run log.

CREATE SCHEMA IF NOT EXISTS sync_control;
CREATE SCHEMA IF NOT EXISTS staging;
CREATE SCHEMA IF NOT EXISTS raw;

-- One row per synced source table. The checkpoint lives in BigQuery so it commits atomically with the data.
CREATE TABLE IF NOT EXISTS sync_control.checkpoints (
  table_name      STRING NOT NULL,
  high_watermark  TIMESTAMP,              -- window_end of the last SUCCEEDED run; NULL = never loaded
  last_run_id     STRING,
  updated_at      TIMESTAMP NOT NULL
);

-- Audit log. One row per run_id; retries update attempts/status on the same row.
CREATE TABLE IF NOT EXISTS sync_control.runs (
  run_id              STRING NOT NULL,    -- deterministic: source_table|window_start|window_end
  source_table        STRING NOT NULL,
  window_start        TIMESTAMP NOT NULL,
  window_end          TIMESTAMP NOT NULL,
  status              STRING NOT NULL,    -- RUNNING | SUCCEEDED | FAILED
  attempts            INT64 NOT NULL,
  rows_extracted      INT64,
  rows_upserted       INT64,
  rows_deleted        INT64,
  schema_fingerprint  STRING,
  error               STRING,
  started_at          TIMESTAMP,
  finished_at         TIMESTAMP
)
CLUSTER BY source_table, status;

-- Schema fingerprint per run, used to detect source schema drift.
CREATE TABLE IF NOT EXISTS sync_control.schema_snapshots (
  source_table  STRING NOT NULL,
  captured_at   TIMESTAMP NOT NULL,
  fingerprint   STRING NOT NULL,
  columns_json  STRING NOT NULL
);

-- Target: latest state of public.orders. One row per primary key.
CREATE TABLE IF NOT EXISTS raw.orders (
  id             INT64 NOT NULL,
  customer_id    INT64 NOT NULL,
  status         STRING NOT NULL,
  total_cents    INT64 NOT NULL,
  created_at     TIMESTAMP,
  updated_at     TIMESTAMP NOT NULL,
  row_hash       STRING NOT NULL,     -- md5 computed at source; reconciliation recomputes it
  synced_run_id  STRING NOT NULL,
  synced_at      TIMESTAMP NOT NULL,
  PRIMARY KEY (id) NOT ENFORCED       -- documents the key; BigQuery does not enforce it
)
CLUSTER BY id;                         -- lets MERGE and the anti-join prune blocks by key

-- Staging: changed rows for one run. Replaced (not appended) on retry.
CREATE TABLE IF NOT EXISTS staging.orders_stg (
  run_id       STRING NOT NULL,
  id           INT64 NOT NULL,
  customer_id  INT64,
  status       STRING,
  total_cents  INT64,
  created_at   TIMESTAMP,
  updated_at   TIMESTAMP,
  row_hash     STRING
)
CLUSTER BY run_id, id;

-- Staging: the FULL primary-key list for one run. Drives hard-delete detection.
CREATE TABLE IF NOT EXISTS staging.orders_keys (
  run_id  STRING NOT NULL,
  id      INT64 NOT NULL
)
CLUSTER BY run_id, id;

-- Initial checkpoint row (set to NULL watermark: the first run loads from epoch).
INSERT INTO sync_control.checkpoints (table_name, high_watermark, last_run_id, updated_at)
SELECT 'orders', CAST(NULL AS TIMESTAMP), CAST(NULL AS STRING), CURRENT_TIMESTAMP()
WHERE NOT EXISTS (SELECT 1 FROM sync_control.checkpoints WHERE table_name = 'orders');
