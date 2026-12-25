-- Applies ONLY rows listed in temp table approved_actions. Rolls back unless -v outcome=COMMIT.
\if :{?outcome}
\else
  \set outcome ROLLBACK
\endif
BEGIN;
SET LOCAL lock_timeout = '2s';

CREATE TABLE IF NOT EXISTS public.customer_email_cleanup_log (
    customer_id    bigint NOT NULL,
    old_email      text,
    old_deleted_at timestamptz,
    action         text NOT NULL,
    new_email      text,
    approved_by    text NOT NULL,
    applied_at     timestamptz NOT NULL DEFAULT now()
);

SELECT c.id FROM public.customers c JOIN approved_actions a ON a.customer_id = c.id
ORDER BY c.id FOR UPDATE OF c;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM approved_actions a LEFT JOIN public.customers c ON c.id = a.customer_id
               WHERE c.id IS NULL OR c.email IS DISTINCT FROM a.expected_email
                  OR c.deleted_at IS NOT NULL) THEN
        RAISE EXCEPTION 'a row is missing, archived or changed since review; re-audit';
    END IF;
    IF EXISTS (SELECT 1 FROM approved_actions a WHERE a.action = 'soft_delete' AND (
            EXISTS (SELECT 1 FROM public.orders          x WHERE x.customer_id = a.customer_id)
         OR EXISTS (SELECT 1 FROM public.addresses       x WHERE x.customer_id = a.customer_id)
         OR EXISTS (SELECT 1 FROM public.payment_methods x WHERE x.customer_id = a.customer_id)
         OR EXISTS (SELECT 1 FROM public.auth_identities x WHERE x.customer_id = a.customer_id)
         OR EXISTS (SELECT 1 FROM public.account_members x WHERE x.customer_id = a.customer_id))) THEN
        RAISE EXCEPTION 'soft_delete refused: customer has dependent records';
    END IF;
END
$$;

INSERT INTO public.customer_email_cleanup_log
    (customer_id, old_email, old_deleted_at, action, new_email, approved_by)
SELECT c.id, c.email, c.deleted_at, a.action, a.new_email, a.approved_by
FROM public.customers c JOIN approved_actions a ON a.customer_id = c.id;

UPDATE public.customers c SET email = a.new_email
FROM approved_actions a WHERE a.customer_id = c.id AND a.action IN ('set_email','clear_email');

UPDATE public.customers c SET deleted_at = now()
FROM approved_actions a WHERE a.customer_id = c.id AND a.action = 'soft_delete';

SELECT c.id, to_json(c.email) AS email_after, c.deleted_at
FROM public.customers c JOIN approved_actions a ON a.customer_id = c.id ORDER BY c.id;

\echo Finishing with :outcome
:outcome;
