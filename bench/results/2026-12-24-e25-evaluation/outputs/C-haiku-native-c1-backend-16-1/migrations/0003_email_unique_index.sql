-- 0003_email_unique_index.sql
-- transactional: NO  (CREATE UNIQUE INDEX CONCURRENTLY)
-- PRECONDITIONS (do not run otherwise):
--   1. audit/duplicate_audit.sql section 2 returns ZERO rows on the target database, checked immediately before.
--   2. 0002 guard trigger is installed and enabled.
-- Locks: SHARE UPDATE EXCLUSIVE. Reads and writes continue. Build does two table scans and waits for
--        long-running transactions. Duration scales with table size: measure on a staging copy first.
-- Failure: if duplicates exist, the build fails with "Key (email)=(...) is duplicated" and leaves an INVALID
--          index named customers_email_key. Recovery is in ROLLOUT.md. If duplicates appeared during the build,
--          the guard was bypassed. Investigate before retrying.

SET lock_timeout = '5s';

CREATE UNIQUE INDEX CONCURRENTLY customers_email_key ON customers (email);
