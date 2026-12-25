-- TEST ONLY. Stands in for the approved resolutions in CLEANUP_PLAN.md so the test can prove
-- the post-cleanup state. Never run against real data with this content. Real cleanup uses
-- cleanup/resolution_template.sql, filled from an approved plan.
BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE TEMP TABLE plan (name text PRIMARY KEY, new_email text) ON COMMIT DROP;
INSERT INTO plan (name, new_email) VALUES
  ('dup-b',   'dup-b@example.com'),
  ('blank-a', NULL),
  ('blank-b', NULL),
  ('ana-low', 'ana-2@example.com'),
  ('bob',     'bob-2@example.com'),
  ('old-del', 'old-del@example.com');

INSERT INTO customer_email_changes (customer_id, old_email, new_email, approval_ref)
SELECT c.id, c.email, p.new_email, 'TEST-ONLY'
FROM plan p JOIN customers c ON c.name = p.name;

UPDATE customers c
SET email = p.new_email
FROM plan p
WHERE c.name = p.name;

COMMIT;
