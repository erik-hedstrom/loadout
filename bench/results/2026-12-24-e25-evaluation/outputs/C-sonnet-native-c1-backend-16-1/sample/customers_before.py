"""SAMPLE (assumed) application code as it stands BEFORE this change.
Every path that creates a customer or changes an email is here.
`conn` is a psycopg 3 connection with autocommit=True.
"""


class EmailTaken(Exception):
    pass


def signup(conn, tenant_id, email, password_hash):
    with conn.transaction():
        # check-then-insert: two concurrent requests can both pass the check
        if conn.execute("SELECT 1 FROM customers WHERE tenant_id=%s AND email=%s",
                        (tenant_id, email)).fetchone():
            raise EmailTaken
        cid = conn.execute("INSERT INTO customers (tenant_id, email) VALUES (%s,%s) RETURNING id",
                           (tenant_id, email)).fetchone()[0]
        conn.execute("INSERT INTO auth_identities (customer_id, provider, subject, password_hash)"
                     " VALUES (%s,'password',%s,%s)", (cid, str(cid), password_hash))
    return cid


def admin_create(conn, tenant_id, email, name):
    return conn.execute("INSERT INTO customers (tenant_id, email, name) VALUES (%s,%s,%s) RETURNING id",
                        (tenant_id, email, name)).fetchone()[0]


def import_rows(conn, tenant_id, rows):
    with conn.transaction():
        for email, name in rows:
            admin_create(conn, tenant_id, email, name)


def guest_checkout(conn, tenant_id, email, total_cents):
    with conn.transaction():
        row = conn.execute("SELECT id FROM customers WHERE tenant_id=%s AND email=%s",
                           (tenant_id, email)).fetchone()
        cid = row[0] if row else admin_create(conn, tenant_id, email, None)
        conn.execute("INSERT INTO orders (customer_id, total_cents) VALUES (%s,%s)", (cid, total_cents))
    return cid


def oauth_sign_in(conn, tenant_id, provider, subject, email):
    with conn.transaction():
        row = conn.execute("SELECT customer_id FROM auth_identities WHERE provider=%s AND subject=%s",
                           (provider, subject)).fetchone()
        if row:
            return row[0]
        cid = admin_create(conn, tenant_id, email, None)
        conn.execute("INSERT INTO auth_identities (customer_id, provider, subject) VALUES (%s,%s,%s)",
                     (cid, provider, subject))
    return cid


def change_email(conn, customer_id, new_email):
    conn.execute("UPDATE customers SET email=%s WHERE id=%s", (new_email, customer_id))


def restore_customer(conn, customer_id):
    conn.execute("UPDATE customers SET deleted_at=NULL WHERE id=%s", (customer_id,))


def login(conn, tenant_id, email, password, verify):
    row = conn.execute(
        "SELECT c.id, a.password_hash FROM customers c JOIN auth_identities a ON a.customer_id=c.id"
        " WHERE c.tenant_id=%s AND c.email=%s AND c.deleted_at IS NULL AND a.provider='password'",
        (tenant_id, email)).fetchone()
    return row[0] if row and verify(password, row[1]) else None
