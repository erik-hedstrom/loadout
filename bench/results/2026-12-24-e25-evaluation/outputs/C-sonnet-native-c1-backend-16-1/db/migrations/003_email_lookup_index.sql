-- no-transaction (CONCURRENTLY cannot run inside BEGIN; do not use psql -1)
-- Non-unique index so the guard trigger and app lookups don't scan the table.
-- Lock: SHARE UPDATE EXCLUSIVE (reads and writes continue; other DDL and VACUUM wait).
-- If it fails it leaves an INVALID index:
--   DROP INDEX CONCURRENTLY IF EXISTS public.customers_email_key_lookup;   then rerun.
SET statement_timeout = 0;
SET lock_timeout = 0;
CREATE INDEX CONCURRENTLY customers_email_key_lookup
    ON public.customers (tenant_id, public.customer_email_key(email));
