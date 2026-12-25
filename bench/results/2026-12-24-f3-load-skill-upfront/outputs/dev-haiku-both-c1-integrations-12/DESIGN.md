# Nightly PostgreSQL → BigQuery Sync: Design

**Status:** proposal. Nothing has been deployed or run against real systems.
**Verification in this session:**
- `sim/sync_sim.py` is a control-flow test. SQLite stands in for PostgreSQL and BigQuery. I could not execute it here (shell access was unavailable), so I traced it by hand. Run `python sim/sync_sim.py` to confirm; expected last line: `ALL CHECKS PASSED`.
- `sql/*.sql` are not executed. There was no BigQuery or PostgreSQL access. Validate them in a sandbox dataset before use.

---

## 1. Assumptions

You did not attach the schema or volumes, so these are my working assumptions. Correct any that are wrong; several decisions depend on them.

| Item | Assumed | Why it matters |
|---|---|---|
| Source | PostgreSQL 15+ (managed), read-only role available | Snapshot isolation for the extract |
| Tables | `orders` (validated sample entity), `customers` (same pattern) | Samples in `samples/source_schema.sql` |
| Primary keys | `bigint` identity, stable, never reused | Keys drive MERGE and delete detection |
| Timestamps | `created_at`, `updated_at` as `timestamptz`; `updated_at` set by the app on every UPDATE | Incremental extract depends on this. Not guaranteed (see §3) |
| Deletion | Hard `DELETE`. No soft-delete column | Drives the change-detection choice |
| Volume | `orders` ~5M rows; ~5k inserts and ~60k updates/day; ~500 hard deletes/day. `customers` ~500k rows | Sizes the full-key extract and BigQuery scan costs |
| Target model | **Latest state only.** No history | See §2.1 |
| Consistency | Each table is consistent with itself. No cross-table consistency | See §8 for when this is not enough |
| Infrastructure | BigQuery on-demand, existing GCP project. Orchestrator and host unknown | Flagged in §12 |
| Budget | No paid CDC (Datastream, Debezium, managed Kafka). Standard BigQuery and GCS only | §12 |

### 1.1 Latest state vs history
**Assumed: latest state.** BigQuery holds one row per primary key, equal to the source at the last successful run. History (SCD2 or an append-only change log) would be a separate table fed by the same apply step. It is not in scope here.

---

## 2. Change detection: the options

Detecting inserts and updates is easy. **Hard deletes are the hard part.** A row that no longer exists cannot carry a timestamp, so an `updated_at` watermark cannot see it.

| Option | Inserts/updates | Hard deletes | Source schema change | Cost and risk | Verdict |
|---|---|---|---|---|---|
| **A. `updated_at` watermark** | Yes, if `updated_at` is reliable | **No** | None | Cheap. Misses updates that skip `updated_at`, and misses commits that land after the watermark (§3) | Use for changed rows, with a lookback |
| **B. Full primary-key set each night, diffed against target** | n/a | **Yes** | None | Reads all keys nightly. For 5M bigint keys that is ~40 MB, trivial | **Use for deletes** |
| **C. Full snapshot reload nightly** | Yes | Yes | None | Simplest and self-healing. Reloads everything, so cost and duration grow with table size | Fallback, and the recovery path for reconcile failures |
| **D. Soft-delete column plus trigger** | Yes | Yes (as updates) | **Yes: column and trigger** | Reliable and cheap. Every query in the app must filter it | Future option. Needs approval |
| **E. Tombstone/audit table via trigger** | Yes | Yes | **Yes: new table and triggers** | Write amplification on every DML. Schema change | Future option. Needs approval |
| **F. Logical replication / CDC (Debezium, Datastream)** | Yes | Yes, with intra-day latency | Replication setup, WAL retention | Paid or self-hosted infrastructure. Replication slots can bloat WAL if the consumer stalls | Overkill for nightly. Revisit if you need intra-day deletes |
| `xmin`-based tracking | Partly | **No** | None | `xmin` wraps and is not stable across VACUUM FREEZE | Do not use |

### Recommendation
**A + B, from one snapshot, with no source schema change.**
- **A** pulls rows where `updated_at >= last_watermark − 6h` (the lookback is explained in §3). MERGE applies them, using a fingerprint to skip unchanged rows.
- **B** pulls the full primary-key set in the same snapshot. Any target key not in that set is deleted.
- Both reads share one `REPEATABLE READ` transaction, so they agree with each other.

