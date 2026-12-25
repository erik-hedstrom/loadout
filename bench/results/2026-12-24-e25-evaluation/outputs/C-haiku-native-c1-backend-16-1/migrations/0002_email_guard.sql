-- 0002_email_guard.sql
-- transactional: YES
-- Purpose: refuse new duplicate customer emails while cleanup runs and before the unique index exists.
--   * Covers every INSERT and every UPDATE of email, from any client, as long as it goes through this table.
--   * Requires READ COMMITTED (the default). Under REPEATABLE READ the existence check uses an old snapshot.
--   * Does NOT cover session_replication_role = replica, which skips user triggers (for example some
--     logical-replication or bulk-load tooling). Check for those before relying on this guard.
-- Locks: CREATE TRIGGER takes SHARE ROW EXCLUSIVE briefly. It waits for in-flight writers and blocks
--        new writes for milliseconds. Reads are not blocked.
-- Rollback: see ROLLOUT.md. Dropping the trigger is safe; it removes no data.

BEGIN;
SET LOCAL lock_timeout = '3s';

-- Audit trail for every email change made by cleanup. Rows are never deleted by the cleanup process.
CREATE TABLE customer_email_changes (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id  bigint NOT NULL REFERENCES customers(id),
  old_email    text NULL,
  new_email    text NULL,
  approval_ref text NOT NULL,
  changed_at   timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION customers_email_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- NULL means "no email". Multiple NULLs are never a conflict.
  IF NEW.email IS NULL THEN
    RETURN NEW;
  END IF;
  -- Unchanged email on UPDATE: nothing to check.
  IF TG_OP = 'UPDATE' AND NEW.email = OLD.email THEN
    RETURN NEW;
  END IF;
  -- Serialize concurrent writers of the same exact address. Without this, two inserts
  -- could both pass the EXISTS check before either commits.
  PERFORM pg_advisory_xact_lock(hashtextextended('customers.email:' || NEW.email, 0));
  IF EXISTS (SELECT 1 FROM customers c
             WHERE c.email = NEW.email
               AND c.id IS DISTINCT FROM NEW.id) THEN
    RAISE EXCEPTION 'customer email already in use'
      USING ERRCODE = 'unique_violation',
            CONSTRAINT = 'customers_email_key';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER customers_email_guard
  BEFORE INSERT OR UPDATE OF email ON customers
  FOR EACH ROW EXECUTE FUNCTION customers_email_guard();

COMMIT;
