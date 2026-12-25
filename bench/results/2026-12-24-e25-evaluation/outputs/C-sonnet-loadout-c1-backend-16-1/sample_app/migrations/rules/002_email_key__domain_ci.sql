-- Rule domain_ci (RECOMMENDED): trim, blank = NULL, ASCII-lowercase the DOMAIN only.
-- The local part (before the last @) stays case-sensitive.
-- Apply exactly ONE 002 file. CREATE (not OR REPLACE) is deliberate.
CREATE FUNCTION public.customer_email_key(email text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE
             WHEN t IS NULL THEN NULL
             WHEN strpos(t, '@') = 0 THEN t
             ELSE substring(t FROM '^(.*@)') || lower(substring(t FROM '@([^@]*)$') COLLATE "C")
           END
    FROM (SELECT nullif(btrim(email, E' \t\r\n'), '') AS t) AS s
$$;
