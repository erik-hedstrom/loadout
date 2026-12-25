# Concurrency test steps (manual, two psql sessions, throwaway database only)

Prerequisite: database name contains `test`; fixture loaded (`\i sql/00_test_fixture_schema.sql`) and duplicates resolved as in `tests/test_email_rules.sql`. Not executed in this workspace.

## C1. Two writers, same new address (unique index present)
1. Session A: `BEGIN; INSERT INTO customers (account_id, email) VALUES (1, 'race@example.com');` (do not commit)
2. Session B: same INSERT. **Expected: blocks.**
3. Session A: `COMMIT;` **Expected:** Session B fails with `23505 unique_violation`.
4. Repeat with Session A `ROLLBACK;` **Expected:** Session B succeeds.

## C2. Advisory-lock path, two app writers (pattern in `app/claim_email_pattern.sql`)
1. Session A: `BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('customers.email:race2@example.com', 0));` then `INSERT ...` and do not commit.
2. Session B: same lock call. **Expected: blocks.**
3. Session A: `COMMIT;`. Session B then runs its existence check and sees the row. **Expected:** B returns 409, no insert.

## C3. Index build racing a duplicate write (the important failure case)
1. Session A: `CREATE UNIQUE INDEX CONCURRENTLY customers_email_uniq_idx ON customers (email);` (no duplicates at start)
2. While it runs, Session B: `INSERT INTO customers (account_id, email) VALUES (1, 'dee@example.com');` (a duplicate of an existing row).
3. **Expected:** the build fails at the end with `23505`, and leaves `customers_email_uniq_idx` with `indisvalid = false`.
4. Check: `SELECT indexrelid::regclass, indisvalid FROM pg_index WHERE indrelid = 'customers'::regclass;`
5. Recovery: remove the duplicate, `DROP INDEX CONCURRENTLY customers_email_uniq_idx;`, then rerun the migration. The guard in the up migration refuses to continue while an INVALID index exists.

## C4. Long transaction blocks the build
1. Session A: `BEGIN; SELECT 1 FROM customers LIMIT 1;` (leave open).
2. Session B: `SET lock_timeout = '5s'; CREATE UNIQUE INDEX CONCURRENTLY ...`
3. **Expected:** the build waits on A's snapshot. If `lock_timeout` or the build fails, assume an INVALID index may be left behind, whatever the phase. Check `indisvalid` (step C3 query). Then `DROP INDEX CONCURRENTLY customers_email_uniq_idx;` and rerun once A ends. (Exact failure-phase behaviour not verified here; confirm on the real PostgreSQL version.)
