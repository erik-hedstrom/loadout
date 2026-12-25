-- Rollback for 20261224120000_customer_email_unique_index.up.sql
--
-- Removes only the uniqueness guard. Does NOT touch any customer rows, so it is always safe
-- to run data-wise. Non-transactional for the same reason as the up migration.
-- Trade-off: while the index is absent, duplicates can be written again.

SET lock_timeout = '5s';

DROP INDEX CONCURRENTLY IF EXISTS customers_email_uniq_idx;
