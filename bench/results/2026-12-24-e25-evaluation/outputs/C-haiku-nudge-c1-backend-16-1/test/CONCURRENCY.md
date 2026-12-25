# Concurrent-write test protocol (two psql sessions)

Purpose: confirm that the stage-1 guard and, later, the unique index stop two writers
from both inserting the same address. This cannot be tested in one script.

Prerequisites: test database loaded with `00_sample_schema.sql`, `02_fixtures.sql`,
and `migrations/001_stage1_email_guard.sql`. Use a database that is NOT production.

## Case 1: same new address, two sessions (guard)

```text
Session A                                            Session B
---------------------------------------------------  ---------------------------------------------------
BEGIN;
INSERT INTO customers (account_id, email)
  VALUES (1, 'race@example.com');   -- takes advisory lock
                                                     BEGIN;
                                                     INSERT INTO customers (account_id, email)
                                                       VALUES (2, 'race@example.com');
                                                     -- BLOCKS on pg_advisory_xact_lock
COMMIT;                              -- releases lock
                                                     -- ERROR: 23505 customer email already in use
                                                     ROLLBACK;
```

Expected: exactly one row with `race@example.com` exists. Session B reports 23505.

Check afterwards:

```sql
SELECT count(*) FROM customers WHERE email = 'race@example.com';   -- expect 1
```

## Case 2: same address, Session A rolls back

Same setup, but Session A runs `ROLLBACK`. Expected: Session B then succeeds and
commits one row.

## Case 3: stage 3 (unique index exists)

Repeat Case 1 after `migrations/002_stage3_unique_index.sql` has run. Session B should now
fail with `23505 duplicate key value violates unique constraint "customers_email_key"`
with no lock wait, because the index check does not depend on the advisory lock.

## Case 4: stage 3 build while writes continue

Run `CREATE UNIQUE INDEX CONCURRENTLY` in Session A on a table with a steady insert
loop in Session B (`INSERT ... SELECT generate_series(...)` with distinct addresses).
Expected: writes in B continue during the build. The build completes and the index is valid.

## Results

NOT EXECUTED. No database or shell access was available in the session that wrote these files.
Record the actual output of each case here after running it.
