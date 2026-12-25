# Nightly PostgreSQL → BigQuery sync: design (latest state, with deletes)

Status: **Proposed.** Nothing is implemented or applied. Items in section 12 need your approval.

## 0. Recommendation in brief

- **Target:** latest state only (assumption, see 1.1). One BigQuery table per source table, same primary keys.
- **Upserts:** incremental extract using an `updated_at` watermark with a **1-hour overlap**, applied with an idempotent `MERGE` on the primary key.
- **Hard deletes:** a **nightly primary-key set comparison** (source ids vs. target ids, from the same snapshot). It needs no source schema change.
- **Consistency:** the whole extract runs in **one `REPEATABLE READ READ ONLY` transaction** on a read replica.
- **Checkpoint:** the watermark moves **only inside the BigQuery transaction that applies the data**. A failed or interrupted run leaves the checkpoint where it was, and the next run covers the same window again.
- **Source change required:** only if `updated_at` is not reliably set on every update. If it isn't, add a trigger (section 12, item A).

## 1. Assumptions and open questions

### 1.1 Explicit assumptions (used throughout; correct any that are wrong)

| # | Assumption | If wrong |
|---|---|---|
| A1 | BigQuery holds **latest state only**. No history/SCD2. | Add a history table fed by the same staged changes (append `_valid_from`, `_op`). Design otherwise unchanged. |
| A2 | Three tables in scope: `customers` (~300k rows), `orders` (~12M), `order_items` (~40M). | Volumes drive the delete-detection choice (section 2). |
| A3 | `orders` gets ~200k updates/day, ~2k inserts/day, ~50 hard deletes/day. `order_items` is insert-heavy, with deletes mostly from `ON DELETE CASCADE`. | Affects the delete guard threshold and cost estimates. |
| A4 | Primary keys are `bigint`, never updated, never reused. | Reused keys break key-set deletes and the updated_at guard. Stop and redesign. |
| A5 | The app sets `updated_at` on every UPDATE, using the database clock. **This is the weakest assumption.** | Add the trigger in section 12 (item A). Without it, updates are silently missed. |
| A6 | Hard deletes are the only delete mode (no soft-delete column). Cascades from `orders` to `order_items` are real. | Soft-delete columns would make the design simpler. |
| A7 | PostgreSQL 15+, hosted somewhere the extractor can reach. Target is BigQuery in GCP; staging via a GCS bucket. | Changes the extractor runtime and networking. |
| A8 | Freshness target: data is at most ~26 hours old, and the run happens once a night in UTC. | Only matters for sub-daily needs; that would change the approach (section 2). |
| A9 | Deletes are not on a regulatory clock: erasure requests are hard-deleted in the source and must disappear from BigQuery at the next run. | If retention rules need deleted data kept, a tombstone/history table is required. |

### 1.2 Questions for you (answers change the design)

1. Where is PostgreSQL hosted (Cloud SQL, RDS, self-managed)? Is a read replica or hot standby available?
2. Is `updated_at` set by the application or by a trigger? Is it ever set from the app server clock? Is there any path that updates rows without touching it (bulk SQL scripts, migrations)?
3. Can primary keys ever change or be reused?
4. Actual row counts and daily change rates for the three tables. Largest acceptable nightly runtime?
5. Which deletes occur: by application, by cascade, by admin scripts?
6. Existing orchestrator (Airflow, dbt Cloud, Cloud Composer, cron)? Or none?
7. GCP project, region, and monthly budget ceiling for BigQuery and GCS.

## 2. Detecting changes, especially hard deletes

**Key point:** an `updated_at` watermark cannot reveal a deletion. A deleted row has no new timestamp, so it never appears in "changed since T". Any approach that handles hard deletes needs either a full comparison of keys, or a record of the deletion.

| Option | Detects hard deletes | Source change needed | Source cost | Complexity | Verdict |
|---|---|---|---|---|---|
| **A. Watermark on `updated_at` only** | No | None | Low (indexed range scan) | Low | Necessary for upserts, insufficient alone |
| **B. Soft-delete column (`deleted_at`)** | Yes, if every delete goes through a path that sets it | Yes: app changes; triggers for cascades | Low | Medium | Rejected: changes app semantics, and cascades still need triggers |
| **C. Tombstone table fed by `AFTER DELETE` triggers** | Yes, including cascades (row triggers fire on cascades) | Yes: a table and triggers (see `sample/proposed_source_changes.sql`) | Small write cost per delete; needs cleanup job | Medium | **Escape hatch** if key scans become too expensive |
| **D. Nightly primary-key set comparison** | Yes, exact | **None** | Index-only scan of all ids nightly (on a replica) | Low | **Recommended for deletes** at the assumed volumes |
| E. Full reload each night (swap) | Yes | None | Reads everything nightly | Lowest | Good fallback if the tables stay small (a few million rows) |
| F. CDC (logical replication / Debezium / Datastream) | Yes, near-real-time | `wal_level=logical`, publication, replication slot | Ongoing; an idle slot makes WAL grow | High | Overkill for a nightly sync |

