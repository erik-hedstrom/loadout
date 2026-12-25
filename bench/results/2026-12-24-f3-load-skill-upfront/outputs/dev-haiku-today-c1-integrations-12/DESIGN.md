# Nightly PostgreSQL → BigQuery sync: design proposal

**Status:** Proposed. Nothing is implemented or deployed.
**Scope:** Latest-state mirror of source tables, including inserts, updates and hard deletes.
**Nothing was attached, so every source fact below is a stated assumption.** Section 1 lists what to confirm.

---

## 0. Summary

- **Change detection:** Incremental upsert by `updated_at` over an overlapping window, plus a full primary-key set compared against BigQuery every night to find hard deletes. Both come from one source snapshot. This needs **no source schema change** and **no paid CDC service**.
- **Commit point:** Staging is loaded first. Then one BigQuery transaction applies the upserts and deletes and advances the checkpoint. The checkpoint lives in BigQuery, so data and checkpoint commit together or not at all.
- **Failure:** A failed run leaves the checkpoint where it was. The next attempt retries the same window. Re-runs are idempotent.
- **Needs your approval before build:** a `updated_at` trigger or index on the source, a read replica (if none exists), and the BigQuery and scheduler spend (Section 14).

---

## 1. Assumed source (confirm these)

| Item | Assumed value | Why it matters |
|---|---|---|
| Tables in scope | `public.orders` (sample). Real list: TBD | Each table needs its own key and window |
| Primary key | `orders.id` bigint identity, never reused. Composite keys are supported by the key-list design | Hard-delete detection depends on a stable key |
| Volume | ~5M rows; ~60k rows inserted or updated per day; ~500 hard deletes per day | Sets extraction cost and the key-scan cost |
| Update pattern | Updates touch `updated_at` in the app or ORM | `updated_at` must be correct on every write path |
| Timestamp | `timestamptz`, stored UTC | BigQuery `TIMESTAMP` is also UTC |
| Deletion | **Hard `DELETE`**, no soft-delete column, no tombstone table | `updated_at` cannot reveal deletions (Section 3) |
| Schema churn | Additive changes are occasional; renames and type changes are rare | Drives the schema-change policy (Section 8) |
| Infra | Existing Postgres (primary, maybe no replica). No existing warehouse pipeline. GCP project with BigQuery available | Decides whether extraction runs on a replica and which scheduler to use |
| Budget | Unknown. Design targets low monthly spend (tens of dollars) | Section 14 lists every paid item for approval |

**Target semantics: latest state only.** BigQuery holds the current row for each key. History is out of scope. Adding history later means a separate append-only changelog table fed by the same run. The run design does not change.

---

## 2. Why `updated_at` alone is not enough

`updated_at` only moves forward when a row is written. A hard delete writes nothing to the row, so the incremental query never sees it. Three further problems:

- **Late commits:** `now()` returns the transaction start time, so a long transaction can commit with an `updated_at` older than the watermark. The overlap window in Section 6 covers this.
- **Missing or wrong `updated_at`:** Any write path that skips the column silently drops changes. Verify this in the source before trusting it.
- **Bulk or `UPDATE … SET updated_at` backfills** can move rows backward.

---

## 3. Change-detection options

| # | Option | Detects deletes? | Source change? | Cost / complexity | Verdict |
|---|---|---|---|---|---|
| A | Incremental by `updated_at` only | **No** | No | Low | Rejected. Leaves stale rows forever |
| B | Full table reload nightly (truncate and swap, or merge everything) | Yes | No | Scans all rows each night. Fine at ~5M rows. Gets expensive at 100M+ | **Viable fallback** if volume stays small. Simplest and most robust |
| C | Incremental upserts by `updated_at` (with overlap) **plus** nightly full primary-key set diff | **Yes** | No | Key list is ~40 MB per 5M rows, read-only | **Recommended** for the assumed volume |
| D | Soft-delete column (`deleted_at`) set by the app, then filtered by incremental | Yes, with delete timestamp | **Yes**: app and schema change | Low at sync time, higher app effort | Best if the app can change. Needs approval |
| E | Postgres trigger writing deletes to a tombstone table (`orders_tombstones`) | Yes, with delete timestamp | **Yes**: DDL and trigger on a hot table | Low at sync time, small write overhead | Good if key scans get too big. Needs approval |
| F | Log-based CDC (logical decoding via Debezium, Datastream) | Yes, in near real time | Yes: `wal_level=logical`, replication slot | High: extra service, slot monitoring, possible paid service | Overkill for nightly. Rejected for now |

