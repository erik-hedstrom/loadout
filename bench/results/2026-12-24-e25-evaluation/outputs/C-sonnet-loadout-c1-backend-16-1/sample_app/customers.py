"""Updated application code. Deploy AFTER migrations 002 and 003, BEFORE 004.

Requires psycopg 3 connections with autocommit=True and READ COMMITTED isolation.
The comparison rule lives only in the database (public.customer_email_key);
it is deliberately not re-implemented here.
"""
from psycopg import errors

CONSTRAINT = "customers_tenant_email_key_uq"


class EmailTaken(Exception):
    pass


class AmbiguousEmail(Exception):
    """Several unresolved legacy duplicates match; a person must decide."""


def _clean(email):
    """Trim for storage and store blank as NULL. Letter case is preserved."""
    if email is None:
        return None
    return email.strip(" \t\r\n") or None


def _is_email_conflict(exc):
    return exc.diag.constraint_name == CONSTRAINT


def _insert(conn, tenant_id, email, name):
    return conn.execute(
        "INSERT INTO customers (tenant_id, email, name) VALUES (%s, %s, %s) RETURNING id",
        (tenant_id, email, name)).fetchone()[0]


def signup(conn, tenant_id, email, name, password_hash):
    try:
        with conn.transaction():
            cid = _insert(conn, tenant_id, _clean(email), name)
            conn.execute("INSERT INTO customer_logins VALUES (%s, %s)", (cid, password_hash))
        return cid
    except errors.UniqueViolation as exc:
        if _is_email_conflict(exc):
            raise EmailTaken() from exc
        raise


def _find(conn, tenant_id, email):
    """Exact stored value first, then the comparison key if it is unambiguous."""
    row = conn.execute(
        "SELECT id FROM customers WHERE tenant_id = %s"
        " AND public.customer_email_key(email) = public.customer_email_key(%s::text)"
        " AND email = %s ORDER BY id LIMIT 1", (tenant_id, email, email)).fetchone()
    if row:
        return row[0]
    rows = conn.execute(
        "SELECT id FROM customers WHERE tenant_id = %s"
        " AND public.customer_email_key(email) = public.customer_email_key(%s::text)"
        " LIMIT 2", (tenant_id, email)).fetchall()
    if len(rows) > 1:
        raise AmbiguousEmail()
    return rows[0][0] if rows else None


def guest_checkout_customer(conn, tenant_id, email, name):
    email = _clean(email)
    if email is None:
        return _insert(conn, tenant_id, None, name)
    found = _find(conn, tenant_id, email)
    if found is not None:
        return found
    try:
        with conn.transaction():
            return _insert(conn, tenant_id, email, name)
    except errors.UniqueViolation as exc:
        if not _is_email_conflict(exc):
            raise
    # A concurrent request won the race; its row is now committed and visible.
    found = _find(conn, tenant_id, email)
    if found is None:
        raise EmailTaken()
    return found


def update_email(conn, tenant_id, customer_id, email):
    try:
        with conn.transaction():
            conn.execute("UPDATE customers SET email = %s WHERE id = %s AND tenant_id = %s",
                         (_clean(email), customer_id, tenant_id))
    except errors.UniqueViolation as exc:
        if _is_email_conflict(exc):
            raise EmailTaken() from exc
        raise


def import_customers(conn, tenant_id, rows):
    """One transaction per row, so one conflict does not abort the batch.
    Returns (inserted_ids, skipped_row_numbers)."""
    inserted, skipped = [], []
    for number, (email, name) in enumerate(rows, start=1):
        try:
            with conn.transaction():
                inserted.append(_insert(conn, tenant_id, _clean(email), name))
        except errors.UniqueViolation as exc:
            if not _is_email_conflict(exc):
                raise
            skipped.append(number)
    return inserted, skipped


def login(conn, tenant_id, email, verify):
    """Succeeds only if exactly one candidate account accepts the credential."""
    email = _clean(email)
    if email is None:
        return None
    rows = conn.execute(
        "SELECT c.id, l.password_hash, c.email = %s AS exact FROM customers c"
        " JOIN customer_logins l ON l.customer_id = c.id"
        " WHERE c.tenant_id = %s"
        " AND public.customer_email_key(c.email) = public.customer_email_key(%s::text)",
        (email, tenant_id, email)).fetchall()
    candidates = [r for r in rows if r[2]] or rows
    matches = [r[0] for r in candidates if verify(r[1])]
    return matches[0] if len(matches) == 1 else None
