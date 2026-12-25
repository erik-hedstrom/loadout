-- Read-only audit. Safe before any migration (does not need customer_email_key()).
--   psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f audit/duplicate_audit.sql
-- Output contains personal data: keep it out of tickets, chat and version control.
\pset pager off
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

\echo '== 0. Environment =='
SELECT version(), current_setting('server_encoding') AS encoding,
       current_setting('default_transaction_isolation') AS isolation,
       pg_size_pretty(pg_total_relation_size('public.customers')) AS customers_size,
       (SELECT count(*) FROM public.customers) AS customer_rows;

\echo '== 0b. Every foreign key pointing at customers (check section 3 covers them all) =='
SELECT conrelid::regclass AS child_table, conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE contype = 'f' AND confrelid = 'public.customers'::regclass ORDER BY 1;

\echo '== 1. Null / blank / unusual values =='
SELECT count(*) FILTER (WHERE email IS NULL) AS null_email,
       count(*) FILTER (WHERE btrim(email, E' \t\n\r\f\x0B') = '') AS blank_email,
       count(*) FILTER (WHERE email <> btrim(email, E' \t\n\r\f\x0B')) AS padded,
       count(*) FILTER (WHERE email ~ '[^\x01-\x7F]') AS non_ascii,
       count(*) FILTER (WHERE btrim(email) <> '' AND email !~ '^\s*[^@\s]+@[^@\s]+\s*$') AS malformed
FROM public.customers;

\echo '== 2. What each candidate rule would flag (active rows) =='
WITH base AS (
    SELECT tenant_id, email, btrim(email, E' \t\n\r\f\x0B') AS t
    FROM public.customers WHERE deleted_at IS NULL AND email IS NOT NULL
), keys AS (
    SELECT b.tenant_id, r.rule, r.key
    FROM base b CROSS JOIN LATERAL (VALUES
        ('A exact bytes', b.email),
        ('B trim + lowercase domain only',
            CASE WHEN b.t ~ '@' THEN regexp_replace(b.t, '@[^@]*$', '') || '@' ||
                 translate(substring(b.t from '@([^@]*)$'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')
                 ELSE b.t END),
        ('C trim + ASCII fold (PROPOSED)',
            translate(b.t, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')),
        ('D trim + lower() (Unicode, locale dependent)', lower(b.t))
    ) AS r(rule, key)
    WHERE b.t <> ''
), grouped AS (
    SELECT rule, scope, key, count(*) AS n FROM (
        SELECT rule, 'per tenant' AS scope, tenant_id, key FROM keys
        UNION ALL
        SELECT rule, 'global', NULL, key FROM keys
    ) s GROUP BY rule, scope, tenant_id, key
)
SELECT rule, scope, count(*) FILTER (WHERE n > 1) AS conflicting_groups,
       COALESCE(sum(n) FILTER (WHERE n > 1), 0) AS rows_in_conflict
FROM grouped GROUP BY rule, scope ORDER BY rule, scope DESC;

\echo '== 3. Conflicting groups under rule C, per tenant, with dependents =='
WITH keyed AS (
    SELECT c.*, NULLIF(translate(btrim(email, E' \t\n\r\f\x0B'),
               'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), '') AS key
    FROM public.customers c WHERE deleted_at IS NULL
), dup AS (
    SELECT tenant_id, key FROM keyed WHERE key IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1
)
SELECT k.tenant_id, k.key, k.id AS customer_id, to_json(k.email) AS stored_email, k.created_at,
       (SELECT count(*) FROM public.orders o          WHERE o.customer_id = k.id) AS orders,
       (SELECT count(*) FROM public.addresses a       WHERE a.customer_id = k.id) AS addresses,
       (SELECT count(*) FROM public.payment_methods p WHERE p.customer_id = k.id) AS payment_methods,
       (SELECT string_agg(i.provider, ',' ORDER BY i.provider)
          FROM public.auth_identities i WHERE i.customer_id = k.id) AS logins,
       (SELECT string_agg(m.account_id || ':' || m.role, ',' ORDER BY m.account_id)
          FROM public.account_members m WHERE m.customer_id = k.id) AS memberships
FROM keyed k JOIN dup USING (tenant_id, key)
ORDER BY k.tenant_id, k.key, k.id;

ROLLBACK;