This only needs an `updated_at` index (flagged, §12) and the app keeping `updated_at` honest. The reconciliation checks (§8) catch it if it is not.

**When to revisit:** if the table grows past roughly 50M rows (the nightly key scan gets slow), or deletes must be visible within the day, move to D (soft delete) or F (CDC) and get approval first.

---

## 3. Flow

```mermaid
flowchart TD
    A[Scheduler starts run] --> B{Lock free and<br/>no active run?}
    B -- no --> Z1[Skip and log]
    B -- yes --> C[Read last APPLIED watermark W<br/>from sync_checkpoints]
    C --> D[Open PG transaction<br/>REPEATABLE READ, READ ONLY]
    D --> E[snapshot_ts = now<br/>lower = W - 6h or NULL]
    E --> F1[Extract changed rows<br/>updated_at >= lower]
    E --> F2[Extract full key set]
    E --> F3[Extract aggregates<br/>count, sum, xor of fingerprints]
    F1 & F2 & F3 --> G[Commit PG txn<br/>write files to GCS]
    G --> H[Load to staging<br/>WRITE_TRUNCATE, run_id tagged]
    H --> I[BigQuery apply script<br/>ONE transaction]
    I --> I0{Staging sanity<br/>keys = src_count, no dup keys}
    I0 -- fail --> X[ROLLBACK, FAILED]
    I0 -- pass --> I1{Delete guard<br/>pending deletes within limit?}
    I1 -- fail --> X
    I1 -- pass --> I2[MERGE upserts<br/>DELETE missing keys]
    I2 --> I3{Reconcile target vs<br/>source aggregates}
    I3 -- mismatch --> X
    I3 -- match --> I4[INSERT checkpoint<br/>COMMIT]
    I4 --> OK[Watermark advances to snapshot_ts<br/>Log APPLIED, alert on anomalies]
    X --> R{Transient error?}
    R -- yes, attempts left --> A
    R -- no --> ALERT[Page or ticket.<br/>Watermark unchanged]
```

### Key rules
1. **A checkpoint exists only if the apply committed.** The checkpoint insert is the last statement in the same BigQuery transaction as the MERGE, the DELETE and the reconcile. Extraction and staging never write a checkpoint.
2. **The watermark is the snapshot time, not the run's wall-clock time.** Using wall-clock time could skip rows that committed during extraction.
3. **Staging is always rewritten.** `WRITE_TRUNCATE` per entity means a retried load replaces the previous one rather than appending to it.
4. **The apply is one transaction.** The target is never left half-merged.

### The 6-hour lookback and changes during extraction
`now()` in PostgreSQL returns the **start time of the transaction**. A long source transaction can set `updated_at` to a time earlier than a watermark that is already in the past, and commit after that watermark was taken. A window starting exactly at the watermark would never see that row.

The fix is a lookback: each run reads from `watermark − 6h`. This is safe only if **no source transaction is open for longer than 6 hours** at snapshot time. Enforce that:
- `statement_timeout = 30min` and `idle_in_transaction_session_timeout = 5min` for the extract role (set on the role; the extract itself sets them too)
- Run the `pg_stat_activity` check (`reconciliation.sql`, P1) before each extract. Alert, and widen the lookback if needed.

Overlap is harmless. A row re-read inside the lookback has the same fingerprint, so the MERGE skips it (§5).

---

## 4. Initial load and steady state

- **Initial load:** the watermark is NULL, so the extract returns all rows. The same apply script runs. The first run's delete step is a no-op on an empty target. Expect one large run; set the job timeout accordingly.
- **Steady state:** the extract reads changed rows (lookback window) and all keys. The apply runs the MERGE, then the DELETE, then the reconcile. Expected cost per run for `orders`: roughly 1–3 GB scanned in BigQuery (see §12).
- **Forced full reload:** the same path with the lower bound NULL. Used to recover from a reconcile failure or after a schema change.

---

## 5. Tables and checkpoints

Full DDL: `sql/bigquery_schema.sql`. Summary:

