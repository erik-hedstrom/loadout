# Customer email uniqueness: migration package

**Read this first.** The workspace had no database, schema, migrations, or application code.
`nudge-2` was empty, and `native` held only `.claude/skills`. Bash was disabled in this
session, so **no SQL was executed and no database was tested**. Everything here is written
against an assumed schema and PostgreSQL 13+. Verify each assumption below before use.

## What is in this folder

| Path | Purpose | Status |
|------|---------|--------|
| `sql/00_sample_schema.sql` | Assumed schema for the test database | Not run |
| `sql/01_audit_duplicates.sql` | **Read-only** duplicate audit, plus a READY/NOT READY gate | Not run |
| `sql/02_fixtures.sql` | Test data: exact dups, case and whitespace variants, NULLs, blanks, dependents | Not run |
| `sql/03_assertions.sql` | PASS/FAIL assertions for the guard, rolled back at the end | Not run |
| `migrations/001_stage1_email_guard.sql` | Stage 1: guard trigger and NOT VALID blank check. Blocks new duplicates now. | Not run |
| `migrations/002_stage3_unique_index.sql` | Stage 3: concurrent unique index, constraint, validation | Not run. Blocked until audit is READY. |
| `migrations/003_stage4_drop_guard.sql` | Stage 4: drop guard. **Do not run without separate approval.** | Not run |
| `cleanup/RESOLUTION_PLAN.md` | Cleanup options and approval gate. **Nothing approved.** | Draft |
| `test/CONCURRENCY.md` | Two-session concurrent-write protocol | Not run |
| `app/CHANGES.md` | Application change spec (no code located) | Spec only |

## Assumptions and decisions (confirm before applying)

| Topic | Chosen reading | Why and what changes if you disagree |
|-------|----------------|--------------------------------------|
| Engine | PostgreSQL 13+ | `CONCURRENTLY`, `NOT VALID`, and advisory locks are used. MySQL and SQL Server need different approaches. MySQL's default case-insensitive collation would change the whole rule. |
| Scope | Global across all accounts | Per-account scope would use `(account_id, email)`. This is a rule change and needs your approval. |
| Soft deletes | Included in the check | A partial index `WHERE deleted_at IS NULL` is the alternative if the table has soft deletes. |
| Comparison | Exact, case-sensitive | `lower(email)` would merge distinct addresses. Not applied. |
| Whitespace | Not trimmed | Trimming changes stored values. Not applied. |
| NULL | Allowed, multiple NULLs ok | Standard Postgres unique behavior. |
| Blank | Invalid (empty or whitespace-only) | Needs a cleanup decision for existing blank rows. |

## Current state of the data (from fixtures, not your data)

The fixtures produce: one exact conflict group (`ann@example.com`, across two accounts),
two blank rows, and two case or whitespace variant groups that are **not** conflicts under
the exact rule. Your real numbers will differ. Run the audit first.

## Rollout order

1. **Deploy app changes** (`app/CHANGES.md` sections 2 and 3). Backward compatible. Works before the constraint exists.
2. **Audit** (`sql/01_audit_duplicates.sql`). Read-only. Share groups with the account owners.
3. **Stage 1** (`migrations/001_stage1_email_guard.sql`). Blocks new duplicates and blanks during cleanup.
4. **Cleanup** per approved plan (`cleanup/RESOLUTION_PLAN.md`). Backup first. One group per transaction.
5. **Gate** returns `READY` (audit section 4).
6. **Stage 3** (`migrations/002_stage3_unique_index.sql`). Concurrent index, then constraint, then validate.
7. **Soak** on the unique index, then **Stage 4** only with separate approval.

## Locking and downtime

