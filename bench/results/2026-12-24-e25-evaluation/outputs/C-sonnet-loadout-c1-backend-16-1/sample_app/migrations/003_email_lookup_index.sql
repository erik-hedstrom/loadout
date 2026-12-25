-- Non-unique helper index so the guard and app lookups do not scan the table.
-- Must run OUTSIDE a transaction (psql -f without -1). Keep this a single statement.
-- If it fails: DROP INDEX CONCURRENTLY public.customers_email_key_lookup, then retry.
CREATE INDEX CONCURRENTLY customers_email_key_lookup
    ON public.customers (tenant_id, (public.customer_email_key(email)));
