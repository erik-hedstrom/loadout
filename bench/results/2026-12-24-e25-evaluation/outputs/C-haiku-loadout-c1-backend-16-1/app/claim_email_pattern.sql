-- Application write pattern for creating a customer or changing its email.
-- Applies to EVERY path that writes customers.email (create, update, import, admin tool).
-- Not verified against a real codebase: none was available in this workspace.
--
-- Rules this enforces:
--   * compare and store the email EXACTLY as given (no lower(), no btrim()).
--     Any app-side normalization must be added to the proposed rule first, and it must match the index.
--   * the advisory lock serializes check-then-write for the same address across app instances.
--     It is NOT the guarantee: the unique index is. Old app versions and scripts bypass the lock.
--   * a unique_violation (SQLSTATE 23505) from the index must map to the same 409 as the explicit check.

-- Create a customer (parameters: $1 = email, $2 = account_id)
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('customers.email:' || $1, 0));

SELECT 1 FROM customers WHERE email = $1 LIMIT 1;
-- If a row is returned: ROLLBACK and return 409 "email already in use".
-- If NULL/blank is being written, the app decides whether it is allowed; '' conflicts with ''.

INSERT INTO customers (account_id, email) VALUES ($2, $1);
COMMIT;

-- Change the email of an existing customer (parameters: $1 = new email, $2 = customer id)
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('customers.email:' || $1, 0));

SELECT 1 FROM customers WHERE email = $1 AND id <> $2 LIMIT 1;
-- If a row is returned: ROLLBACK and return 409.

UPDATE customers SET email = $1, updated_at = now() WHERE id = $2;
COMMIT;

-- Both paths: catch SQLSTATE 23505 on COMMIT/INSERT/UPDATE and return the same 409.
-- Once the unique index exists this is the authoritative guard.