| Step | Lock | Effect on reads and writes | Expected duration |
|------|------|----------------------------|-------------------|
| Stage 1 CHECK `NOT VALID` | ACCESS EXCLUSIVE (metadata) | Brief block on all access | Milliseconds. `lock_timeout = 3s`. |
| Stage 1 CREATE TRIGGER | SHARE ROW EXCLUSIVE | Blocks writes briefly | Milliseconds |
| Cleanup updates | Row locks | Only affected rows | Depends on group count |
| Stage 3 `CREATE UNIQUE INDEX CONCURRENTLY` | SHARE UPDATE EXCLUSIVE | Reads and writes continue. Scans table twice. | Proportional to table size. Not downtime, but slower writes possible. |
| Stage 3 `ADD CONSTRAINT ... USING INDEX` | ACCESS EXCLUSIVE (metadata) | Brief block | Milliseconds |
| Stage 3 `VALIDATE CONSTRAINT` | SHARE UPDATE EXCLUSIVE | Reads and writes continue | Proportional to table size |

**Expected downtime: none**, provided lock timeouts are hit and retried. If the
`ACCESS EXCLUSIVE` steps wait behind a long transaction, they fail after 3 seconds and can be
retried. Do not raise the timeout to wait indefinitely, because a queued `ACCESS EXCLUSIVE`
blocks every query behind it.

## Failure recovery

- **Stage 1 fails:** nothing changed (it runs in a transaction). Fix and retry.
- **Stage 3 index build fails:** an `INVALID` index named `customers_email_key` may remain. Drop it with `DROP INDEX CONCURRENTLY IF EXISTS customers_email_key;`, fix the conflicts, rerun the gate.
- **Stage 3 constraint attach fails:** the valid index still exists. Retry or drop the index.
- **Cleanup partially applied:** each group runs in its own transaction, and the change log records it. Restore from the backup tables (`cleanup/RESOLUTION_PLAN.md` section 5).

## Rollback limits

| Stage | Rollback | Limit |
|-------|----------|-------|
| 1 guard | `DROP TRIGGER customers_email_guard ON customers; DROP FUNCTION customers_email_guard(); ALTER TABLE customers DROP CONSTRAINT customers_email_not_blank;` | Clean. No data lost. |
| Cleanup | Restore from backup tables | Only as good as the backup. Changes made after the backup must be replayed from the change log. Dependent rows moved by a merge must be moved back by hand. |
| 3 unique index | `ALTER TABLE customers DROP CONSTRAINT customers_email_key;` (drops index too) | Clean. Writes that now allow duplicates will be accepted again, so the guard (stage 1) should stay until the decision is final. |
| 4 drop guard | Re-run stage 1 trigger part | Clean, but the guard is only re-created. Writes made during the gap were not checked by the guard. The unique index still held, so exact duplicates were still blocked. |

**Hard limit:** once a cleanup has overwritten an address (R2/R3) or merged a customer (R1),
rolling back the migration does not restore that data. Only the backup tables can do it. Create
them before any change.

## Known gaps

- **Not tested.** No database or shell was available. The assertions in `sql/03_assertions.sql` and the concurrent protocol in `test/CONCURRENCY.md` have not been run. Expected results are written down, not observed.
- **Bypass risk.** The guard trigger does not run for superuser sessions with `session_replication_role = replica`, or for bulk tools that disable triggers. Stage 3 covers this at the index level.
- **`''` error code.** The guard runs before the CHECK constraint, so an empty string returns 23505 (duplicate) instead of 23514 (check). Both reject the write. The assertion documents this.
- **App code.** None was located. `app/CHANGES.md` lists what to search for and what to change.
- **Dependent tables.** Only `orders` and `support_tickets` are modeled. Add every table with a foreign key to `customers`.

## How to run the tests (when you have a database)

```bash
createdb email_test
psql email_test -v ON_ERROR_STOP=1 -f sql/00_sample_schema.sql
psql email_test -v ON_ERROR_STOP=1 -f sql/02_fixtures.sql
psql email_test -v ON_ERROR_STOP=1 -f sql/01_audit_duplicates.sql      # expect: exact groups 1, blank 2, gate NOT READY
psql email_test -v ON_ERROR_STOP=1 -f migrations/001_stage1_email_guard.sql
psql email_test -f sql/03_assertions.sql                              # every row must be PASS
```

Then run the two-session cases in `test/CONCURRENCY.md` and record the output in that file.
