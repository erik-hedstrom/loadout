-- READ-ONLY gate. Run before and after the cleanup, and after the index build.
-- Expected before index creation: exact_duplicate_groups = 0.
-- Expected after index creation: index row present with indisvalid = true.

BEGIN READ ONLY;

SELECT count(*) AS exact_duplicate_groups
FROM (
  SELECT email FROM customers
  WHERE email IS NOT NULL
  GROUP BY email HAVING count(*) > 1
) g;

SELECT c.relname AS index_name,
       i.indisunique,
       i.indisvalid,
       i.indisready,
       i.indislive
FROM pg_index i
JOIN pg_class c ON c.oid = i.indexrelid
WHERE i.indrelid = 'customers'::regclass
  AND c.relname LIKE 'customers_email%';

COMMIT;
