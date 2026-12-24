# Rollout: customer email uniqueness (PostgreSQL)

**Status: designed, not executed.** This session had no shell, so no database was started and no test ran. See "Verification status" at the end.

## Assumptions (replace with real values)
- PostgreSQL 13 or later, with `customers` as in `schema/sample_schema.sql`.
- `customers.email` is `text`. If it is `citext`, equality is already case-insensitive and the plan changes.
- Migrations run as plain SQL. Each file declares whether it is transactional. Your migration tool must honor that, because `CREATE/DROP INDEX CONCURRENTLY` cannot run inside a transaction.
- Writes use READ COMMITTED (the default).
- All writes go through this one table. No other path bypasses triggers (`session_replication_role = replica` skips them).

## Rule
`UNIQUE (email)` across all rows, exact comparison, NULL never conflicts, `''` conflicts with `''`. See `CLEANUP_PLAN.md` section 1 for the decisions this depends on.

## Locks and downtime

| Step | File | Transactional | Lock taken | Blocks | Expected duration |
|---|---|---|---|---|---|
| 0. Audit | `audit/duplicate_audit.sql` | read-only txn | ACCESS SHARE | nothing | seconds to minutes |
| 1. Lookup index | `0001` | no | SHARE UPDATE EXCLUSIVE | other DDL, VACUUM | scales with table size |
| 2. Guard trigger | `0002` | yes | SHARE ROW EXCLUSIVE (briefly) | writes, for ms | milliseconds, plus wait for in-flight writes |
| 3. Cleanup batches | `cleanup/*` | yes, per batch | row locks on touched rows | those rows only | per batch |
| 4. Unique index | `0003` | no | SHARE UPDATE EXCLUSIVE | other DDL, VACUUM | scales with table size; waits for long transactions |
| 5. Constraint + drop guard | `0004` | yes | ACCESS EXCLUSIVE (briefly), brief lock on drop | reads and writes, for ms | milliseconds; fails fast via `lock_timeout` |
| 6. Drop lookup index | `0005` | no | SHARE UPDATE EXCLUSIVE | other DDL, VACUUM | scales with table size |

**Expected downtime: none for writes and reads, if steps 4 and 5 get their locks quickly.** The only blocking point is step 5, which can queue behind a long transaction. `lock_timeout` makes it fail rather than stall traffic. Retry it off-peak. Measure index build time (steps 1, 4, 6) on a restored copy of production. Not measured here.

**Long transactions:** `CREATE INDEX CONCURRENTLY` waits for every transaction that was open when it started. Before the build, check for old ones. Set `idle_in_transaction_session_timeout` if you have it.

## Deployment order

1. **App change first** (`app/CHANGES.md`): handle `23505` on `customers_email_key` as a user-facing conflict, and stop any check-then-insert race that you rely on. Safe before the constraint exists, since the code path simply never triggers.
2. **Run the audit** on production (read-only). Review `CLEANUP_PLAN.md` and get approval per group. Stop here until approval is recorded.
3. **Migration 0001**: lookup index. Non-blocking.
4. **Migration 0002**: guard trigger and the `customer_email_changes` log table. From this moment, new duplicates are refused.
5. **Cleanup batches** (`cleanup/resolution_template.sql`), one approved batch at a time. Re-audit after each.
6. **Gate:** audit section 2 returns zero rows, checked immediately before step 7.
7. **Migration 0003**: unique index (CONCURRENTLY).
8. **Verify** the index is valid (query below).
9. **Migration 0004**: constraint and guard removal.
10. **Migration 0005**: drop lookup index.

Step 5 (cleanup) may take days, depending on how many groups need outreach. The guard from step 4 protects that window, so the app can stay live throughout.

## Staged commands

Set `DATABASE_URL` in the environment. Do not run any of these against production until the approval in `CLEANUP_PLAN.md` is recorded.

```
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f audit/duplicate_audit.sql > audit_before.txt
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f migrations/0001_email_lookup_index.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f migrations/0002_email_guard.sql
# cleanup: fill cleanup/resolution_template.sql per approved batch, dry-run first
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f audit/duplicate_audit.sql > audit_after.txt   # section 2 must be empty
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f migrations/0003_email_unique_index.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f migrations/0004_email_unique_constraint.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f migrations/0005_drop_email_lookup_index.sql
```

