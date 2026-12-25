# Customer email uniqueness: migration package

**Read this first.** This session had no shell, so nothing was executed. No database was started, no SQL ran, and the test harness has not been run. Everything was written and checked by reading only. See "Not verified" below.

## What I could and could not inspect
- **Database engine:** not found. The folder was empty. `work\native` holds only Claude skill definitions. I assumed **PostgreSQL 13+**.
- **Customer schema:** not found. `schema/sample_schema.sql` is an assumed schema. Replace it with yours.
- **Migration conventions:** none found. I used numbered plain-SQL files, each declaring whether it is transactional.
- **Customer creation and email update paths:** no application code was available, so I could not inspect them. `app/CHANGES.md` lists what to review and the search patterns to run.

## Decisions I made (change any of these)
1. **Global** uniqueness, not per account. (`CLEANUP_PLAN.md` D1)
2. Soft-deleted rows **count** toward uniqueness. (D2)
3. **Case-sensitive**, exact match. No lowercasing. Case variants are reported, not merged. (D3)
4. **No trimming.** Leading and trailing spaces are part of the value. (D4)
5. `''` counts as a value and conflicts with other `''`. (D5)
6. NULL never conflicts. (D6)

If you answer D1 and D2 differently, the migration changes (partial or composite index). If you answer D3 or D4 with "normalize", that is a separate decision with its own merge risks.

## Files
| Path | Purpose |
|---|---|
| `ROLLOUT.md` | Locks, downtime, deployment order, failure recovery, rollback limits, verification. |
| `CLEANUP_PLAN.md` | Decisions to make, conflict classes, resolution options, ownership implications, approval process. |
| `audit/duplicate_audit.sql` | **Read-only** audit (runs in a READ ONLY transaction). Conflict groups with dependent counts, plus informational variant groups. |
| `migrations/0001_email_lookup_index.sql` | Non-transactional. Lookup index for the guard. |
| `migrations/0002_email_guard.sql` | Transactional. Guard trigger and `customer_email_changes` log. Refuses new duplicates from now on. |
| `migrations/0003_email_unique_index.sql` | Non-transactional. `CREATE UNIQUE INDEX CONCURRENTLY`. Requires an empty audit. |
| `migrations/0004_email_unique_constraint.sql` | Transactional. Attaches the constraint, drops the guard. |
| `migrations/0005_drop_email_lookup_index.sql` | Non-transactional. Removes the redundant index. |
| `cleanup/resolution_template.sql` | Per-batch template. Stale-plan guard, dependent counts, audit log, **dry run by default**. |
| `app/CHANGES.md` | Required error handling, checklist of paths to review, things not to do. |
| `schema/sample_schema.sql`, `schema/reset.sql` | Assumed schema for the test database only. |
| `tests/fixtures.sql` | Representative duplicates, case and whitespace variants, blanks, NULLs, soft-deleted rows, dependents. |
| `tests/simulated_cleanup.sql` | Test-only stand-in for approved resolutions. |
| `tests/run_tests.py` | Test driver. Refuses to run unless the database name ends in `_test`. |

## Expected results of the audit on the fixtures
- Exact conflict groups: **3**. `dup@example.com` (2 accounts), `''` (2 accounts), `old@example.com` (1 soft-deleted, 1 live).
- Informational variant groups: **2**. `ana@example.com` (`Ana@`/`ana@`), `bob@example.com` (` bob@`/`bob@`).
- NULLs: not a conflict.

## Expected results of the test run (not yet observed)
The run should show `ALL CHECKS PASSED`. Each check is labeled PASS or FAIL. Check it yourself: the run has not happened.

## How to run the tests (on a disposable database only)
```
createdb loadout_email_test
pip install "psycopg[binary]"
python tests/run_tests.py "postgresql://USER:PASS@localhost:5432/loadout_email_test"
```
Requires `psql` on PATH. The script drops and recreates the `public` schema of the `_test` database.

## Not verified
- Nothing ran. The SQL has been checked by reading only, including the PL/pgSQL trigger, the `RAISE ... CONSTRAINT` diagnostic, and the `ADD CONSTRAINT ... USING INDEX` precondition.
- Concurrency under a live `CREATE INDEX CONCURRENTLY` build.
- Real data volume, build time, and lock wait behavior.
- Your application code paths.
- Replication roles that bypass triggers.

## What I did not do
- Did not read, modify, merge, delete, or overwrite any customer data.
- Did not apply anything to any database.
- Did not normalize emails.