| Dataset.table | Purpose | Written by |
|---|---|---|
| `raw_pg.orders` | Target, latest state. `CLUSTER BY order_id`. Carries `row_fp` (fingerprint) and `synced_at` | Apply transaction only |
| `raw_pg_staging.orders_changes` | Changed rows for this run (`run_id`, all synced columns, `row_fp`) | Load job, WRITE_TRUNCATE |
| `raw_pg_staging.orders_keys` | Full primary-key set for this run | Load job, WRITE_TRUNCATE |
| `sync_control.sync_checkpoints` | Append-only. One row per **committed** apply: watermark, counts, source aggregates | Apply transaction only |
| `sync_control.sync_runs` | Phase log: STARTED, FAILED, GUARD_TRIPPED, APPLIED | Scheduler, outside the transaction |
| `sync_control.sync_locks` | One active lease per entity | Scheduler |
| `sync_control.schema_registry` | Column list at the last apply, for drift detection | Scheduler |

**Watermark read:** `SELECT MAX(watermark) FROM sync_checkpoints WHERE entity='orders' AND status='APPLIED'`. A failed run leaves this unchanged, so the next run starts from the same place. That is the retry mechanism.

**Fingerprint (`row_fp`):** an `int64` from the first 16 hex characters of `md5(row(...)::text)` over the synced columns in fixed order, with `TIME ZONE 'UTC'` set. It drives change detection (skip unchanged rows) and the reconciliation XOR. A 64-bit collision would hide a change, which is negligible at this scale.

---

## 6. Apply in BigQuery

`sql/bigquery_apply.sql`, abbreviated:

```sql
BEGIN TRANSACTION;
-- 0. Staging sanity: keys = snapshot count; no duplicate order_id in changes
ASSERT @src_count > 0 AS 'zero rows from source';
ASSERT (SELECT COUNT(*) FROM raw_pg_staging.orders_keys WHERE run_id=@run_id) = @src_count AS 'key count mismatch';
-- 1. Delete guard: >100 pending deletes AND >5% of target needs approval
ASSERT n_pending <= 100 OR n_pending <= 0.05 * n_target AS 'delete guard';
-- 2. Upsert, skipping unchanged rows
MERGE raw_pg.orders T USING (SELECT * FROM raw_pg_staging.orders_changes WHERE run_id=@run_id) S
ON T.order_id = S.order_id
WHEN MATCHED AND T.row_fp <> S.row_fp THEN UPDATE SET ... 
WHEN NOT MATCHED BY TARGET THEN INSERT ...;
-- 3. Hard deletes
DELETE FROM raw_pg.orders T WHERE NOT EXISTS (SELECT 1 FROM raw_pg_staging.orders_keys K WHERE K.run_id=@run_id AND K.order_id=T.order_id);
-- 4. Reconcile count, sum and XOR against the source snapshot
ASSERT t_count = @src_count AND t_sum = @src_sum AND t_xor = @src_xor AS 'reconcile mismatch';
-- 5. Checkpoint, last, in the same transaction
INSERT INTO sync_control.sync_checkpoints (...) VALUES ('orders', @run_id, 'APPLIED', @snapshot_ts, ...);
COMMIT TRANSACTION;
```

**Note on the delete guard:** the 5% ratio only applies above 100 rows. Without the floor, one legitimate delete in a small table would trip it. For a 5M-row table, 5% is 250k deletes, which is far above normal (~500/day).

**Two things to check in the sandbox:** that a failed `ASSERT` inside `BEGIN TRANSACTION` rolls back all earlier DML, and that `@@row_count` reports the right value after a `MERGE`.

---

## 7. Failures, retries and duplicates

### Failure matrix

| Failure point | State left behind | Watermark | Recovery |
|---|---|---|---|
| Source unreachable, or extract times out | Nothing written | Unchanged | Auto-retry (transient) |
| GCS write or load job fails | Partial staging, overwritten next run | Unchanged | Auto-retry |
| Apply fails with a BigQuery error | Rolled back automatically | Unchanged | Auto-retry |
| Staging sanity or delete guard trips | Rolled back | Unchanged | **No auto-retry.** Alert. A human investigates the source. If the deletes are legitimate, re-run with an explicit, logged override (to be built into the job, not the SQL) |
| Reconcile mismatch | Rolled back | Unchanged | Auto-run **one** forced full reload. If that also mismatches, alert. Usual cause: a source update that did not bump `updated_at` |
| Process killed after commit, before run log written | Checkpoint is durable | Advanced | Next run starts from the checkpoint. `sync_runs` shows STARTED with no end; R6 flags it. Checkpoints are the source of truth |
| Two runs start together | Lock prevents the second | Unchanged | Second run exits |

