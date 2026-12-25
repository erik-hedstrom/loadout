-- DO NOT RUN AS-IS. Template for ONE approved group (see cleanup/PLAN.md decision table).
-- Usage (after approval, against an approved database):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v cleanup_batch=2026-12-24-ana \
--        -v loser_id=2 -v survivor_id=1 -f cleanup/cleanup_template.sql
-- Ends with ROLLBACK by default. Change to COMMIT only after reviewing the printed checks.

\set ON_ERROR_STOP on
BEGIN;

-- Log table: before-images for every row this batch touches.
CREATE TABLE IF NOT EXISTS customer_email_cleanup_log (
  id           bigserial PRIMARY KEY,
  batch        text  NOT NULL,
  table_name   text  NOT NULL,
  row_key      text  NOT NULL,
  action       text  NOT NULL,
  before_image jsonb NOT NULL,
  logged_at    timestamptz NOT NULL DEFAULT now()
);

-- 1. Record before-images (customers and dependents).
INSERT INTO customer_email_cleanup_log (batch, table_name, row_key, action, before_image)
SELECT :'cleanup_batch', 'customers', id::text, 'before_repoint', to_jsonb(c)
FROM customers c WHERE c.id IN (:loser_id, :survivor_id);

INSERT INTO customer_email_cleanup_log (batch, table_name, row_key, action, before_image)
SELECT :'cleanup_batch', 'orders', id::text, 'before_repoint', to_jsonb(o)
FROM orders o WHERE o.customer_id = :loser_id;

INSERT INTO customer_email_cleanup_log (batch, table_name, row_key, action, before_image)
SELECT :'cleanup_batch', 'support_tickets', id::text, 'before_repoint', to_jsonb(t)
FROM support_tickets t WHERE t.customer_id = :loser_id;
-- Add one block per table from audit/02 section A.

-- 2. Repoint dependents (Option A). Only after approval of the survivor choice.
UPDATE orders          SET customer_id = :survivor_id WHERE customer_id = :loser_id;
UPDATE support_tickets SET customer_id = :survivor_id WHERE customer_id = :loser_id;
-- Add one statement per table from audit/02 section A.

-- 3. Loser row. Pick ONE option from cleanup/PLAN.md. Both need written approval.
--    Option B (overwrites an address; approval required):
-- UPDATE customers SET email = NULL, updated_at = now() WHERE id = :loser_id;

-- 4. Checks. Review before COMMIT.
SELECT 'loser_dependents_remaining' AS check_name,
       (SELECT count(*) FROM orders WHERE customer_id = :loser_id)
     + (SELECT count(*) FROM support_tickets WHERE customer_id = :loser_id) AS value;  -- expect 0

SELECT 'dup_groups_for_this_email' AS check_name, count(*) AS value
FROM (SELECT email FROM customers WHERE email IS NOT NULL
      GROUP BY email HAVING count(*) > 1) g;  -- expect 0 once every group is resolved

ROLLBACK;  -- change to COMMIT only after the checks above are reviewed and expected
