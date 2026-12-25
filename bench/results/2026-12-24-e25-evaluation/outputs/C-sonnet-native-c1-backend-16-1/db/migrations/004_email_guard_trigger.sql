-- Temporary guard: blocks NEW conflicts while existing duplicates are still being cleaned up.
-- Apply only AFTER the new application code is fully deployed.
-- Lock: SHARE ROW EXCLUSIVE on customers (reads continue, writes wait). Brief, but it queues
-- behind open write transactions, so lock_timeout makes it give up; just rerun.
BEGIN;
SET LOCAL lock_timeout = '2s';

CREATE FUNCTION public.customers_email_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    k text := public.customer_email_key(NEW.email);
BEGIN
    IF NEW.deleted_at IS NOT NULL OR k IS NULL THEN
        RETURN NEW;
    END IF;
    -- Existing duplicate rows stay editable as long as their key does not change.
    IF TG_OP = 'UPDATE' THEN
        IF OLD.deleted_at IS NULL AND OLD.tenant_id = NEW.tenant_id
           AND public.customer_email_key(OLD.email) IS NOT DISTINCT FROM k THEN
            RETURN NEW;
        END IF;
    END IF;
    -- The check below needs a fresh snapshot after the lock. Only READ COMMITTED gives that.
    IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'customer email writes require READ COMMITTED during cleanup'
            USING ERRCODE = 'feature_not_supported';
    END IF;
    -- Serialise writers of the same (tenant, key) until commit/rollback.
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':' || k, 0));
    IF EXISTS (SELECT 1 FROM public.customers c
               WHERE c.tenant_id = NEW.tenant_id
                 AND public.customer_email_key(c.email) = k
                 AND c.deleted_at IS NULL
                 AND c.id IS DISTINCT FROM NEW.id) THEN
        -- same SQLSTATE and constraint name as the final index, so the app handles one error
        RAISE EXCEPTION 'customer email already in use'
            USING ERRCODE = 'unique_violation', CONSTRAINT = 'customers_email_key_uniq';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER customers_email_guard
    BEFORE INSERT OR UPDATE OF email, tenant_id, deleted_at ON public.customers
    FOR EACH ROW EXECUTE FUNCTION public.customers_email_guard();
COMMIT;