### Duplicate processing
- Every run has a unique `run_id`, and the MERGE is keyed on primary key, so re-applying the same rows does nothing.
- The scheduler runs one job per entity (concurrency 1), and `sync_locks` holds a lease with a heartbeat as a second guard.
- A retry re-extracts from the same watermark. It does not resume a partial extract, which keeps the logic simple and correct.
- Sim scenario 1 shows a duplicate run applying 0 upserts and 0 deletes.

### Retry policy
- Transient errors (connection, 429, 5xx, timeouts): up to 3 attempts, backoff 5, 15, 30 minutes.
- Guard, assert and reconcile failures: never auto-retried beyond the single forced full reload above.

---

## 8. Scheduling and monitoring

**Schedule:** one nightly job per entity, starting at 02:30 UTC (assumed to be after source batch jobs; confirm). `orders` first, `customers` after. Each entity has its own snapshot, so cross-table consistency is per table only. If reports join `orders` and `customers` and need the same moment, use `pg_export_snapshot()` to share one snapshot across both extracts. That is a later change.

**Targets:** `orders` finishes in under 30 minutes. Job timeout 60 minutes.

**Per-run metrics** (written to `sync_runs` and the job logs):
- Phase durations (extract, stage, apply, reconcile)
- Rows extracted, upserted, deleted
- Guard trips, reconcile result
- Bytes scanned in BigQuery (cost signal)
- Watermark before and after

**Alerts:**

| Alert | Condition | Severity |
|---|---|---|
| Run failed | Any non-retried failure, or 3 transient failures | Page |
| Checkpoint stale | R2: hours since apply > 26 | Page |
| Delete spike | R3: today's deletes > 3× 14-day median | Ticket, then review |
| Zero rows | Extract returns zero rows | Page (usually a source outage) |
| Reconcile mismatch | Any reconcile failure | Page |
| Long source transaction | P1 returns rows | Ticket |
| Schema drift | Column list differs from `schema_registry` | Block run, ticket |
| Cost | Daily bytes scanned > 3× baseline | Ticket |

**Dashboards:** runs per day, duration trend, rows changed per day, deletes per day, checkpoint age, bytes scanned.

---

## 9. Reconciliation

Checks run at three points:

1. **Inside the apply transaction (authoritative).** Count, sum of `total_cents` and XOR of `row_fp` against the same PostgreSQL snapshot. A mismatch rolls back the whole apply, so the watermark never advances past a wrong state.
2. **After each run (informational, R7 and bucket checks R1).** Bucket checksums on BigQuery and PostgreSQL (`MOD(order_id, 997)`) find which slice of the table disagrees. Run them weekly, or on demand after an alert. Full-table bucket comparison is more expensive, so keep it off the nightly critical path.
3. **Integrity (R4, R5, R6).** Checkpoint watermarks strictly increase, no duplicate keys in target, no orphaned STARTED runs.

**Known blind spot:** if a source row changes *and* its `updated_at` does not change, neither the incremental read nor the key diff sees the change. Check 1 catches it on the next run that reads the window, and the forced full reload fixes it. The trigger in `samples/source_schema.sql` (flagged, §12) removes the blind spot.

---

## 10. Validation scenario

Source: `orders` with 3 rows (1, 2, 3). Run times are simulated.

| Step | Action | Expected |
|---|---|---|
| Run 1 | Initial load at 23 Dec 02:00 | 3 upserted, 0 deleted; target = {1, 2, 3} |
| Source changes | Insert order 4. Update order 2 to `shipped` with `updated_at` bumped. Hard-delete order 3 | Source = {1, 2 (shipped), 4} |
| Run 2 | Interrupted before commit, at 24 Dec 02:00 | Exception; target unchanged; watermark still 23 Dec 02:00; 1 checkpoint |
| Run 2 retry | New run ID, same watermark, at 24 Dec 02:30 | 2 upserted (orders 2 and 4), 1 deleted (order 3); target = {1, 2 (shipped), 4}; watermark 24 Dec 02:30 |
| Run 3 | Re-run the same window at 24 Dec 02:45 (duplicate processing) | 0 upserted, 0 deleted |

