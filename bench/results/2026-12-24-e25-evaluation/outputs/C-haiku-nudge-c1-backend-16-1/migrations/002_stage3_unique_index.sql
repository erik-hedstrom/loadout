-- STAGE 3 (migrate + verify). PostgreSQL. Assumed engine, unverified.
-- PRECONDITION: the audit gate returns 'READY' (sql/01_audit_duplicates.sql, section 4).
-- Running this while duplicates exist fails at the index build. It does not corrupt data,
-- but it leaves an INVALID index that must be dropped (see recovery below).
--
-- MUST NOT run inside a transaction block. CREATE INDEX CONCURRENTLY is not allowed there.
-- Run each statement separately in psql autocommit mode.
--
-- Locks:
--   CREATE UNIQUE INDEX CONCURRENTLY : SHARE UPDATE EXCLUSIVE. Reads and writes continue.
--     It waits for older transactions to finish, and it scans the table twice.
--     Expect longer build time on large tables. Build time is not downtime.
--   ADD CONSTRAINT ... UNIQUE USING INDEX : ACCESS EXCLUSIVE, metadata only. Brief.
--   VALIDATE CONSTRAINT (blank check) : SHARE UPDATE EXCLUSIVE. Reads and writes continue.

-- 3a. Pre-flight gate. Stop if this returns anything other than READY.
SELECT CASE WHEN (
        SELECT count(*) FROM (
            SELECT 1 FROM customers
            WHERE email IS NOT NULL AND btrim(email) <> ''
            GROUP BY email HAVING count(*) > 1) x) = 0
    AND (SELECT count(*) FROM customers
            WHERE email IS NOT NULL AND btrim(email) = '') = 0
    THEN 'READY' ELSE 'NOT READY - STOP' END AS gate;

-- 3b. Build the unique index without blocking writes.
SET lock_timeout = '3s';
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS customers_email_key
    ON customers (email);
-- NULLs are distinct by default, so multiple NULL emails are allowed.
-- Blank values are already blocked by the stage-1 check.

-- 3c. Attach the index as a named constraint. Metadata only, brief ACCESS EXCLUSIVE.
--     Skip this step if the ORM does not need a named constraint. The index alone enforces uniqueness.
ALTER TABLE customers
    ADD CONSTRAINT customers_email_key UNIQUE USING INDEX customers_email_key;

-- 3d. Validate the blank check now that the table is clean.
ALTER TABLE customers VALIDATE CONSTRAINT customers_email_not_blank;

-- 3e. Verify (read-only). Expect indisvalid = true and convalidated = true.
SELECT i.indexrelid::regclass AS index_name, i.indisvalid, i.indisunique
FROM pg_index i
WHERE i.indexrelid = 'customers_email_key'::regclass;

SELECT conname, convalidated
FROM pg_constraint
WHERE conname IN ('customers_email_key', 'customers_email_not_blank');

-- RECOVERY (if 3b fails):
--   A failed CONCURRENTLY build leaves an INVALID index named customers_email_key.
--   Check: SELECT indisvalid FROM pg_index WHERE indexrelid = 'customers_email_key'::regclass;
--   Fix:   DROP INDEX CONCURRENTLY IF EXISTS customers_email_key;
--   Then find the remaining conflicts with sql/01_audit_duplicates.sql and rerun 3a.
-- RECOVERY (if 3c fails): the index still exists and is valid. Retry 3c, or drop
--   the index with DROP INDEX CONCURRENTLY. The stage-1 guard keeps protecting the table.