**Index validity check** (run after steps 1, 3, and 6):
```sql
SELECT c.relname, i.indisvalid, i.indisready
FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
WHERE i.indrelid = 'customers'::regclass;
```
Any row with `indisvalid = false` is an INVALID index. Drop it (below), fix the cause, retry.

## Failure recovery

| Failure | State left behind | Recovery |
|---|---|---|
| 0001 interrupted or errors | INVALID `customers_email_lookup_idx` | `DROP INDEX CONCURRENTLY customers_email_lookup_idx;` then retry 0001. |
| 0002 fails | Transaction rolled back. Nothing changed. | Fix cause and retry. `lock_timeout` is the usual cause. |
| 0003 fails with "is duplicated" | INVALID `customers_email_key` | `DROP INDEX CONCURRENTLY customers_email_key;`. Re-audit. Find the cleanup gap or guard bypass. Do not retry until the audit is empty. |
| 0003 interrupted | INVALID `customers_email_key` | Same as above. |
| 0003 duplicates appeared during the build | Guard was bypassed | Stop. Find the writer that skipped the trigger (replication role, direct superuser write, other tooling). Fix, re-audit, rebuild. |
| 0004 times out on `lock_timeout` | Transaction rolled back. Index still valid. | Retry off-peak. |
| Cleanup batch fails | Batch transaction rolled back. | Fix the cause; the stale-plan guard protects against the data having changed since review. |
| App bug causes a bad write during cleanup | Rows in `customer_email_changes` | Revert from the log (`new_email` back to `old_email`) through the guard, in a reviewed batch. |

## Rollback limits

| Point | Rollback | Limit |
|---|---|---|
| After 0001 | `DROP INDEX CONCURRENTLY customers_email_lookup_idx;` | None. |
| After 0002 | `DROP TRIGGER customers_email_guard ON customers; DROP FUNCTION customers_email_guard();` | Safe. Keep `customer_email_changes`. Drops enforcement, so duplicates can return. |
| After cleanup | Email changes can be reverted from `customer_email_changes` (`old_email`), through the guard. | Reverting makes duplicates return. It only works while the old address is still free. **Deleted rows (if any merge was done) are not restored by this.** Only backup or PITR restores them. |
| After 0003 (index valid, constraint not yet) | `DROP INDEX CONCURRENTLY customers_email_key;` | Enforcement continues through the guard trigger, which is still installed until 0004. Dropping the index alone removes nothing that protects data. |
| After 0004 | `ALTER TABLE customers DROP CONSTRAINT customers_email_key;` **This keeps the unique index.** To lift the rule entirely: `DROP INDEX CONCURRENTLY customers_email_key;` | The constraint drop alone does not remove enforcement. Application code that now depends on the error must be reverted in the same release. |
| After 0005 | Recreate the lookup index if needed: `CREATE INDEX CONCURRENTLY customers_email_lookup_idx ON customers (email);` | Not needed for correctness. |

**Summary:** Schema changes can be rolled back in reverse order. Data changes can only be reversed through `customer_email_changes`, and that log cannot restore deleted rows. Take a logical backup or snapshot of `customers`, `orders`, `support_tickets`, and `customer_identities` before any cleanup batch.

## Verification queries
- Index validity: see "Index validity check" above.
- Constraint present: `SELECT conname FROM pg_constraint WHERE conrelid = 'customers'::regclass AND contype = 'u';`
- Duplicate audit empty: `audit/duplicate_audit.sql`, section 2.

## Verification status
- **Nothing was executed.** No database was started, no SQL ran, and `tests/run_tests.py` has not been run.
- `tests/run_tests.py` is written to run every stage (guard, 10-way concurrent inserts, failed index build and recovery, cleanup, index and constraint). Run it on a disposable `*_test` database, for example:
  `python tests/run_tests.py "postgresql://USER:PASS@localhost:5432/loadout_email_test"`
- Not covered by the test harness: concurrency during a live `CREATE INDEX CONCURRENTLY` build, real data volumes and build times, the application's own paths, and replication roles.