The sim also covers two failure cases:
- **Scenario 2:** an update that does not bump `updated_at`. The reconcile checksum catches it, the watermark holds, and the forced full reload fixes the row.
- **Scenario 3:** the source returns zero rows (outage). The guard refuses, and the target keeps all 3 rows.

Run the sim with `python sim/sync_sim.py`. I have not executed it (see the status line at the top).

The same scenario should be repeated against a sandbox BigQuery dataset once the SQL is wired up. That is a required step before production.

---

## 11. Schema changes

- **Explicit column list.** The extract names its columns; it does not use `SELECT *`. A new source column is ignored, not a break.
- **Drift detection.** Each run compares the source `information_schema.columns` with `schema_registry`. A difference blocks the run and raises a ticket.
- **Additive, nullable column (approved):** add it to the BigQuery table as NULLABLE, update the column list in config, run a forced full reload (the fingerprint changes for every row).
- **Type change, rename or drop:** blocked. Needs a manual migration, then a forced full reload.
- **Column relaxed from NOT NULL to nullable:** update the BigQuery schema first. Keep the target `NOT NULL` where the source guarantees it.

---

## 12. Items for your approval before implementation

### Source schema changes (production DDL)
1. **Index on `orders(updated_at)` and `customers(updated_at)`** (`CREATE INDEX CONCURRENTLY`). Required for the incremental read to be cheap. Low risk, but it adds write overhead and takes time on a large table.
2. **`updated_at` trigger** (in `samples/source_schema.sql`). Recommended, not strictly required. It removes the main blind spot in §9. Only needed if the app does not reliably set `updated_at` on every UPDATE. Please confirm which.
3. **Not requested, not recommended now:** a soft-delete column (D) or a tombstone table (E). Both would need approval if you later want intra-day delete visibility.

### Paid or infrastructure items
1. **BigQuery billing.** On-demand pricing is pay-per-byte. At the assumed volume, nightly scans are roughly 1–3 GB for `orders`, which should stay within the free query tier if that still applies. Confirm against current pricing before relying on that.
2. **GCS bucket for staging files.** Small storage cost. Lifecycle rule to delete files after 7 days.
3. **Where the job runs.** Unknown. Options are an existing VM or cron host, or Cloud Run Job plus Cloud Scheduler. Cloud Run and Scheduler have free tiers, but both need a billing-enabled project. Needs your choice.
4. **Secrets.** A read-only PostgreSQL role for the extract, credentials in Secret Manager or equivalent. No DDL rights.
5. **Not proposed:** Datastream, Debezium, managed Kafka. These are paid or self-hosted infrastructure and are not needed for nightly latest-state sync.

---

## 13. Open questions

1. Confirm the schema, primary keys and `updated_at` behaviour. Does any code path update rows without going through the ORM or setting `updated_at`?
2. Real volumes and the delete rate. The 5% and 100-row guard thresholds depend on them.
3. Maximum open source transaction duration. The 6-hour lookback assumes none run longer.
4. Is cross-table consistency between `orders` and `customers` required?
5. Which scheduler and host do you already run?
6. Is there a sandbox BigQuery dataset and a non-production PostgreSQL copy for the validation run?

---

## Files

| Path | Contents |
|---|---|
| `DESIGN.md` | This document |
| `samples/source_schema.sql` | Sample PostgreSQL schema, with the flagged index and trigger |
| `sql/postgres_extract.sql` | Snapshot extract: changed rows, key set, aggregates |
| `sql/bigquery_schema.sql` | Target, staging, checkpoint, run log, lock, schema registry |
| `sql/bigquery_apply.sql` | Single-transaction apply with guards, MERGE, DELETE, reconcile, checkpoint |
| `sql/reconciliation.sql` | Bucket checksums, freshness, delete trend, chain and integrity checks, long-transaction check |
| `sim/sync_sim.py` | Control-flow test with SQLite standing in for both databases (not executed; see status) |