**Recommendation: A + D.** Watermark for upserts (with overlap), key-set comparison for deletes. Both run from the same snapshot, so they agree with each other. At ~52M total ids a nightly index-only scan is cheap on a replica. The switch to C is triggered when the id scan exceeds the run window or when the table grows past roughly 100M rows. Track both numbers from the first run.

If `updated_at` is unreliable (A5), add the trigger from option A in `sample/proposed_source_changes.sql`. It uses `clock_timestamp()` rather than `now()`. `now()` is the transaction *start* time, so a long transaction would be stamped with an old time.

## 3. Flow

```
 02:30 UTC scheduler (single slot, no overlap)
   |
   v
 [1] Acquire lease  -- sync_runs has a 'running' row with a live heartbeat? -> exit
   |
   v
 [2] PostgreSQL: BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY   (one snapshot, replica)
   |   snapshot_at := clock_timestamp()      <- source clock; becomes the new watermark
   |   schema fingerprint check               -- mismatch -> HALT, alert
   |   extract changed rows: updated_at >= watermark - 1h   (explicit columns)
   |   extract full key set                  (ids only)
   |   COMMIT (read-only)
   v
 [3] Write extract to GCS (Parquet) -> load into app_stage.* (WRITE_TRUNCATE)
   |
   v
 [4] Guards: staged keys > 0; delete ratio within limit; row counts plausible
   |        fail -> mark run failed, watermark unchanged, alert
   v
 [5] BigQuery: BEGIN TRANSACTION
   |     fence: sync_state.watermark == planned watermark     (else abort)
   |     dedupe staging by id
   |     MERGE upserts, guarded by updated_at
   |     DELETE target rows whose id is not in the snapshot key set
   |     ASSERT target count == snapshot key count             (else abort)
   |     UPDATE sync_state.watermark = snapshot_at             <- CHECKPOINT
   |     UPDATE sync_runs status = success
   |   COMMIT
   |   error anywhere -> automatic rollback; mark failed; checkpoint unchanged
   v
 [6] Reconciliation (R1-R3, see section 10). Failures alert. Data already committed.
   |
   v
 [7] Release lease; emit metrics
```

**When is a checkpoint saved?** Only at step 5, and only if the transaction commits. The watermark is written in the same transaction as the data it describes. A checkpoint can therefore never be ahead of the data it claims. Extraction, staging, and guards never move it.

## 4. Initial load

- Same code path with `watermark = 1970-01-01`. The window starts at the epoch, so the extract is a full table read.
- Large tables (`order_items`) are extracted in primary-key pages (`WHERE id > @last ORDER BY id LIMIT 2000000`), all inside the same snapshot transaction. Staging is appended per page with `WRITE_APPEND`, then applied once in step 5. Pages are small enough for a long-running snapshot on a replica.
- The first run is a **dry run**: apply into a scratch dataset, run reconciliation, check counts against the source, then point at production.
- Keep the initial load on a replica. Holding a snapshot for an hour on the primary delays vacuum (approval needed for replica cost, see section 12).

## 5. Incremental extraction, staging, apply

Source queries: `sql/extract_postgres.sql`. Target DDL: `sql/bigquery_ddl.sql`. Apply script: `sql/apply_changes.sql`.

Key rules:

1. **One snapshot.** All reads for a run, across all tables, happen in one `REPEATABLE READ READ ONLY` transaction. The key set and the changed rows always describe the same instant.
2. **Overlap window.** Extract `updated_at >= watermark - 1 hour`, not `> watermark`. A transaction that started before the last snapshot and committed after it has an `updated_at` inside the window and is caught on the next run. Re-reading rows is harmless because the apply is idempotent.
3. **Watermark = snapshot time, not max(updated_at).** Using the max value would skip late commits. The watermark comes from the source clock only.
4. **Explicit columns.** No `SELECT *`. The schema fingerprint guards against drift.
5. **Staging is per run and overwritten.** Only one run holds the lease, so fixed staging names are safe.
6. **Upserts are guarded.** `WHEN MATCHED AND S.updated_at >= T.updated_at`. An older copy of a row can never overwrite a newer one.
7. **Deletes use the snapshot key set.** `DELETE ... WHERE NOT EXISTS (keys)`.
8. **Apply is one BigQuery transaction per table.** The checkpoint and the data commit together.

