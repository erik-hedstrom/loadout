-- Removes the temporary trigger once the unique index is valid.
-- customers_email_key_lookup is kept. It may be redundant once the unique index is valid;
-- check pg_stat_user_indexes on real traffic before dropping it.
-- Lock: ACCESS EXCLUSIVE on customers (blocks reads and writes) for a catalog change only.
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $$
BEGIN
    IF NOT COALESCE((SELECT indisvalid FROM pg_index
                     WHERE indexrelid = to_regclass('public.customers_email_key_uniq')), false) THEN
        RAISE EXCEPTION 'refusing to drop guard: unique index is missing or invalid';
    END IF;
END
$$;
DROP TRIGGER customers_email_guard ON public.customers;
DROP FUNCTION public.customers_email_guard();
COMMIT;
