#!/usr/bin/env python3
"""Isolated test run for the customer email uniqueness rollout.

Usage:
    python tests/run_tests.py "postgresql://USER:PASS@localhost:5432/loadout_email_test"

Requirements: psql on PATH; pip install "psycopg[binary]" (psycopg 3).
Safety: refuses to run unless the database name ends in "_test". It drops and recreates the
public schema of that database. Never point it at a real database.
"""
import subprocess
import sys
import threading
from pathlib import Path
from urllib.parse import urlparse

import psycopg
from psycopg import errors

ROOT = Path(__file__).resolve().parent.parent
DUP_CONSTRAINT = "customers_email_key"


def psql_file(dsn, rel_path, expect_failure=False):
    r = subprocess.run(
        ["psql", dsn, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", str(ROOT / rel_path)],
        capture_output=True, text=True,
    )
    if expect_failure:
        return r
    if r.returncode != 0:
        raise RuntimeError(f"{rel_path} failed:\n{r.stderr}")
    return r


def check(cond, msg):
    if not cond:
        raise AssertionError(f"FAIL  {msg}")
    print(f"PASS  {msg}")


def q1(dsn, sql, params=None):
    with psycopg.connect(dsn) as c:
        return c.execute(sql, params).fetchone()[0]


def try_exec(dsn, sql, params=None):
    """None if the statement succeeded; otherwise the violated constraint name (unique violations only)."""
    with psycopg.connect(dsn) as c:
        try:
            c.execute(sql, params)
            c.commit()
            return None
        except errors.UniqueViolation as e:
            c.rollback()
            return e.diag.constraint_name or "unique_violation"


INSERT = "INSERT INTO customers (account_id, name, email) VALUES (1, %s, %s)"


def concurrent_inserts(dsn, email, n=10):
    barrier = threading.Barrier(n)
    results, lock = [], threading.Lock()

    def worker(i):
        try:
            barrier.wait()
            r = try_exec(dsn, INSERT, (f"race-{i}", email))
        except Exception as e:  # keep unexpected errors visible instead of hiding them
            r = f"ERROR {type(e).__name__}: {e}"
        with lock:
            results.append(r)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(n)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


def main(dsn):
    if not urlparse(dsn).path.lstrip("/").endswith("_test"):
        sys.exit("refusing to run: database name must end with _test")

    # Stage 0: schema and pre-existing dirty data
    psql_file(dsn, "schema/reset.sql")
    psql_file(dsn, "schema/sample_schema.sql")
    psql_file(dsn, "tests/fixtures.sql")

    before = q1(dsn, "SELECT count(*) FROM customers")
    psql_file(dsn, "audit/duplicate_audit.sql")  # must run cleanly
    check(q1(dsn, "SELECT count(*) FROM customers") == before, "audit leaves row count unchanged")
    exact_groups = q1(dsn, """SELECT count(*) FROM (SELECT email FROM customers
                              WHERE email IS NOT NULL GROUP BY email HAVING count(*) > 1) g""")
    check(exact_groups == 3, f"audit finds 3 exact conflict groups (got {exact_groups})")
    variant_groups = q1(dsn, """SELECT count(*) FROM (SELECT lower(btrim(email)) FROM customers
                                WHERE email IS NOT NULL GROUP BY 1 HAVING count(DISTINCT email) > 1) g""")
    check(variant_groups == 2, f"audit finds 2 informational variant groups (got {variant_groups})")

    # Stage 1-2: lookup index and guard trigger
    psql_file(dsn, "migrations/0001_email_lookup_index.sql")
    psql_file(dsn, "migrations/0002_email_guard.sql")
    check(try_exec(dsn, INSERT, ("t1", "dup@example.com")) == DUP_CONSTRAINT,
          "guard blocks new exact duplicate")
    check(try_exec(dsn, INSERT, ("t2", "")) == DUP_CONSTRAINT,
          "guard blocks new blank duplicate ('' counts as a value)")
    check(try_exec(dsn, INSERT, ("t3", "Ana@Example.com")) == DUP_CONSTRAINT,
          "guard blocks exact re-insert of an existing mixed-case address")
    check(try_exec(dsn, INSERT, ("t4", "ANA@example.com")) is None,
          "case variant allowed under exact rule (decision: case-sensitive)")
    check(try_exec(dsn, INSERT, ("t5", None)) is None, "NULL email allowed")
    check(try_exec(dsn, INSERT, ("t6", None)) is None, "second NULL email allowed")
    check(try_exec(dsn, "UPDATE customers SET email = 'dup@example.com' WHERE name = 'bob'") == DUP_CONSTRAINT,
          "guard blocks UPDATE that creates a duplicate")
    check(try_exec(dsn, "UPDATE customers SET email = 'bob@example.com' WHERE name = 'bob'") is None,
          "UPDATE to the row's own unchanged email is allowed")

    results = concurrent_inserts(dsn, "race@example.com")
    check(results.count(None) == 1 and all(r in (None, DUP_CONSTRAINT) for r in results),
          f"10 concurrent inserts of one new address: exactly one succeeds ({results})")

    # Stage 3: unique index must fail while duplicates exist, leaving an INVALID index
    r = psql_file(dsn, "migrations/0003_email_unique_index.sql", expect_failure=True)
    check(r.returncode != 0 and "is duplicated" in r.stderr, "0003 fails while duplicates exist")
    invalid = q1(dsn, """SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
                         WHERE c.relname = 'customers_email_key' AND NOT i.indisvalid""")
    check(invalid == 1, "failed build leaves exactly one INVALID customers_email_key index")
    with psycopg.connect(dsn, autocommit=True) as c:  # recovery step from ROLLOUT.md
        c.execute("DROP INDEX CONCURRENTLY customers_email_key")

    # Cleanup (test-only simulation of approved resolutions)
    psql_file(dsn, "tests/simulated_cleanup.sql")
    check(q1(dsn, """SELECT count(*) FROM (SELECT email FROM customers
                     WHERE email IS NOT NULL GROUP BY email HAVING count(*) > 1) g""") == 0,
          "after simulated cleanup: zero exact conflict groups")
    check(q1(dsn, "SELECT count(*) FROM customer_email_changes") == 6,
          "every cleanup change is recorded in customer_email_changes")

    # Stage 4: index, constraint, teardown
    psql_file(dsn, "migrations/0003_email_unique_index.sql")
    check(q1(dsn, """SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
                     WHERE c.relname = 'customers_email_key' AND i.indisvalid""") == 1,
          "0003 builds a valid unique index")
    psql_file(dsn, "migrations/0004_email_unique_constraint.sql")
    psql_file(dsn, "migrations/0005_drop_email_lookup_index.sql")
    check(q1(dsn, """SELECT count(*) FROM pg_constraint WHERE conname = 'customers_email_key'
                     AND contype = 'u'""") == 1, "named UNIQUE constraint customers_email_key exists")
    check(q1(dsn, "SELECT count(*) FROM pg_trigger WHERE tgname = 'customers_email_guard' AND NOT tgisinternal") == 0,
          "guard trigger removed")
    check(q1(dsn, "SELECT count(*) FROM pg_class WHERE relname = 'customers_email_lookup_idx'") == 0,
          "redundant lookup index removed")
    check(try_exec(dsn, INSERT, ("final-dup", "dup@example.com")) == DUP_CONSTRAINT,
          "constraint rejects duplicate with constraint name customers_email_key")
    check(try_exec(dsn, INSERT, ("final-null", None)) is None, "NULLs still allowed after constraint")
    check(try_exec(dsn, INSERT, ("final-case", "DUP@example.com")) is None,
          "case variant still allowed after constraint (exact rule)")
    results = concurrent_inserts(dsn, "race2@example.com")
    check(results.count(None) == 1 and all(r in (None, DUP_CONSTRAINT) for r in results),
          f"concurrent inserts after constraint: exactly one succeeds ({results})")

    print("\nALL CHECKS PASSED")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
