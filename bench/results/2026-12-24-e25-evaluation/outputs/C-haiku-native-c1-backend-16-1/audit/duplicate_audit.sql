-- READ-ONLY duplicate audit for customers.email.
-- Runs inside a READ ONLY transaction, so any accidental write fails.
-- Usage: psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f audit/duplicate_audit.sql > audit_output.txt
--
-- Proposed rule under audit: UNIQUE (email) over ALL rows (including soft-deleted),
--   exact byte-for-byte comparison, NULL = "no email" (never a conflict),
--   blank string '' IS a value and therefore conflicts with other ''.
-- Sections 2-3 are the conflicts under that rule. Section 4 is informational only
-- (it would merge rows if you chose a normalized rule, so it needs a decision first).

BEGIN READ ONLY;
SET LOCAL statement_timeout = '120s';

\echo '== 1. Totals'
SELECT count(*)                                                    AS total_rows,
       count(*) FILTER (WHERE email IS NULL)                       AS null_emails,
       count(*) FILTER (WHERE email IS NOT NULL AND btrim(email) = '') AS blank_emails,
       count(*) FILTER (WHERE deleted_at IS NOT NULL)              AS soft_deleted_rows
FROM customers;

\echo '== 2. CONFLICT GROUPS under the proposed rule (summary)'
SELECT email,
       count(*)                                  AS rows_in_group,
       count(DISTINCT account_id)                AS accounts,
       count(*) FILTER (WHERE deleted_at IS NULL) AS live_rows,
       count(*) FILTER (WHERE deleted_at IS NOT NULL) AS soft_deleted_rows
FROM customers
WHERE email IS NOT NULL
GROUP BY email
HAVING count(*) > 1
ORDER BY rows_in_group DESC, email;

\echo '== 3. CONFLICT GROUPS under the proposed rule (member rows with dependent counts)'
WITH groups AS (
  SELECT email FROM customers WHERE email IS NOT NULL GROUP BY email HAVING count(*) > 1
)
SELECT c.email,
       c.id          AS customer_id,
       c.account_id,
       c.name,
       c.created_at,
       c.deleted_at,
       (SELECT count(*) FROM orders o             WHERE o.customer_id = c.id) AS orders,
       (SELECT count(*) FROM support_tickets t    WHERE t.customer_id = c.id) AS tickets,
       (SELECT count(*) FROM customer_identities i WHERE i.customer_id = c.id) AS identities
FROM customers c
JOIN groups g ON g.email = c.email
ORDER BY c.email, c.created_at, c.id;

\echo '== 4. INFORMATIONAL: case/whitespace variants (NOT conflicts under the exact rule)'
SELECT lower(btrim(email))                 AS normalized,
       count(*)                            AS rows_in_variant_group,
       count(DISTINCT email)               AS distinct_raw_values,
       array_agg(DISTINCT email ORDER BY email) AS raw_values
FROM customers
WHERE email IS NOT NULL
GROUP BY lower(btrim(email))
HAVING count(DISTINCT email) > 1
ORDER BY normalized;

\echo '== 5. INFORMATIONAL: values with leading/trailing whitespace'
SELECT id, account_id, name, '[' || email || ']' AS email_bracketed
FROM customers
WHERE email IS NOT NULL AND email <> btrim(email)
ORDER BY id;

\echo '== 6. INFORMATIONAL: blank or whitespace-only values'
SELECT id, account_id, name, '[' || email || ']' AS email_bracketed
FROM customers
WHERE email IS NOT NULL AND btrim(email) = ''
ORDER BY id;

ROLLBACK;