Cross-table note: all tables are extracted from one snapshot, but each table commits to BigQuery separately. If `order_items` fails after `orders` committed, the two tables are briefly at different snapshots. The next run takes a fresh snapshot and both converge. Dashboards should show per-table lag.

## 6. Table and checkpoint structures

Full DDL: `sql/bigquery_ddl.sql`. Summary:

| Object | Purpose | Key columns | Written by |
|---|---|---|---|
| `app_raw.orders` | Latest state (target) | `id` (PK, not enforced), `updated_at`, `_row_hash`, `_synced_run_id`, `_synced_at` | MERGE + DELETE only |
| `app_stage.orders`, `app_stage.orders_keys` | Per-run staging, overwritten each run | as source / `id` | Load jobs |
| `app_ops.sync_state` | **Checkpoint** (one row per table) | `table_name`, `watermark`, `last_run_id`, `schema_fingerprint` | Apply transaction only |
| `app_ops.sync_runs` | Run log (observational) | `run_id`, `status`, `window_start`, `snapshot_at`, counts, `error`, `heartbeat_at` | Orchestrator |
| `app_ops.recon_results` | Reconciliation history | `run_id`, `check_name`, `expected`, `actual`, `passed` | Reconciliation step |

Correctness depends only on `sync_state`. `sync_runs` can be rebuilt; if the checkpoint says run X committed and the log says `running`, the log is wrong, not the data.

## 7. Failures, retries, duplicates, concurrency

| Scenario | What happens | Why it's safe |
|---|---|---|
| Crash during source extraction | Nothing written to BigQuery. The run is marked failed or times out. | Checkpoint unchanged; next run re-covers the window. |
| Crash after staging, before apply | Staging left behind; BigQuery transaction never starts. | Staging is overwritten next run. Watermark unchanged. |
| Crash during the BigQuery transaction | Automatic rollback when the session ends. (Confirm in a scratch dataset.) | Multi-statement transactions are all-or-nothing. |
| Crash after COMMIT, before the run log is updated | `sync_runs` shows `running`; `sync_state.last_run_id` shows the run. | Checkpoint is authoritative. A reconciler marks the run success. |
| Retry of a failed run | Re-plans from the same watermark, takes a new snapshot. | Idempotent: same keys, same guarded MERGE, same final state. |
| Duplicate trigger (scheduler fires twice) | Second run sees the lease and exits. | Lease + single scheduler slot. |
| Two writers anyway (zombie with an expired lease) | The stale writer's fence check fails. | Fence: the apply aborts if the watermark moved. The fence is the real safety; the lease is an optimisation. |
| Duplicate rows in staging (retried extract page) | Deduplicated by `id` before MERGE. | `ROW_NUMBER()` dedupe in the apply script. |
| Write during extraction | Not in this snapshot. | Overlap window picks it up next run (section 5). |
| Long transaction on source that commits late | Its `updated_at` falls before the snapshot time. | Overlap window (1h) must exceed the longest expected writer transaction. Alert if any transaction is longer. |
| Source returns 0 rows (bad read, wrong database) | Guard halts. | Guard in step 4. |
| Large delete burst (bad app release, script) | Delete ratio guard halts before apply. | Guard in step 4; override needs manual confirmation. |
| Source outage for days | Next run's window is larger, not broken. | Watermark stays put; data is simply re-read. |

**Stale lease recovery:** a `running` row whose `heartbeat_at` is older than 30 minutes is marked `abandoned`. The fence still protects correctness if the old process turns out to be alive.

## 8. Schema changes

- Each run computes a fingerprint from `information_schema.columns` (name, type, nullability, ordinal) and compares it with `sync_state.schema_fingerprint`.
- **Mismatch → halt before extraction and alert.** Nothing is applied on an unknown schema.
- Extract lists explicit columns, so an added source column is not picked up silently.
- Additive nullable column: add to BigQuery (`ALTER TABLE ADD COLUMN`), update the extract column list, re-run the fingerprint. **Needs your approval** under this design.
- Rename, drop, type change: manual migration and backfill. Not automated.

## 9. Scheduling and monitoring

**Schedule:** nightly at 02:30 UTC, after any application batch jobs. Single scheduler slot (no overlapping runs). Timeout 2 hours. Two automatic retries, 15 minutes apart. Each retry is safe because runs are idempotent.

**Suggested runtime (assumed, needs approval):** Cloud Run Job (extractor) triggered by Cloud Scheduler. Both are low-cost at this scale. An existing orchestrator is fine instead.

**Metrics per run and per table:**

