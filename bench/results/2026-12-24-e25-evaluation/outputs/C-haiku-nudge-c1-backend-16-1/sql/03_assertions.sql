-- ASSERTIONS for the isolated test database. Expected order:
--   00_sample_schema.sql -> 02_fixtures.sql -> 01_audit_duplicates.sql (audit checks)
--   -> migrations/001_stage1_email_guard.sql -> THIS FILE.
-- Everything runs in one transaction and is rolled back at the end.
-- Each row shows PASS or FAIL. Any FAIL means the guard does not match the rule.

BEGIN;

-- Helper: runs a statement and compares its SQLSTATE with the expected one.
-- '00000' means the statement must succeed.
CREATE OR REPLACE FUNCTION pg_temp.expect_state(stmt text, expected text)
RETURNS text
LANGUAGE plpgsql
AS $$
BEGIN
    EXECUTE stmt;
    IF expected = '00000' THEN
        RETURN 'PASS';
    END IF;
    RETURN 'FAIL: no error, expected ' || expected;
EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = expected THEN
        RETURN 'PASS';
    END IF;
    RETURN 'FAIL: expected ' || expected || ', got ' || SQLSTATE || ' ' || SQLERRM;
END;
$$;

-- A. Audit expectations on the fixtures (pre-cleanup).
SELECT 'audit: exact conflict groups = 1' AS test,
       CASE WHEN (SELECT count(*) FROM (SELECT 1 FROM customers
                  WHERE email IS NOT NULL AND btrim(email) <> ''
                  GROUP BY email HAVING count(*) > 1) x) = 1
            THEN 'PASS' ELSE 'FAIL' END AS result;

SELECT 'audit: blank rows = 2 (ids 9 and 10)' AS test,
       CASE WHEN (SELECT count(*) FROM customers
                  WHERE email IS NOT NULL AND btrim(email) = '') = 2
            THEN 'PASS' ELSE 'FAIL' END AS result;

SELECT 'audit: case/whitespace variant groups = 2 (bob, carl)' AS test,
       CASE WHEN (SELECT count(*) FROM (
                    SELECT 1 FROM customers
                    WHERE email IS NOT NULL AND btrim(email) <> ''
                    GROUP BY btrim(lower(email))
                    HAVING count(DISTINCT email) > 1) x) = 2
            THEN 'PASS' ELSE 'FAIL' END AS result;

SELECT 'gate: NOT READY before cleanup' AS test,
       CASE WHEN (SELECT count(*) FROM customers WHERE email = 'ann@example.com') = 2
             AND (SELECT count(*) FROM customers WHERE email IS NOT NULL AND btrim(email) = '') > 0
            THEN 'PASS' ELSE 'FAIL' END AS result;

-- B. Guard behaviour on INSERT.
SELECT 'insert: exact duplicate across accounts is rejected (23505)' AS test,
       pg_temp.expect_state(
         $s$INSERT INTO customers (account_id, email) VALUES (3, 'ann@example.com')$s$,
         '23505') AS result;

SELECT 'insert: case variant of existing address is allowed (exact rule)' AS test,
       pg_temp.expect_state(
         $s$INSERT INTO customers (account_id, email) VALUES (3, 'BOB@example.com')$s$,
         '00000') AS result;

SELECT 'insert: exact match of case variant row 3 is rejected (23505)' AS test,
       pg_temp.expect_state(
         $s$INSERT INTO customers (account_id, email) VALUES (3, 'Bob@Example.com')$s$,
         '23505') AS result;

SELECT 'insert: NULL email is allowed, multiple NULLs ok' AS test,
       pg_temp.expect_state(
         $s$INSERT INTO customers (account_id, email) VALUES (3, NULL)$s$,
         '00000') AS result;

SELECT 'insert: single-space blank is rejected by check (23514)' AS test,
       pg_temp.expect_state(
         $s$INSERT INTO customers (account_id, email) VALUES (3, ' ')$s$,
         '23514') AS result;

-- Note: '' is caught by the guard first (23505), because BEFORE triggers run before CHECK.
SELECT 'insert: empty string collides with existing blank (23505, guard runs first)' AS test,
       pg_temp.expect_state(
         $s$INSERT INTO customers (account_id, email) VALUES (3, '')$s$,
         '23505') AS result;

-- C. Guard behaviour on UPDATE.
SELECT 'update: touching an existing duplicate without changing email is allowed' AS test,
       pg_temp.expect_state(
         $s$UPDATE customers SET updated_at = now() WHERE id = 2$s$,
         '00000') AS result;

SELECT 'update: no-op email assignment on a duplicate row is allowed' AS test,
       pg_temp.expect_state(
         $s$UPDATE customers SET email = email WHERE id = 1$s$,
         '00000') AS result;

SELECT 'update: moving a row onto an existing address is rejected (23505)' AS test,
       pg_temp.expect_state(
         $s$UPDATE customers SET email = 'ann@example.com' WHERE id = 11$s$,
         '23505') AS result;

SELECT 'update: a duplicate row can move to a free address (cleanup path)' AS test,
       pg_temp.expect_state(
         $s$UPDATE customers SET email = 'ann.2@example.com' WHERE id = 2$s$,
         '00000') AS result;

SELECT 'update: blank value update is rejected by check (23514)' AS test,
       pg_temp.expect_state(
         $s$UPDATE customers SET email = '  ' WHERE id = 11$s$,
         '23514') AS result;

-- D. Dependent records are untouched by the guard.
SELECT 'dependents: orders and tickets unchanged (orders=4, tickets=1)' AS test,
       CASE WHEN (SELECT count(*) FROM orders) = 4
             AND (SELECT count(*) FROM support_tickets) = 1
            THEN 'PASS' ELSE 'FAIL' END AS result;

ROLLBACK;
