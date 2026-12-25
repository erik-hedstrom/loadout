-- READ-ONLY audit. Dependent records for every conflicting group.

BEGIN READ ONLY;

-- A. Discover every foreign key that references customers (run on the REAL schema first).
--    Catches tables this repo's assumed schema may not show. Application-level references
--    without a foreign key will NOT appear here and must be found by code search.
SELECT c.conrelid::regclass AS referencing_table,
       a.attname            AS referencing_column,
       c.conname            AS constraint_name,
       c.confdeltype        AS on_delete   -- a=no action, c=cascade, n=set null, r=restrict
FROM pg_constraint c
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
WHERE c.contype = 'f' AND c.confrelid = 'customers'::regclass
ORDER BY 1, 2;

-- B. Per-customer dependents for conflicting groups (sample tables; extend to A's output).
WITH dup AS (
  SELECT email FROM customers
  WHERE email IS NOT NULL
  GROUP BY email HAVING count(*) > 1
)
SELECT c.email,
       c.id          AS customer_id,
       c.account_id,
       c.created_at,
       (SELECT count(*) FROM orders o          WHERE o.customer_id = c.id) AS orders,
       (SELECT count(*) FROM support_tickets t WHERE t.customer_id = c.id) AS tickets
FROM customers c
JOIN dup ON dup.email = c.email
ORDER BY c.email, c.created_at, c.id;

COMMIT;