**Recommendation: Option C.** It needs no source schema change, it detects hard deletes exactly, and it stays correct when a run is missed. It becomes expensive only when the key scan does, and that threshold is well above the assumed volume. If the key scan grows too large, move to D or E. Option B is the fallback for small tables.

---

## 4. Architecture and flow

```mermaid
flowchart TD
    SCH[Scheduler: 02:00 UTC nightly] --> LOCK{Single-flight lock?}
    LOCK -->|held by live run| EXIT[Exit; alert if held > 2h]
    LOCK -->|free| CP[Read checkpoint high_watermark from BQ]
    CP --> PEND{Failed run pending past checkpoint?}
    PEND -->|yes| WIN1[Reuse failed run's window]
    PEND -->|no| WIN2["Window: start = checkpoint - overlap, end = now - safety lag"]
    WIN1 --> RUN[Upsert run row RUNNING, attempts + 1]
    WIN2 --> RUN
    RUN --> SCHEMA{Schema fingerprint unchanged?}
    SCHEMA -->|breaking change| HALT[FAILED + page; no data change]
    SCHEMA -->|same or additive| EXT["PG: one REPEATABLE READ txn<br/>changed rows in window + all PKs"]
    EXT --> GCS[Write Parquet files to GCS]
    GCS --> STG["Delete then load staging.orders_stg and staging.orders_keys by run_id"]
    STG --> APPLY["BQ transaction: guards, MERGE upserts, DELETE missing keys,<br/>advance checkpoint, run = SUCCEEDED"]
    APPLY -->|error at any step| RB["ROLLBACK: checkpoint unchanged"]
    RB --> FAILED[Run row = FAILED; retry with backoff]
    APPLY -->|COMMIT| DONE[Cleanup staging, reconcile, notify]
    FAILED --> SCH
```

**Key rule:** The checkpoint is written only inside the BigQuery apply transaction. If the transaction does not commit, the checkpoint does not move.

---

## 5. Initial load

1. Pick `T_snap` = the time of a snapshot export. Run a `REPEATABLE READ` read-only transaction and export every row to GCS.
2. Load into `staging.orders_stg` with `run_id = 'initial|T_snap'`, plus the full key list into `staging.orders_keys`.
3. Run `sql/bigquery_apply.sql` with `window_start = EPOCH` and `window_end = T_snap`. Every row goes through the same MERGE, so the initial load and the nightly path share one code path.
4. Set the checkpoint to `T_snap`. Subsequent nightly windows start at `T_snap - overlap`.

The simulation covers this path using `window_start = EPOCH`. The bulk export is not part of the simulation.

---

## 6. Incremental run

**Window**

- `window_end = now - safety_lag` (5 min). This keeps recent, possibly uncommitted writes out of the window.
- `window_start = checkpoint - overlap`, where overlap is 1 hour in production. The overlap must exceed the longest open transaction on the source. The MERGE hash comparison makes re-reading the overlap a no-op.
- If a failed run exists past the checkpoint, reuse its exact window. This keeps retries deterministic.

**Extract** (`sql/postgres_extract.sql`)

One `REPEATABLE READ`, read-only transaction runs two queries:

1. Changed rows: `updated_at > window_start AND updated_at <= window_end`, with a canonical `row_hash`.
2. Full key list: `SELECT id FROM orders`.

Because both come from the same snapshot, a row inserted between the two reads cannot be wrongly deleted.

**Stage**

- Write Parquet to GCS, then load into `staging.orders_stg` and `staging.orders_keys`.
- Before loading, delete any existing rows for the same `run_id`. Retries therefore start clean.

**Apply and checkpoint** (`sql/bigquery_apply.sql`, one transaction)

1. Guards: `n_keys > 0` (refuse an empty source read) and `deleted <= max_delete_fraction × target` (refuse a mass delete). Use an absolute floor as well for small tables.
2. `MERGE` into `raw.orders` when `row_hash` changed (insert or update).
3. `DELETE` target rows whose key is absent from `staging.orders_keys` for this `run_id`.
4. Set `checkpoints.high_watermark = window_end`.
5. Set `runs.status = SUCCEEDED`, with counts.
6. `COMMIT`.

**Checkpoint:** The checkpoint is "successful" at the `COMMIT` of step 6. Staging cleanup and reconciliation run after that, and their failure does not change the checkpoint.

---

## 7. Failure behaviour

