-- Rule trim_exact: trim space/tab/CR/LF, blank = NULL, otherwise case-SENSITIVE.
-- Apply exactly ONE 002 file. CREATE (not OR REPLACE) is deliberate: an indexed
-- function must never be redefined in place.
CREATE FUNCTION public.customer_email_key(email text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT nullif(btrim(email, E' \t\r\n'), '')
$$;
