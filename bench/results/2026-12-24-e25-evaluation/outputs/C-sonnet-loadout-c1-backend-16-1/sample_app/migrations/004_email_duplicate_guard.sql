-- Temporary guard: rejects NEW duplicates while existing ones are cleaned up.
-- CREATE TRIGGER takes SHARE ROW EXCLUSIVE: waits for in-flight writers and blocks
-- new writes (not reads) until commit. lock_timeout bounds the wait; retry if hit.
BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE TABLE public.customer_email_change_log (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id bigint NOT NULL,
    old_email   text,
    new_email   text,
    approved_by text NOT NULL,
    changed_at  timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION public.customers_guard_email() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    k text := public.customer_email_key(NEW.email);
BEGIN
    IF k IS NULL THEN
        RETURN NEW;
    END IF;
    -- Legacy duplicates stay editable as long as their key does not change.
    IF TG_OP = 'UPDATE' THEN
        IF NEW.tenant_id = OLD.tenant_id
           AND k IS NOT DISTINCT FROM public.customer_email_key(OLD.email) THEN
            RETURN NEW;
        END IF;
    END IF;
    -- A stale snapshot could miss a committed row, so refuse other isolation levels.
    IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'email writes require READ COMMITTED during cleanup'
            USING ERRCODE = 'feature_not_supported';
    END IF;
    -- Serialize writers of the same (tenant, key) until commit.
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':' || k, 0));
    IF EXISTS (SELECT 1 FROM public.customers c
               WHERE c.tenant_id = NEW.tenant_id
                 AND public.customer_email_key(c.email) = k
                 AND c.id <> NEW.id) THEN
        RAISE EXCEPTION 'customer email already in use'
            USING ERRCODE = 'unique_violation',
                  CONSTRAINT = 'customers_tenant_email_key_uq';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER customers_guard_email
    BEFORE INSERT OR UPDATE OF email, tenant_id ON public.customers
    FOR EACH ROW EXECUTE FUNCTION public.customers_guard_email();

COMMIT;
