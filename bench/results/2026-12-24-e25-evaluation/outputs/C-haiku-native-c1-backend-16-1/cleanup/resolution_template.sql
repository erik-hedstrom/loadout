-- CLEANUP TEMPLATE. Do NOT run as-is.
-- Use only after the owner has signed off on the group in CLEANUP_PLAN.md and recorded the approval_ref.
-- Each run covers ONE approved batch, with a stale-plan guard and an audit log.
-- Ships as a DRY RUN: the last line is ROLLBACK. Change it to COMMIT only after a reviewed dry run.
-- Usage: psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f cleanup/resolution_template.sql

\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

-- Replace every placeholder row with the approved values. The placeholder row MUST be replaced,
-- or the stale-plan guard below aborts the batch.
CREATE TEMP TABLE planned (
  customer_id  bigint PRIMARY KEY,
  old_email    text NOT NULL,   -- value the plan was written against
  new_email    text NULL,       -- NULL is allowed only if the approved resolution says so
  approval_ref text NOT NULL    -- ticket or sign-off ID from CLEANUP_PLAN.md
) ON COMMIT DROP;

INSERT INTO planned (customer_id, old_email, new_email, approval_ref) VALUES
  (0, 'REPLACE-ME', NULL, 'REPLACE-ME');

-- Stale-plan guard: abort if any planned row no longer has the expected email.
DO $$
DECLARE stale_count integer;
BEGIN
  SELECT count(*) INTO stale_count
  FROM planned p
  LEFT JOIN customers c ON c.id = p.customer_id
  WHERE c.id IS NULL OR c.email IS DISTINCT FROM p.old_email;
  IF stale_count > 0 THEN
    RAISE EXCEPTION 'stale or placeholder plan: % rows do not match', stale_count;
  END IF;
END $$;

-- Dependent-record check: print what this batch touches, so the reviewer can see it before COMMIT.
SELECT p.customer_id, p.old_email, p.new_email,
       (SELECT count(*) FROM orders o             WHERE o.customer_id = p.customer_id) AS orders,
       (SELECT count(*) FROM support_tickets t    WHERE t.customer_id = p.customer_id) AS tickets,
       (SELECT count(*) FROM customer_identities i WHERE i.customer_id = p.customer_id) AS identities
FROM planned p;

-- Audit log first, so every change can be reversed from the log.
INSERT INTO customer_email_changes (customer_id, old_email, new_email, approval_ref)
SELECT customer_id, old_email, new_email, approval_ref FROM planned;

-- Apply. Email changes go through the guard trigger, so a collision with an existing address fails the batch.
UPDATE customers c
SET email = p.new_email
FROM planned p
WHERE c.id = p.customer_id;

-- Dry run. Replace with COMMIT only after the reviewer has checked the output above.
ROLLBACK;
