-- READ-ONLY duplicate audit for customers.email.
-- Contains SELECT statements only. Safe to run against production replicas or
-- a read-only role. Requires no locks beyond ACCESS SHARE.
--
-- Rule under audit (proposed, pending your confirmation):
--   * Scope: GLOBAL across all customers, all accounts, including soft-deleted rows.
--   * Comparison: EXACT byte-for-byte text equality. No lower(), no trim().
--   * NULL: allowed, and multiple NULLs never conflict.
--   * Blank (empty or whitespace-only): invalid; reported separately.
--
-- Sections 2 and 3 are informational. They show values that would collide under
-- a normalized rule. They are NOT conflicts under the exact rule. Do not merge
-- or rewrite them without an explicit normalization decision.

-- ---------------------------------------------------------------------------
-- 0. Summary counts
-- ---------------------------------------------------------------------------
SELECT
    count(*)                                             AS total_customers,
    count(*) FILTER (WHERE email IS NULL)                AS null_email,
    count(*) FILTER (WHERE email IS NOT NULL
                       AND btrim(email) = '')            AS blank_email,
    count(DISTINCT email) FILTER (WHERE email IS NOT NULL
                       AND btrim(email) <> '')           AS distinct_nonblank_exact
FROM customers;

-- ---------------------------------------------------------------------------
-- 1. CONFLICTS under the exact rule (these block the unique index)
-- ---------------------------------------------------------------------------
SELECT
    c.email,
    count(*)                                   AS rows_in_group,
    count(DISTINCT c.account_id)               AS distinct_accounts,
    array_agg(c.id ORDER BY c.id)              AS customer_ids,
    array_agg(c.account_id ORDER BY c.id)      AS account_ids
FROM customers c
WHERE c.email IS NOT NULL
  AND btrim(c.email) <> ''
GROUP BY c.email
HAVING count(*) > 1
ORDER BY rows_in_group DESC, c.email;

-- 1b. Dependent records for every conflicting customer
--     (run after 1 to scope the cleanup; the dup set is the same query).
WITH dup AS (
    SELECT email
    FROM customers
    WHERE email IS NOT NULL AND btrim(email) <> ''
    GROUP BY email
    HAVING count(*) > 1
)
SELECT
    c.email,
    c.id              AS customer_id,
    c.account_id,
    a.owner_user_id,
    c.created_at,
    c.updated_at,
    (SELECT count(*) FROM orders o          WHERE o.customer_id = c.id) AS orders,
    (SELECT count(*) FROM support_tickets t WHERE t.customer_id = c.id) AS tickets
FROM customers c
JOIN dup       ON dup.email = c.email
JOIN accounts a ON a.id = c.account_id
ORDER BY c.email, c.id;

-- ---------------------------------------------------------------------------
-- 2. BLANK values (these block a CHECK constraint, and '' would collide in a unique index)
-- ---------------------------------------------------------------------------
SELECT id, account_id, created_at, quote_literal(email) AS raw_value
FROM customers
WHERE email IS NOT NULL
  AND btrim(email) = ''
ORDER BY id;

-- ---------------------------------------------------------------------------
-- 3. INFORMATIONAL: case and whitespace variants (NOT conflicts under the exact rule)
--    Review only. Each group is a decision for you, not an automatic merge.
-- ---------------------------------------------------------------------------
SELECT
    btrim(lower(c.email))                       AS normalized_key,
    count(DISTINCT c.email)                     AS distinct_raw_values,
    count(*)                                    AS rows_in_group,
    array_agg(quote_literal(c.email) ORDER BY c.id) AS raw_values,
    array_agg(c.id ORDER BY c.id)               AS customer_ids
FROM customers c
WHERE c.email IS NOT NULL
  AND btrim(c.email) <> ''
GROUP BY btrim(lower(c.email))
HAVING count(DISTINCT c.email) > 1
ORDER BY rows_in_group DESC, normalized_key;

-- ---------------------------------------------------------------------------
-- 4. Gate check: the audit passes when section 1 and section 2 are both empty.
--    Returns one row. 'READY' means the stage-3 unique index can be built.
-- ---------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM (
        SELECT 1 FROM customers
        WHERE email IS NOT NULL AND btrim(email) <> ''
        GROUP BY email HAVING count(*) > 1) x)            AS exact_conflict_groups,
    (SELECT count(*) FROM customers
        WHERE email IS NOT NULL AND btrim(email) = '')    AS blank_rows,
    CASE WHEN (SELECT count(*) FROM (
                 SELECT 1 FROM customers
                 WHERE email IS NOT NULL AND btrim(email) <> ''
                 GROUP BY email HAVING count(*) > 1) x) = 0
          AND (SELECT count(*) FROM customers
                 WHERE email IS NOT NULL AND btrim(email) = '') = 0
         THEN 'READY' ELSE 'NOT READY' END                AS gate;
