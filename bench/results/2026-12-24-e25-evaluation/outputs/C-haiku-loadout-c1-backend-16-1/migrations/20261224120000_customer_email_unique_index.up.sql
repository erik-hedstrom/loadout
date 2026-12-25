-- Migration: unique index on customers.email (stage 2 of the rollout; see README.md)
--
-- Rule enforced: exact byte-for-byte match, global across the table.
--   * no lower()/btrim(): 'Ben@x.com' and 'ben@x.com' are distinct; ' a@x.com' and 'a@x.com' are distinct
--   * NULL is allowed in multiple rows (default unique-index behaviour)
--   * '' (empty string) is NOT treated as NULL: two blank rows conflict
--
-- NON-TRANSACTIONAL: CREATE INDEX CONCURRENTLY cannot run inside BEGIN/COMMIT.
-- Run with autocommit (plain `psql -f`, NOT `psql -1`), and disable any migration-tool
-- wrapper transaction for this file. Unknown tool: confirm before running.
--
-- Precondition: audit/01_duplicate_groups.sql returns zero rows. The DO block below enforces it.

SET lock_timeout = '5s';        -- fail fast instead of queueing behind long transactions
SET statement_timeout = 0;      -- index build may legitimately run for a long time

-- Guard 1: refuse to run if exact duplicates exist (the index build would fail anyway,
-- but this gives a clear message and leaves no INVALID index behind).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM customers
    WHERE email IS NOT NULL
    GROUP BY email
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'customer email duplicates exist; resolve per cleanup/PLAN.md before this migration';
  END IF;
END $$;

-- Guard 2: refuse to continue over an INVALID leftover from a failed earlier attempt.
-- Recovery is manual by design: DROP INDEX CONCURRENTLY customers_email_uniq_idx; then rerun.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    WHERE c.relname = 'customers_email_uniq_idx' AND NOT i.indisvalid
  ) THEN
    RAISE EXCEPTION 'INVALID index customers_email_uniq_idx exists; drop it with DROP INDEX CONCURRENTLY and rerun';
  END IF;
END $$;

-- The main step. Takes SHARE UPDATE EXCLUSIVE on customers: reads and writes continue.
-- If a conflicting write lands during the build, the build fails and leaves an INVALID index
-- (guard 2 above then catches it on rerun).
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS customers_email_uniq_idx
  ON customers (email);

-- Verify: the index must exist and be valid, or this run is a failure.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    WHERE c.relname = 'customers_email_uniq_idx' AND i.indisvalid AND i.indisunique
  ) THEN
    RAISE EXCEPTION 'customers_email_uniq_idx is missing or INVALID after build';
  END IF;
END $$;
