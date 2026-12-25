# Customer email uniqueness: migration, audit, cleanup plan

**Status: planned and drafted, NOT executed.** No database was available, Bash was disabled, and the workspace was empty. Nothing was run against any database, and no real data was touched.

## What was and wasn't checked

| Requested | Status |
|---|---|
| Database engine | **Not verified.** Assumed PostgreSQL 13+ (needs `CREATE INDEX CONCURRENTLY`, `hashtextextended`). Confirm with `SELECT version();`. |
| Customer schema | **Not verified.** A sample schema is in `sql/00_test_fixture_schema.sql`. |
| Migration conventions | **Not verified.** Files are named `<timestamp>_<name>.up.sql` / `.down.sql`. Adjust to your tool. |
| Creation and email-update paths | **Not verified.** `app/claim_email_pattern.sql` describes the pattern every path must use. Code search is needed. |
| Tests (duplicates, case, NULL, concurrency) | **Written, not run.** Commands below; expected results are derived by reading, not by execution. |

## Decisions (defaults I chose; confirm or change)

1. **Scope: global**, as requested. `audit/01` section B shows the scoped `(account_id, email)` alternative.
2. **Comparison: exact, case-sensitive, no trimming.** `Ben@x.com` and `ben@x.com` are distinct; `' a@x.com'` and `'a@x.com'` are distinct. This cannot merge two addresses that are currently distinct. `audit/03` lists what a normalized rule would merge, so you can decide with real numbers.
3. **NULL: allowed in many rows** (default unique-index behaviour).
4. **Blank `''`: treated as a value.** Two blank rows conflict. This blocks the index until resolved. Converting `''` to `NULL` is a data change and needs approval.

## Open questions (answer before cleanup)

1. Global or per-account uniqueness?
2. Exact match (default), or case-insensitive / trimmed? If normalized, which fields and which merge rule?
3. Should `''` become `NULL`, or should blank addresses be rejected at the app layer?
4. For cross-account duplicates: who owns the orders and tickets after a merge? Do customers log in with email?
5. Real PostgreSQL version, row count and size of `customers`, and the migration tool (does it wrap files in a transaction?).

## Rollout (stages, in order)

| Stage | What | Locks | Downtime | Reversible? |
|---|---|---|---|---|
| 0. Inventory writers | List every path that inserts or updates `customers.email`: API, imports, admin tools, jobs, scripts, SQL consoles | none | none | n/a |
| 1. Audit | `audit/01`–`03` (read-only, in `BEGIN READ ONLY`) | none | none | n/a |
| 2. Deploy app pattern | Advisory-lock check + 409 on conflict in every writer (`app/claim_email_pattern.sql`) | row locks on the touched row only | none | yes, revert deploy |
| 3. Cleanup, per approved group | `cleanup/cleanup_template.sql`, one group per transaction, rollback first | row locks on the touched rows | none | **partially** (see below) |
| 4. Gate | `audit/04_gate_check.sql`: `exact_duplicate_groups = 0` | none | none | n/a |
| 5. Index | `migrations/..._up.sql`: `CREATE UNIQUE INDEX CONCURRENTLY` | `SHARE UPDATE EXCLUSIVE`; reads and writes continue; blocks other DDL and VACUUM on `customers` during the build | none expected; not measured | yes, `_down.sql` |
| 6. Verify | Guard in the up migration checks `indisvalid` | none | none | n/a |

**Why the app change comes first:** it makes the race between app writers much less likely before the index exists. It does not give a guarantee. Old app versions and scripts bypass the lock, so the unique index is the only real guard. A conflicting write that lands during the index build makes the build fail and leave an INVALID index. The migration's guard then refuses to continue until the index is dropped, so a failed attempt is visible rather than silent.

**Why cleanup does not prevent new duplicates by itself:** between the gate (stage 4) and the index (stage 5), a write through an old path can still create a duplicate. The window is kept short by running stages 4 and 5 back to back. The failure mode is a clean, observable failed build.

**Expected downtime:** none for reads and writes under the assumptions above. The index build's duration depends on table size, which is unknown here, so it must be measured on a copy of production before the real run.

## Failure recovery

| Failure | Recovery |
|---|---|
| Gate shows duplicates | Stop. Resolve the remaining groups (`cleanup/PLAN.md`). Do not run stage 5. |
| Cleanup check fails | `ROLLBACK` (the template default). Nothing is committed. |
| Index build fails with `23505` | A duplicate arrived during the build. `DROP INDEX CONCURRENTLY customers_email_uniq_idx;`, resolve the new duplicate, rerun. |
| Index build fails for another reason (lock timeout, cancel, crash) | Assume an INVALID index may remain. Check with `audit/04`. Drop it concurrently, then rerun. |
| Migration tool wraps the file in a transaction | Build fails outright (`CREATE INDEX CONCURRENTLY cannot run inside a transaction block`). Disable the wrapper for this file; do not switch to a non-concurrent index on a live table without a downtime approval. |

## Rollback limits

- **Index:** fully reversible by `_down.sql`. It removes the guard only, and touches no data. While it is absent, duplicates can be written again.
- **App pattern:** reversible by reverting the deploy. Reverting only removes the lock and the explicit check; the index still guards.
- **Cleanup:** **not fully reversible.** `customer_email_cleanup_log` stores before-images of customers, orders and tickets touched by a batch. Restoring from it is safe only if no later write touched those rows. Any email overwritten under Option B is lost unless it is in the log. Dependent moves (orders repointed to another account) are business changes that the database cannot undo on its own.
- **Once the cleanup is committed, the migration's down file does not restore the duplicates.**

## Commands to run (once approved, against a test database first)

```
# 1. Create the test database and run the rule tests (from repo root)
createdb email_test
psql "postgresql://.../email_test" -v ON_ERROR_STOP=1 -f tests/test_email_rules.sql

# 2. Audit (read-only), against a replica or with read-only sessions
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f audit/01_duplicate_groups.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f audit/02_dependent_records.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f audit/03_case_and_whitespace_variants.sql

# 3. Index (after the gate is zero). Autocommit, NOT psql -1.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/20261224120000_customer_email_unique_index.up.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f audit/04_gate_check.sql
```

Concurrency tests are manual: follow `tests/concurrency_steps.md`.

## Files

- `sql/00_test_fixture_schema.sql`: sample schema and data with duplicates, case variants, NULLs, blanks, padded values. Test database only.
- `tests/test_email_rules.sql`: nine rule assertions (T1–T9), run in one transaction and rolled back.
- `tests/concurrency_steps.md`: manual two-session tests (C1–C4).
- `audit/01`–`04`: read-only audits and gate check.
- `migrations/20261224120000_customer_email_unique_index.{up,down}.sql`: the index migration.
- `cleanup/PLAN.md`: options and decision table, nothing approved.
- `cleanup/cleanup_template.sql`: do-not-run template for one approved group.
- `app/claim_email_pattern.sql`: the write pattern for create and update paths.
