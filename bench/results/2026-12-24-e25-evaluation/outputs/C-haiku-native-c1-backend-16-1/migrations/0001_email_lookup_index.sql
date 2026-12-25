-- 0001_email_lookup_index.sql
-- transactional: NO  (CREATE INDEX CONCURRENTLY cannot run inside a transaction block;
--                     your migration tool must be told this file is non-transactional)
-- Locks: SHARE UPDATE EXCLUSIVE on customers. Reads and writes continue.
-- Waits for long-running transactions to finish before completing.
-- Purpose: index so the guard trigger (0002) does not sequential-scan on every write.
-- Recovery: if this fails, it can leave an INVALID index. See ROLLOUT.md, "Recovery".
-- Rollback: DROP INDEX CONCURRENTLY customers_email_lookup_idx;

SET lock_timeout = '5s';

-- No IF NOT EXISTS on purpose: a leftover INVALID index must fail loudly, not be silently skipped.
CREATE INDEX CONCURRENTLY customers_email_lookup_idx ON customers (email);