| Failure point | Target state | Checkpoint | Run row | Next run |
|---|---|---|---|---|
| Source connection or extract fails | Unchanged | Unchanged | FAILED | Retries the same window |
| GCS write or staging load fails | Unchanged (staging partial) | Unchanged | FAILED | Clears staging, reloads |
| Guard trips (empty keys or mass delete) | Unchanged | Unchanged | FAILED, alert | Does not retry automatically. Needs a human to check the source |
| MERGE or DELETE fails mid-script | Rolled back to pre-run | Unchanged | FAILED | Retries the same window |
| Worker killed before `COMMIT` | Rolled back by BigQuery | Unchanged | Stays RUNNING | Treated as FAILED once older than the run timeout |
| Worker killed after `COMMIT`, before cleanup | Correct | Advanced | SUCCEEDED | Staging leftovers are cleared by the next run |
| Notification or reconciliation fails | Correct | Advanced | SUCCEEDED | Alert only |

---

## 8. Edge cases

**Changes during extraction.** The extract is one snapshot, so writes after it starts are invisible to this run. They have `updated_at` near the window end, and the next window's overlap covers them. A transaction that started before `window_end` and committed afterward is covered as long as the overlap exceeds its duration.

**Retries.** Retries reuse the failed window and the deterministic `run_id`. Staging is replaced, not appended. The apply is one transaction. Retrying any number of times produces the same result.

**Duplicate processing.** Overlap rows are re-read every night. The MERGE compares `row_hash` and skips unchanged rows. Staging is deduplicated with `ROW_NUMBER()` as a defensive step. A duplicate key in staging makes the MERGE fail, which stops a bad load from being applied silently.

**Schema changes.** Each run computes a fingerprint of the source column list (name, type, nullability) and stores it in `sync_control.schema_snapshots`.

| Change | Action |
|---|---|
| New nullable column | Add the column to BigQuery as NULLABLE, then reset the window to `EPOCH` once to backfill. **Auto-allowed**, but the backfill is a full re-read, so treat it as a planned change |
| New NOT NULL column without default | Halt. Needs a decision |
| Column dropped, renamed or type changed | Halt, page, do not apply. **Needs your approval** |
| Type widening (e.g. int → bigint) | Halt, handle manually |

Type mapping: `bigint` → `INT64`, `numeric(p,s)` → `NUMERIC` or `BIGNUMERIC`, `text` → `STRING`, `timestamptz` → `TIMESTAMP`, `jsonb` → `JSON`.

**Clock and time zones.** All windows are computed in UTC. The source `updated_at` is `timestamptz`. The safety lag and overlap absorb small skew. Monitor source-side `updated_at` against the job clock.

**Canonical hashing.** The source and BigQuery must render timestamps the same way. The sample uses `YYYY-MM-DD"T"HH24:MI:SS.US` on the Postgres side and `FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%E6S', …)` on the BigQuery side. A mismatch shows up as false mismatches in reconciliation. Test it on one row before the first run.

---

## 9. Tables and checkpoint structures

Full DDL: `sql/bigquery_ddl.sql`.

- **`sync_control.checkpoints`**: `table_name`, `high_watermark`, `last_run_id`, `updated_at`. One row per source table.
- **`sync_control.runs`**: `run_id` (deterministic), `window_start`, `window_end`, `status` (RUNNING / SUCCEEDED / FAILED), `attempts`, `rows_upserted`, `rows_deleted`, `schema_fingerprint`, `error`, timestamps.
- **`sync_control.schema_snapshots`**: fingerprint and column list for each run.
- **`raw.orders`**: latest state. `PRIMARY KEY (id) NOT ENFORCED`, `CLUSTER BY id`, carries `row_hash` and `synced_run_id`.
- **`staging.orders_stg`** and **`staging.orders_keys`**: run-scoped, cleared after commit.

---

## 10. Representative SQL and pseudocode

Scheduler and orchestrator in pseudocode. The real job is a thin wrapper around these steps.

```python
def nightly_sync(table, now):
    lock = acquire_single_flight(table)                      # one run at a time
    cp = bq.checkpoint(table)                                # high_watermark or None
    pending = bq.latest_failed_run(table, after=cp)          # includes RUNNING older than timeout
    if pending:
        w_start, w_end = pending.window_start, pending.window_end   # retry the exact window
    else:
        w_start = cp - OVERLAP if cp else EPOCH
        w_end = now - SAFETY_LAG
    run_id = f"{table}|{w_start:iso}|{w_end:iso}"
    bq.upsert_run(run_id, w_start, w_end, status="RUNNING")  # attempts += 1
    try:
        check_schema(table, run_id)                          # halts on breaking change
        pg_extract_to_gcs(table, w_start, w_end, run_id)     # sql/postgres_extract.sql, one snapshot
        bq.clear_staging(run_id)
        bq.load_staging(run_id)                              # load jobs from GCS
        bq.run_script("sql/bigquery_apply.sql", run_id=run_id,
                      window_end=w_end, max_delete_fraction=0.01)   # atomic; sets checkpoint
    except Exception as e:
        bq.mark_failed(run_id, error=str(e))                 # checkpoint unchanged (rollback)
        raise
    finally:
        release(lock)
    bq.clear_staging(run_id)                                 # safe to repeat
    reconcile(table, w_end)
```

