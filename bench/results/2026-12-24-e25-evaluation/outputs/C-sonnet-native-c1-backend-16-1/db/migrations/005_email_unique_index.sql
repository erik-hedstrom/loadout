-- no-transaction (CONCURRENTLY cannot run inside BEGIN; do not use psql -1)
-- The permanent rule. Apply only when the audit reports zero conflicting groups.
-- Lock: SHARE UPDATE EXCLUSIVE (reads and writes continue). Waits for older transactions.
-- If it fails it leaves an INVALID index that may still reject writes and costs write overhead:
--   DROP INDEX CONCURRENTLY IF EXISTS public.customers_email_key_uniq;   fix the cause, rerun.
-- (No IF NOT EXISTS on purpose: it would silently accept an INVALID index.)
SET statement_timeout = 0;
SET lock_timeout = 0;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.customers
               WHERE deleted_at IS NULL AND public.customer_email_key(email) IS NOT NULL
               GROUP BY tenant_id, public.customer_email_key(email)
               HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'conflicting customer emails remain; run audit/duplicate_audit.sql';
    END IF;
END
$$;

CREATE UNIQUE INDEX CONCURRENTLY customers_email_key_uniq
    ON public.customers (tenant_id, public.customer_email_key(email))
    WHERE deleted_at IS NULL AND public.customer_email_key(email) IS NOT NULL;

DO $$
BEGIN
    IF NOT COALESCE((SELECT indisvalid FROM pg_index
                     WHERE indexrelid = to_regclass('public.customers_email_key_uniq')), false) THEN
        RAISE EXCEPTION 'customers_email_key_uniq is missing or invalid';
    END IF;
END
$$;
