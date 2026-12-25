-- The matching rule, in ONE place. PROVISIONAL: confirm README "Decisions" before applying.
--   * trims leading/trailing ASCII whitespace
--   * folds ASCII A-Z only (locale independent; 'É' and 'é' stay distinct)
--   * no dot removal, no +tag removal, no Unicode normalisation
--   * NULL / blank -> NULL (never conflicts)
-- Stored email values are NOT modified.
-- Never CREATE OR REPLACE this with different logic while an index uses it: the index would be
-- silently wrong. Make a new function and a new index instead.
-- Locks: none on customers.
BEGIN;
CREATE FUNCTION public.customer_email_key(email text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT NULLIF(
        translate(btrim(email, E' \t\n\r\f\x0B'),
                  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
                  'abcdefghijklmnopqrstuvwxyz'),
        '')
$$;
COMMIT;
