-- STAGE 1 (expand). PostgreSQL. Assumed engine, unverified.
-- Purpose: stop NEW duplicate or blank emails while existing duplicates are cleaned up.
-- Does NOT touch existing rows, so it does not fail on current duplicates.
--
-- Locks taken:
--   ADD CONSTRAINT ... NOT VALID : ACCESS EXCLUSIVE, metadata only (no table scan). Brief.
--   CREATE TRIGGER               : SHARE ROW EXCLUSIVE. Blocks writes briefly, reads continue.
-- Both are fast. lock_timeout stops this migration from queuing behind long transactions
-- and then blocking everyone else.
--
-- Run with psql in autocommit mode, or in a transaction. This file is safe either way.
-- Idempotent: re-running is a no-op.

SET lock_timeout = '3s';
SET statement_timeout = '30s';

BEGIN;

-- Blank check. NOT VALID means existing rows are not checked yet.
-- New and updated rows ARE checked immediately.
-- "Blank" = empty or whitespace-only. Leading/trailing spaces on non-blank values are
-- NOT rejected here and NOT rewritten here. That would be a normalization decision.
ALTER TABLE customers
    DROP CONSTRAINT IF EXISTS customers_email_not_blank;
ALTER TABLE customers
    ADD CONSTRAINT customers_email_not_blank
    CHECK (email IS NULL OR btrim(email) <> '') NOT VALID;

-- Guard function. Mirrors the EXACT rule that the stage-3 unique index will enforce.
-- Serializes concurrent writers with the same email using a transaction-scoped advisory
-- lock. Under READ COMMITTED, the existence check runs after the lock is granted, so it
-- sees rows committed by the writer that held the lock.
CREATE OR REPLACE FUNCTION customers_email_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.email IS NULL THEN
        RETURN NEW;
    END IF;

    -- UPDATE that leaves the address unchanged never blocks. This lets the cleanup
    -- touch existing duplicate rows without being blocked by them.
    IF TG_OP = 'UPDATE' AND NEW.email IS NOT DISTINCT FROM OLD.email THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('customers.email:' || NEW.email, 0));

    IF EXISTS (
        SELECT 1
        FROM customers c
        WHERE c.email = NEW.email
          AND c.id <> NEW.id
    ) THEN
        RAISE EXCEPTION 'customer email already in use'
            USING ERRCODE = 'unique_violation',
                  CONSTRAINT = 'customers_email_key';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS customers_email_guard ON customers;
CREATE TRIGGER customers_email_guard
    BEFORE INSERT OR UPDATE OF email ON customers
    FOR EACH ROW
    EXECUTE FUNCTION customers_email_guard();

COMMIT;

-- Verification (read-only). Expect: check exists, trigger exists, and
-- NOT VALID shows convalidated = false.
SELECT conname, convalidated FROM pg_constraint WHERE conname = 'customers_email_not_blank';
SELECT tgname, tgenabled FROM pg_trigger WHERE tgname = 'customers_email_guard';
