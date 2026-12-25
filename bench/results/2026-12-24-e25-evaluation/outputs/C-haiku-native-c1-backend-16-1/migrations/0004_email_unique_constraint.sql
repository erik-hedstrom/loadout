-- 0004_email_unique_constraint.sql
-- transactional: YES
-- PRECONDITION: 0003 completed and the index is valid (see ROLLOUT.md verification query).
-- Locks: ACCESS EXCLUSIVE on customers, held only for the metadata change. This blocks reads and writes
--        briefly. lock_timeout makes the statement fail fast instead of queueing behind traffic. Retry
--        off-peak if it times out.
-- Result: customers_email_key becomes a named UNIQUE constraint. The guard trigger is dropped because the
--         constraint now enforces the rule.

BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE customers
  ADD CONSTRAINT customers_email_key UNIQUE USING INDEX customers_email_key;

DROP TRIGGER customers_email_guard ON customers;
DROP FUNCTION customers_email_guard();

COMMIT;
