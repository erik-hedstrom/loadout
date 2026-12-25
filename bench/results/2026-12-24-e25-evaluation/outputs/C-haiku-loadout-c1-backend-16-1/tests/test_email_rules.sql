-- Rule tests for the proposed email uniqueness (exact match, global, NULLs allowed, '' conflicts).
-- Runs against a THROWAWAY database whose name contains "test". The fixture refuses other names.
-- Run from the repo root:
--   psql "postgresql://.../email_test" -v ON_ERROR_STOP=1 -f tests/test_email_rules.sql
-- Index-creation tests here use plain CREATE INDEX inside a transaction; they do not test
-- CONCURRENTLY. Concurrency behaviour is covered by tests/concurrency_steps.md.

\set ON_ERROR_STOP on
\i sql/00_test_fixture_schema.sql

BEGIN;

-- T1: the fixture's exact duplicates must block a unique index.
DO $$
DECLARE failed boolean := false;
BEGIN
  BEGIN
    CREATE UNIQUE INDEX customers_email_uniq_idx ON customers (email);
  EXCEPTION WHEN unique_violation THEN
    failed := true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'FAIL T1: unique index built over duplicates'; END IF;
  RAISE NOTICE 'PASS T1: duplicates block the unique index';
END $$;

-- Simulate an approved resolution (test data only):
--   group 'ana@example.com' (1,2): repoint 2's dependents to 1, remove 2
--   group ''               (7,8): remove 8
UPDATE orders          SET customer_id = 1 WHERE customer_id = 2;
UPDATE support_tickets SET customer_id = 1 WHERE customer_id = 2;
DELETE FROM customers WHERE id = 2;
DELETE FROM customers WHERE id = 8;

-- T2: with no exact duplicates left, the index must build.
CREATE UNIQUE INDEX customers_email_uniq_idx ON customers (email);
DO $$ BEGIN RAISE NOTICE 'PASS T2: unique index built'; END $$;

-- T3: case variants are distinct under the exact rule (fixture rows 3 and 4 already coexist).
INSERT INTO customers (id, account_id, email) VALUES (900, 1, 'Ana@example.com');
DO $$ BEGIN RAISE NOTICE 'PASS T3: case variant accepted'; END $$;

-- T4: trailing-space variant is distinct under the exact rule (fixture has 'carl@example.com').
INSERT INTO customers (id, account_id, email) VALUES (901, 1, 'carl@example.com ');
DO $$ BEGIN RAISE NOTICE 'PASS T4: whitespace variant accepted'; END $$;

-- T5: multiple NULLs remain allowed (fixture has 5 and 6 already; add two more).
INSERT INTO customers (id, account_id, email) VALUES (902, 1, NULL), (903, 1, NULL);
DO $$ BEGIN RAISE NOTICE 'PASS T5: multiple NULL emails accepted'; END $$;

-- T6: exact duplicate of an existing address must be rejected.
DO $$
DECLARE rejected boolean := false;
BEGIN
  BEGIN
    INSERT INTO customers (id, account_id, email) VALUES (904, 2, 'dee@example.com');
  EXCEPTION WHEN unique_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL T6: duplicate accepted'; END IF;
  RAISE NOTICE 'PASS T6: exact duplicate rejected';
END $$;

-- T7: blank '' conflicts with the existing '' (customer 7).
DO $$
DECLARE rejected boolean := false;
BEGIN
  BEGIN
    INSERT INTO customers (id, account_id, email) VALUES (905, 2, '');
  EXCEPTION WHEN unique_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL T7: blank duplicate accepted'; END IF;
  RAISE NOTICE 'PASS T7: blank duplicate rejected';
END $$;

-- T8: an UPDATE that creates a duplicate must be rejected (not only INSERT).
DO $$
DECLARE rejected boolean := false;
BEGIN
  BEGIN
    UPDATE customers SET email = 'Ben@Example.com' WHERE id = 11;  -- Ben@Example.com is id 3
  EXCEPTION WHEN unique_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL T8: UPDATE to duplicate accepted'; END IF;
  RAISE NOTICE 'PASS T8: UPDATE creating a duplicate rejected';
END $$;

-- T9: the index is valid and unique.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    WHERE c.relname = 'customers_email_uniq_idx' AND i.indisvalid AND i.indisunique
  ) THEN RAISE EXCEPTION 'FAIL T9: index not valid/unique'; END IF;
  RAISE NOTICE 'PASS T9: index valid and unique';
END $$;

ROLLBACK;
