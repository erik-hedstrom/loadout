-- BigQuery DDL for the orders sync (latest-state model).
-- Datasets: raw_pg (target), raw_pg_staging (per-run loads), sync_control (checkpoints, runs, locks).
-- Not executed here: no BigQuery access in this session. Test in a sandbox dataset first.

CREATE SCHEMA IF NOT EXISTS `raw_pg`;
CREATE SCHEMA IF NOT EXISTS `raw_pg_staging`;
CREATE SCHEMA IF NOT EXISTS `sync_control`;

-- Target: one row per source primary key, latest state only.
-- PRIMARY KEY is NOT ENFORCED in BigQuery; the apply script asserts uniqueness instead.
CREATE TABLE IF NOT EXISTS `raw_pg.orders` (
  order_id     INT64     NOT NULL,
  customer_id  INT64     NOT NULL,
  total_cents  INT64     NOT NULL,
  order_status STRING    NOT NULL,
  created_at   TIMESTAMP NOT NULL,
  updated_at   TIMESTAMP NOT NULL,
  row_fp       INT64     NOT NULL,   -- md5-derived fingerprint computed in PostgreSQL
  synced_at    TIMESTAMP NOT NULL,
  PRIMARY KEY (order_id) NOT ENFORCED
)
CLUSTER BY order_id;                 -- MERGE and anti-join on order_id

-- Staging: rewritten (WRITE_TRUNCATE) by each load, so a retried load never appends duplicates.
CREATE TABLE IF NOT EXISTS `raw_pg_staging.orders_changes` (
  run_id       STRING    NOT NULL,
  order_id     INT64     NOT NULL,
  customer_id  INT64,
  total_cents  INT64,
  order_status STRING,
  created_at   TIMESTAMP,
  updated_at   TIMESTAMP,
  row_fp       INT64
);

CREATE TABLE IF NOT EXISTS `raw_pg_staging.orders_keys` (
  run_id       STRING    NOT NULL,
  order_id     INT64     NOT NULL
);

-- Checkpoints: written ONLY inside the apply transaction, so a row here means the apply committed.
-- Append-only. The watermark is the latest APPLIED row.
CREATE TABLE IF NOT EXISTS `sync_control.sync_checkpoints` (
  entity        STRING    NOT NULL,
  run_id        STRING    NOT NULL,
  status        STRING    NOT NULL,   -- always APPLIED in this table; failures go to sync_runs
  watermark     TIMESTAMP NOT NULL,   -- PostgreSQL snapshot_ts of the run
  rows_upserted INT64,
  rows_deleted  INT64,
  src_count     INT64,                -- source aggregates from the same snapshot
  src_sum       INT64,
  src_xor       INT64,
  recorded_at   TIMESTAMP NOT NULL
)
CLUSTER BY entity;

-- Run log: one row per phase transition. Written outside the apply transaction, so failures are visible.
CREATE TABLE IF NOT EXISTS `sync_control.sync_runs` (
  run_id     STRING    NOT NULL,
  entity     STRING    NOT NULL,
  phase      STRING,                  -- EXTRACT | STAGE | APPLY | RECONCILE
  status     STRING    NOT NULL,      -- STARTED | OK | FAILED | GUARD_TRIPPED
  detail     STRING,
  logged_at  TIMESTAMP NOT NULL
);

-- Lock: one active lease per entity, to stop overlapping runs.
CREATE TABLE IF NOT EXISTS `sync_control.sync_locks` (
  entity        STRING    NOT NULL,
  run_id        STRING    NOT NULL,
  heartbeat_at  TIMESTAMP NOT NULL
);

-- Schema registry: column list captured at the last successful apply, used for drift detection.
CREATE TABLE IF NOT EXISTS `sync_control.schema_registry` (
  entity       STRING    NOT NULL,
  column_name  STRING    NOT NULL,
  data_type    STRING    NOT NULL,
  captured_at  TIMESTAMP NOT NULL
);
