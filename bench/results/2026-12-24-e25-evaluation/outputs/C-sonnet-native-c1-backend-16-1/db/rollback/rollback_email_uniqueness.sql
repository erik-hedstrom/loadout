-- Removes all schema objects from 002-006. Does NOT undo any data cleanup.
-- Roll the application back FIRST: the new code calls customer_email_key().
-- Run without psql -1.
SET lock_timeout = '2s';
DROP TRIGGER IF EXISTS customers_email_guard ON public.customers;
DROP FUNCTION IF EXISTS public.customers_email_guard();
DROP INDEX CONCURRENTLY IF EXISTS public.customers_email_key_uniq;
DROP INDEX CONCURRENTLY IF EXISTS public.customers_email_key_lookup;
DROP FUNCTION IF EXISTS public.customer_email_key(text);
