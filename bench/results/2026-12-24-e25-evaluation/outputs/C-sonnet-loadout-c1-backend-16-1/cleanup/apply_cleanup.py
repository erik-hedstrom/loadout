"""Apply APPROVED email changes. Dry run unless --apply. Never deletes or merges.

    python cleanup/apply_cleanup.py plan.csv            # dry run, rolls back
    python cleanup/apply_cleanup.py plan.csv --apply    # commits

Reads DATABASE_URL. Requires migration 004. All rows succeed or none do.
"""
import csv
import os
import sys

import psycopg


class Rejected(Exception):
    pass


def apply_plan(conn, rows, commit=False):
    """conn must be autocommit. Returns the number of rows validated/applied."""
    with conn.transaction(force_rollback=not commit):
        for number, row in enumerate(rows, start=1):
            _apply_row(conn, number, row)
    return len(rows)


def _apply_row(conn, number, row):
    def reject(why):
        raise Rejected(f"plan row {number} (customer {row['customer_id']}): {why}")

    action = row["action"]
    if action not in ("set_email", "clear_email"):
        reject(f"unsupported action {action!r}")
    if not row["approved_by"].strip():
        reject("not approved")
    cid, tenant = int(row["customer_id"]), int(row["tenant_id"])
    current = conn.execute(
        "SELECT email FROM public.customers WHERE id = %s AND tenant_id = %s FOR UPDATE",
        (cid, tenant)).fetchone()
    if current is None:
        reject("customer not found in that tenant")
    if current[0] != row["expected_email"]:
        reject("email changed since the plan was reviewed; re-audit")

    if action == "clear_email":
        if row["new_email"]:
            reject("clear_email must have an empty new_email")
        if conn.execute("SELECT 1 FROM public.customer_logins WHERE customer_id = %s",
                        (cid,)).fetchone():
            reject("has a login; clearing the email would lock the owner out")
        new = None
    else:
        new = row["new_email"].strip(" \t\r\n")
        if not new:
            reject("set_email needs new_email")

    conn.execute("UPDATE public.customers SET email = %s WHERE id = %s", (new, cid))
    conn.execute(
        "INSERT INTO public.customer_email_change_log (customer_id, old_email, new_email, approved_by)"
        " VALUES (%s, %s, %s, %s)", (cid, current[0], new, row["approved_by"].strip()))


def main(argv):
    if len(argv) not in (2, 3) or (len(argv) == 3 and argv[2] != "--apply"):
        sys.exit(__doc__)
    commit = len(argv) == 3
    with open(argv[1], newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as conn:
        count = apply_plan(conn, rows, commit)
    print(f"{count} row(s) {'APPLIED' if commit else 'validated, rolled back (dry run)'}")


if __name__ == "__main__":
    main(sys.argv)