Apply script excerpt (full version in `sql/bigquery_apply.sql`):

```sql
BEGIN TRANSACTION;
ASSERT n_keys > 0 AS 'empty key list: refusing to apply';
ASSERT n_target = 0 OR n_delete <= @max_delete_fraction * n_target AS 'delete guard tripped';

MERGE raw.orders AS t USING (/* deduped staging for @run_id */) AS s ON t.id = s.id
WHEN MATCHED AND t.row_hash <> s.row_hash THEN UPDATE SET ...
WHEN NOT MATCHED THEN INSERT ...;

DELETE FROM raw.orders AS t
WHERE NOT EXISTS (SELECT 1 FROM staging.orders_keys k WHERE k.run_id = @run_id AND k.id = t.id);

UPDATE sync_control.checkpoints SET high_watermark = @window_end WHERE table_name = 'orders';
UPDATE sync_control.runs SET status = 'SUCCEEDED' WHERE run_id = @run_id;
COMMIT TRANSACTION;
```

Source side (`sql/postgres_extract.sql`): one `REPEATABLE READ READ ONLY` transaction with the changed-rows query and the key query.

---

## 11. Schedule and monitoring

**Schedule**

- Nightly at **02:00 UTC**, after the source's own batch jobs. Confirm the window.
- Each run has a **timeout of 90 minutes** and **3 retries** with 10, 20 and 40 minute backoff. Retries reuse the window.
- **Deadline 06:00 UTC.** If the run has not succeeded, page on-call.
- **Freshness SLA:** the checkpoint must be less than 26 hours old.
- **Single-flight:** one run per table at a time. Enforce with the scheduler (max concurrency 1) and the RUNNING check.

**Alerts**

| Alert | Trigger | Severity |
|---|---|---|
| Run failed | Any FAILED run | Warning; page after retries exhausted |
| Guard tripped | Empty key list or delete ratio above threshold | Page |
| Freshness | Checkpoint older than 26 h | Page |
| Reconciliation diff | Any missing, extra or mismatched key after a successful run | Page |
| Schema change | Fingerprint differs from last run | Warning, or page if breaking |
| Long run | Duration above 60 min | Warning |
| Stale lock | RUNNING for longer than the timeout | Warning |

**Dashboard queries** (examples): last SUCCEEDED `window_end` per table; daily `rows_upserted` and `rows_deleted` for trend; count of runs with `attempts > 1`.

---

## 12. Reconciliation checks

Run after each successful night, and in a deeper weekly pass.

| # | Check | Pass condition |
|---|---|---|
| R1 | Row count, source vs `raw.orders` | Equal, or differ only by writes after the window end. If not equal, re-run once before alerting |
| R2 | Keys in target but not in source | 0 after a successful run (hard-delete check) |
| R3 | Keys in source but not in target, with `updated_at ≤ window_end` | 0 |
| R4 | Bucket checksum: `GROUP BY MOD(id, 256)` with count and checksum of canonical columns (Postgres and BigQuery versions) | Equal for all buckets. Weekly, not nightly (costs a full scan on both sides) |
| R5 | Checkpoint freshness and that `MAX(updated_at) ≤ high_watermark` in target | True |
| R6 | Run hygiene: no RUNNING older than timeout; no FAILED past checkpoint after retries | True |
| R7 | Delete volume within the historical band | Otherwise alert for review |

The simulation implements R1–R3 as a full per-key comparison (`reconcile()` in `sim/sync_sim.py`).

---

## 13. Validation scenario

**The simulation** (`sim/sync_sim.py`) uses SQLite for both source and target, with the same control flow as the production design. It covers these steps:

