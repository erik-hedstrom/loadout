-- Contract step. Aborts unless the unique index exists and is valid.
-- DROP TRIGGER takes ACCESS EXCLUSIVE briefly (blocks reads and writes).
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_index
                   WHERE indexrelid = to_regclass('public.customers_tenant_email_key_uq')
                     AND indisvalid AND indisunique) THEN
        RAISE EXCEPTION 'unique index missing or invalid; guard kept';
    END IF;
END
$$;
DROP TRIGGER customers_guard_email ON public.customers;
DROP FUNCTION public.customers_guard_email();
COMMIT;
