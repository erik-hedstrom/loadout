"""Updated customer write/lookup paths. Requires migrations 002 and 003.
Works before, during and after the guard/unique-index phases.
`conn` is a psycopg 3 connection with autocommit=True.
Matching is done only by the SQL function customer_email_key(), never re-implemented here.
"""
from contextlib import contextmanager

from psycopg import errors

CONSTRAINT = "customers_email_key_uniq"


class EmailTaken(Exception):
    pass


class AmbiguousEmail(Exception):
    """Several legacy accounts match and none matches exactly. Needs support, not a guess."""


@contextmanager
def _email_write(conn):
    try:
        with conn.transaction():
            yield
    except errors.UniqueViolation as exc:
        if exc.diag.constraint_name != CONSTRAINT:
            raise
        # "from None": the database detail can contain the address; keep it out of logs
        raise EmailTaken from None


def _matches(conn, tenant_id, email):
    """[(customer_id, is_exact_match)] for active customers sharing the key."""
    return conn.execute(
        "SELECT id, email = %(e)s::text FROM customers"
        " WHERE tenant_id = %(t)s AND deleted_at IS NULL"
        "   AND customer_email_key(email) = customer_email_key(%(e)s::text)"
        " ORDER BY id",
        {"t": tenant_id, "e": email}).fetchall()


def _pick(matches):
    exact = [cid for cid, is_exact in matches if is_exact]
    if exact:
        return exact[0]
    if len(matches) > 1:
        raise AmbiguousEmail
    return matches[0][0] if matches else None


def _insert(conn, tenant_id, email, name=None):
    return conn.execute("INSERT INTO customers (tenant_id, email, name) VALUES (%s,%s,%s) RETURNING id",
                        (tenant_id, email, name)).fetchone()[0]


def signup(conn, tenant_id, email, password_hash):
    with _email_write(conn):  # no pre-check: the database decides
        cid = _insert(conn, tenant_id, email)
        conn.execute("INSERT INTO auth_identities (customer_id, provider, subject, password_hash)"
                     " VALUES (%s,'password',%s,%s)", (cid, str(cid), password_hash))
    return cid


def admin_create(conn, tenant_id, email, name):
    with _email_write(conn):
        return _insert(conn, tenant_id, email, name)


def import_rows(conn, tenant_id, rows):
    """One transaction per row (BEHAVIOUR CHANGE: was all-or-nothing). Returns (ids, rejected row numbers).
    Holding one email lock at a time also avoids deadlocks between concurrent imports."""
    created, rejected = [], []
    for number, (email, name) in enumerate(rows, start=1):
        try:
            created.append(admin_create(conn, tenant_id, email, name))
        except EmailTaken:
            rejected.append(number)
    return created, rejected


def guest_checkout(conn, tenant_id, email, total_cents):
    for attempt in (1, 2):  # second pass: another request created the customer first
        try:
            with _email_write(conn):
                cid = _pick(_matches(conn, tenant_id, email))
                if cid is None:
                    cid = _insert(conn, tenant_id, email)
                conn.execute("INSERT INTO orders (customer_id, total_cents) VALUES (%s,%s)",
                             (cid, total_cents))
            return cid
        except EmailTaken:
            if attempt == 2:
                raise


def oauth_sign_in(conn, tenant_id, provider, subject, email):
    """Never links to an existing customer by email: that would allow account takeover."""
    def linked():
        row = conn.execute("SELECT customer_id FROM auth_identities WHERE provider=%s AND subject=%s",
                           (provider, subject)).fetchone()
        return row[0] if row else None

    cid = linked()
    if cid is not None:
        return cid
    try:
        with _email_write(conn):
            cid = _insert(conn, tenant_id, email)
            conn.execute("INSERT INTO auth_identities (customer_id, provider, subject) VALUES (%s,%s,%s)",
                         (cid, provider, subject))
        return cid
    except (EmailTaken, errors.UniqueViolation):
        cid = linked()  # same identity signed in concurrently
        if cid is not None:
            return cid
        raise


def change_email(conn, customer_id, new_email):
    with _email_write(conn):
        conn.execute("UPDATE customers SET email=%s WHERE id=%s", (new_email, customer_id))


def restore_customer(conn, customer_id):
    with _email_write(conn):
        conn.execute("UPDATE customers SET deleted_at=NULL WHERE id=%s", (customer_id,))


def login(conn, tenant_id, email, password, verify):
    # Only accounts that have a password are candidates.
    rows = conn.execute(
        "SELECT c.id, c.email = %(e)s::text, a.password_hash"
        " FROM customers c JOIN auth_identities a ON a.customer_id = c.id AND a.provider = 'password'"
        " WHERE c.tenant_id = %(t)s AND c.deleted_at IS NULL"
        "   AND customer_email_key(c.email) = customer_email_key(%(e)s::text)"
        " ORDER BY c.id",
        {"t": tenant_id, "e": email}).fetchall()
    candidates = [r for r in rows if r[1]]
    if not candidates and len(rows) == 1:
        candidates = rows
    for cid, _, password_hash in candidates:
        if verify(password, password_hash):
            return cid
    return None