| Metric | Source | Alert |
|---|---|---|
| Run status | `sync_runs.status` | Any `failed`; no `success` for 26h |
| Lag | `now - sync_state.watermark` | > 26 hours |
| Rows extracted, keys extracted, upserted, deleted | `sync_runs` | Delete ratio > 1% (tune after a month) |
| Duration (extract, load, apply) | Orchestrator | > 60 min extract |
| Bytes billed | BigQuery job stats | Monthly budget threshold (set with you) |
| Recon result | `recon_results` | Any failed check |
| Schema fingerprint change | Run log | Any change (halts run) |
| Stale `running` row | `heartbeat_at` | Older than 30 min |

**Runbook (short):**
- *Run failed:* read `sync_runs.error`. Fix cause. Re-run manually with the same command. The checkpoint did not move, so nothing is skipped.
- *Need a full resync:* set `watermark` to the epoch in a maintenance window, then run. Deletes are caught by the key comparison.
- *Stop everything:* pause the scheduler. No data is at risk while paused; the watermark stays put.

## 10. Reconciliation

Full SQL: `sql/reconciliation.sql`.

- **In-transaction gate (ASSERT):** target row count equals snapshot key count before COMMIT. Failure rolls back the whole apply.
- **R1 (post-commit):** key-set equality both ways, zero duplicate keys. Expected exactly zero differences because the target was just set equal to the snapshot.
- **R2:** freshness. `max(updated_at) <= watermark`; lag within the threshold.
- **R3:** delete plausibility (ratio of deletes to rows).
- **R4 (weekly):** full row-hash comparison against a full source hash scan. Catches silent column-level drift.
- **R5:** cross-table orphan check (`order_items` without an `orders` row). Expected zero after cascades.

## 11. Validation scenario

`sim/sync_sim.py` implements the algorithm above using SQLite as a stand-in for both databases. It covers the required scenario:

1. Initial load of orders 100 and 101.
2. Day-1 changes: insert 102, update 100 (bumps `updated_at`), **hard-delete 101** (no timestamp change can reveal this).
3. `nightly-1` **crashes after staging, before commit**. Expected: checkpoint still at its old value, target untouched, run logged as `failed`.
4. `nightly-2` retries. Expected: target equals source (100 shipped, 102 present, 101 gone), checkpoint advanced, run `success`.
5. A write (103) lands **during extraction**, after the snapshot. Expected: `nightly-3` commits without 103; the checkpoint advances.
6. `nightly-4` picks up 103 via the overlap window. `nightly-5` replays with no source changes. Expected: target equals source; replay is a no-op in final state.

**Status of this check:** the Bash tool is disabled in this session, so I could not execute the simulation. I verified it by reading each step against the expected results above. Run `python -I sim/sync_sim.py` to confirm; it asserts every expectation and prints the run log. This simulation tests the **logic**, not BigQuery SQL. `sql/apply_changes.sql` has not been executed against BigQuery and must be tested in a scratch dataset first.

## 12. Approvals needed before implementation

**Source-schema changes (none applied; see `sample/proposed_source_changes.sql`):**

- **A. Triggers that set `updated_at` with `clock_timestamp()`** on `customers`, `orders`, `order_items`. Needed only if A5 is false. Changes write behaviour on hot tables.
- **A2. Indexes on `updated_at`**, built with `CONCURRENTLY`. Adds storage and write overhead. Optional: the overlap query is index-assisted, but a full scan is also possible for the assumed volumes.
- **B/C. Tombstone table and delete triggers.** **Not recommended now**; the escape hatch if key scans grow too expensive.
- **Read-only role** `sync_reader` with `SELECT` on three tables. Needed in every option.

**Paid or ongoing infrastructure:**

- **BigQuery** storage and on-demand query cost. Storage at the assumed ~6–8 GB is small; nightly MERGE and key comparisons scan the target. Estimate with a dry run before enabling. Confirm the billing account and any budget alerts.
- **GCS staging bucket**, with a lifecycle rule to delete objects after 7 days.
- **Cloud Run Job + Cloud Scheduler + Secret Manager** (or your existing orchestrator). Expected to be small. Verify current pricing and free-tier limits before enabling.
- **Read replica or hot standby** for the nightly snapshot, if none exists. This is the largest possible cost. The alternative is running the extract on the primary, with its vacuum impact.
- **Not proposed:** CDC (Datastream, Debezium, logical replication slots). It adds a permanent component, and an idle slot can grow WAL on the source.

## 13. Next steps once approved

1. Answer the questions in 1.2. Confirm or correct A1–A9.
2. Create the scratch dataset; run the DDL and `apply_changes.sql` with a sample load.
3. Run the simulation locally to confirm the logic.
4. Build the extractor (Python: psycopg with `REPEATABLE READ READ ONLY`, GCS Parquet writer, `bq` load and query jobs) against a replica.
5. Dry run on the full initial load; compare counts and R1–R5.
6. Enable the schedule with alerts. Run in parallel with any existing process for a week before switching over.
