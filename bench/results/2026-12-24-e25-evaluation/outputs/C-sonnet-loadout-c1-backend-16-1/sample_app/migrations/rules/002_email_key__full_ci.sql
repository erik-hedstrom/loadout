-- Rule full_ci: trim, blank = NULL, ASCII-lowercase the whole address.
-- Treats Cara@x and cara@x as the same mailbox. Needs explicit approval.
-- Apply exactly ONE 002 file. CREATE (not OR REPLACE) is deliberate.
CREATE FUNCTION public.customer_email_key(email text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT lower(nullif(btrim(email, E' \t\r\n'), '') COLLATE "C")
$$;
