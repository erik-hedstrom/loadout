-- READ-ONLY, INFORMATIONAL. Addresses that would conflict ONLY under a normalized rule
-- (lower/trim). Nothing here is merged by the proposed migration. Use it to decide whether
-- a normalized rule is wanted, and what it would merge.

BEGIN READ ONLY;

SELECT lower(btrim(email)) AS normalized,
       count(DISTINCT email) AS distinct_raw_values,
       array_agg(DISTINCT email ORDER BY email) AS raw_values,
       array_agg(id ORDER BY id) AS customer_ids
FROM customers
WHERE email IS NOT NULL
GROUP BY lower(btrim(email))
HAVING count(DISTINCT email) > 1
ORDER BY normalized;

COMMIT;
