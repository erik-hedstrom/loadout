"""SAMPLE of the current application code: every path that creates a customer,
changes an email, or looks one up by email. Assumes psycopg 3, autocommit."""


def signup(conn, tenant_id, email, name, password_hash):
    with conn.transaction():
        cid = conn.execute(
            "INSERT INTO customers (tenant_id, email, name) VALUES (%s, %s, %s) RETURNING id",
            (tenant_id, email, name)).fetchone()[0]
        conn.execute("INSERT INTO customer_logins VALUES (%s, %s)", (cid, password_hash))
    return cid


def guest_checkout_customer(conn, tenant_id, email, name):
    # Race: two requests can both miss the SELECT and both INSERT.
    row = conn.execute("SELECT id FROM customers WHERE tenant_id = %s AND email = %s",
                       (tenant_id, email)).fetchone()
    if row:
        return row[0]
    return conn.execute(
        "INSERT INTO customers (tenant_id, email, name) VALUES (%s, %s, %s) RETURNING id",
        (tenant_id, email, name)).fetchone()[0]


def update_email(conn, tenant_id, customer_id, email):
    conn.execute("UPDATE customers SET email = %s WHERE id = %s AND tenant_id = %s",
                 (email, customer_id, tenant_id))


def import_customers(conn, tenant_id, rows):
    for email, name in rows:
        conn.execute("INSERT INTO customers (tenant_id, email, name) VALUES (%s, %s, %s)",
                     (tenant_id, email, name))


def login(conn, tenant_id, email, verify):
    row = conn.execute(
        "SELECT c.id, l.password_hash FROM customers c JOIN customer_logins l ON l.customer_id = c.id"
        " WHERE c.tenant_id = %s AND c.email = %s", (tenant_id, email)).fetchone()
    return row[0] if row and verify(row[1]) else None
