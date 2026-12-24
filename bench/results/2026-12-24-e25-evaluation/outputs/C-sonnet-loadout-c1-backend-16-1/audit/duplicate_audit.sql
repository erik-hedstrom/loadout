-- READ-ONLY audit. Needs no migration to have run. Output contains personal data.
--   psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f audit/duplicate_audit.sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

-- 1. Conflict counts for every candidate rule and scope.
WITH b AS (
    SELECT id, tenant_id, nullif(btrim(email, E' \t\r\n'), '') AS t FROM public.customers
), k AS (
    SELECT b.id, b.tenant_id, r.rule,
           CASE r.rule
             WHEN 'trim_exact' THEN b.t
             WHEN 'full_ci'    THEN lower(b.t COLLATE "C")
             ELSE CASE WHEN strpos(b.t, '@') = 0 THEN b.t
                       ELSE substring(b.t FROM '^(.*@)') || lower(substring(b.t FROM '@([^@]*)$') COLLATE "C")
                  END
           END AS email_key
    FROM b CROSS JOIN (VALUES ('trim_exact'), ('domain_ci'), ('full_ci')) AS r(rule)
    WHERE b.t IS NOT NULL
), g AS (
    SELECT rule, 'tenant' AS scope, count(*) AS n FROM k GROUP BY rule, tenant_id, email_key HAVING count(*) > 1
    UNION ALL
    SELECT rule, 'global', count(*) FROM k GROUP BY rule, email_key HAVING count(*) > 1
)
SELECT rule, scope, count(*) AS conflict_groups, sum(n)::bigint AS rows_involved
FROM g GROUP BY rule, scope ORDER BY rule, scope;

-- 2. Members of each tenant-scoped group, with what depends on each row.
WITH b AS (
    SELECT id, tenant_id, email, created_at, nullif(btrim(email, E' \t\r\n'), '') AS t FROM public.customers
), k AS (
    SELECT b.*, r.rule,
           CASE r.rule
             WHEN 'trim_exact' THEN b.t
             WHEN 'full_ci'    THEN lower(b.t COLLATE "C")
             ELSE CASE WHEN strpos(b.t, '@') = 0 THEN b.t
                       ELSE substring(b.t FROM '^(.*@)') || lower(substring(b.t FROM '@([^@]*)$') COLLATE "C")
                  END
           END AS email_key
    FROM b CROSS JOIN (VALUES ('trim_exact'), ('domain_ci'), ('full_ci')) AS r(rule)
    WHERE b.t IS NOT NULL
), m AS (
    SELECT k.*, count(*) OVER (PARTITION BY rule, tenant_id, email_key) AS group_size FROM k
)
SELECT m.rule, m.tenant_id, m.email_key, m.id AS customer_id,
       to_json(m.email)::text AS stored_email_quoted, m.created_at,
       EXISTS (SELECT 1 FROM public.customer_logins l WHERE l.customer_id = m.id) AS has_login,
       (SELECT count(*) FROM public.orders o          WHERE o.customer_id = m.id) AS orders,
       (SELECT count(*) FROM public.addresses a       WHERE a.customer_id = m.id) AS addresses,
       (SELECT count(*) FROM public.support_tickets s WHERE s.customer_id = m.id) AS tickets
FROM m WHERE m.group_size > 1
ORDER BY m.rule, m.tenant_id, m.email_key, m.id;

-- 3. NULL and blank values (never conflicts under any proposed rule).
SELECT count(*) FILTER (WHERE email IS NULL) AS null_rows,
       count(*) FILTER (WHERE email IS NOT NULL AND btrim(email, E' \t\r\n') = '') AS blank_rows
FROM public.customers;

-- 4. Values the rules do NOT normalize or that look malformed: review by hand.
SELECT id AS customer_id, to_json(email)::text AS stored_email_quoted,
       email <> btrim(email, E' \t\r\n')                     AS surrounding_whitespace,
       octet_length(email) <> char_length(email)             AS non_ascii,
       btrim(email, E' \t\r\n') !~ '^[^@[:space:]]+@[^@[:space:]]+$' AS malformed
FROM public.customers
WHERE btrim(email, E' \t\r\n') <> ''
  AND (email <> btrim(email, E' \t\r\n')
       OR octet_length(email) <> char_length(email)
       OR btrim(email, E' \t\r\n') !~ '^[^@[:space:]]+@[^@[:space:]]+$')
ORDER BY id;

-- 5. Every foreign key pointing at customers. Anything not covered in query 2 must be added.
SELECT conrelid::regclass::text AS dependent_table, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE contype = 'f' AND confrelid = 'public.customers'::regclass
ORDER BY 1;

ROLLBACK;
