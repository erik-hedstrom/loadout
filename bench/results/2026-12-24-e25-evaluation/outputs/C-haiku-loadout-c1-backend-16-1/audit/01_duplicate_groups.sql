-- READ-ONLY audit. Runs in a read-only transaction; safe against production replicas or primaries.
-- Run: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f audit/01_duplicate_groups.sql

BEGIN READ ONLY;

-- A. Conflicting groups under the PROPOSED rule (global, exact match, NULL excluded).
--    Blank '' groups appear here too, flagged is_blank = true.
SELECT email,
       email = '' AS is_blank,
       count(*)   AS row_count,
       array_agg(id         ORDER BY created_at, id) AS customer_ids,
       array_agg(account_id ORDER BY created_at, id) AS account_ids
FROM customers
WHERE email IS NOT NULL
GROUP BY email
HAVING count(*) > 1
ORDER BY row_count DESC, email;

-- B. Same check under the ALTERNATIVE scoped rule (account_id, email).
--    Shows how many groups exist only because uniqueness is global.
SELECT account_id, email, count(*) AS row_count, array_agg(id ORDER BY id) AS customer_ids
FROM customers
WHERE email IS NOT NULL
GROUP BY account_id, email
HAVING count(*) > 1
ORDER BY account_id, email;

-- C. Size of the problem: NULL and blank counts (NULLs are allowed; blanks are a decision).
SELECT count(*) FILTER (WHERE email IS NULL) AS null_emails,
       count(*) FILTER (WHERE email = '')    AS blank_emails,
       count(*) FILTER (WHERE email <> btrim(email)) AS padded_emails,
       count(*)                                AS total_customers
FROM customers;

COMMIT;
