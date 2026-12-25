-- The real constraint. Run only when the audit shows 0 groups for the chosen rule.
-- Outside a transaction; single statement. No IF NOT EXISTS: it would silently
-- accept a leftover INVALID index.
CREATE UNIQUE INDEX CONCURRENTLY customers_tenant_email_key_uq
    ON public.customers (tenant_id, (public.customer_email_key(email)));
