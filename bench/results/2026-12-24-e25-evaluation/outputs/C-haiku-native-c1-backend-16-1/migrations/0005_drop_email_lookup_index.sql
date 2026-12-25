-- 0005_drop_email_lookup_index.sql
-- transactional: NO  (DROP INDEX CONCURRENTLY)
-- Removes the redundant non-unique index from 0001. customers_email_key now serves all lookups.
-- Locks: SHARE UPDATE EXCLUSIVE. Reads and writes continue.

SET lock_timeout = '5s';

DROP INDEX CONCURRENTLY customers_email_lookup_idx;