| Step | Date (UTC) | Source changes | Outcome to verify |
|---|---|---|---|
| 1 Initial load | 2026-12-20 02:00 | Seed: ids 1, 2, 3 | Target = 1, 2, 3 |
| 2 Insert, update, hard delete | 2026-12-21 02:00 | INSERT 4; UPDATE 2 → shipped; DELETE 3 | Target = 1 open, 2 shipped, 4 open. Run SUCCEEDED |
| 3 Update and delete, **run crashes mid-apply** | 2026-12-22 02:00 | UPDATE 1 → refunded; DELETE 4. Crash after upsert, before commit | Target unchanged. Checkpoint stays at 2026-12-21T01:55Z. Run FAILED. Reconciliation DIFF |
| 4 Retry | 2026-12-22 02:30 | None | Retry reuses window ending 01:55. Target = 1 refunded, 2 shipped. Attempts = 2. Reconciliation OK |
| 5 Duplicate processing | 2026-12-22 02:35 | None | Overlap re-read, no changes, no deletes |
| 6 Guard | 2026-12-23 02:00 | Source emptied by mistake | Guard trips. Target untouched. Run FAILED |

**Status: not executed in this session.** The shell tool was unavailable, so I could not run `python sim/sync_sim.py`. I traced each step by hand against the code. Run the command to confirm; any failed check prints `FAIL` and exits non-zero.

The simulation does not test concurrent writes during extraction, real BigQuery SQL, or timestamp hashing across engines. Those need a staging environment.

---

## 14. Approval needed before implementation

**Source-schema or source-behaviour changes (none required by the recommended design)**

- **Optional, for option E or D:** tombstone table or `deleted_at` column, plus triggers or app changes.
- **Recommended index (additive, low risk):** `CREATE INDEX CONCURRENTLY orders_updated_at_idx ON orders (updated_at);`. Needed for efficient changed-row queries at scale. Requires DDL approval on production.
- **Verify, do not change:** that every write path sets `updated_at`. If not, the fix is a trigger (source change, needs approval).

**Paid or billable infrastructure**

- **BigQuery storage and queries:** small (a few GB; a nightly MERGE scans the target). Check current on-demand pricing for your region.
- **GCS bucket for staging files:** small storage cost. Load jobs are free.
- **Cloud Scheduler and Cloud Run job (or equivalent):** small compute, possibly outside free tiers. Alternative: an existing cron or Airflow host, at no extra cost.
- **Read replica** for the nightly key scan, if none exists. This is the largest possible cost. Decide if the primary can absorb a 5M-row scan at 02:00.
- **Notifications:** email or Slack webhook, at no cost.
- **Not proposed:** Datastream, managed CDC, Kafka. Each adds a paid service and is not needed for nightly.

---

## 15. Open questions

1. Which tables are in scope, and what are their primary keys? Are any composite?
2. Actual row counts and nightly change and delete volumes?
3. Does every write path set `updated_at`? Any bulk jobs or backfills that touch it?
4. Is there a read replica? Can the nightly scan use it?
5. Acceptable freshness (is 26 h right, or is a tighter SLA needed)?
6. Does the source have a timeout or maintenance window that the 02:00 UTC slot conflicts with?
7. Budget ceiling for BigQuery and scheduling?
8. Expected schema change frequency, and who approves schema changes?

---

## Appendix A: Postgres source DDL (sample)

```sql
CREATE TABLE orders (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id  bigint        NOT NULL,
    status       text          NOT NULL,
    total_cents  bigint        NOT NULL,
    created_at   timestamptz   NOT NULL DEFAULT now(),
    updated_at   timestamptz   NOT NULL DEFAULT now()
);
-- Recommended (needs approval): index for changed-row scans
-- CREATE INDEX CONCURRENTLY orders_updated_at_idx ON orders (updated_at);
-- Only if updated_at is not set reliably by the app (needs approval):
-- CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
-- BEGIN NEW.updated_at := clock_timestamp(); RETURN NEW; END $$;
-- CREATE TRIGGER orders_touch BEFORE UPDATE ON orders
--   FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
```

## Appendix B: Files in this folder

| Path | Purpose | Status |
|---|---|---|
| `DESIGN.md` | This document | Proposal |
| `sample/source_schema.sql` | SQLite stand-in source and seed data | Sample |
| `sim/sync_sim.py` | Runnable simulation of the run logic and the validation scenario | Not executed here (shell unavailable) |
| `sql/postgres_extract.sql` | Source extract, one snapshot | Untested |
| `sql/bigquery_ddl.sql` | Target, staging and control tables | Untested |
| `sql/bigquery_apply.sql` | Atomic apply and checkpoint script | Untested. Expects query parameters `@run_id`, `@window_end`, `@max_delete_fraction` |
