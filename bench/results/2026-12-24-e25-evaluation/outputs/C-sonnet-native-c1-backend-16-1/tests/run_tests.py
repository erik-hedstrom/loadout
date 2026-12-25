"""End-to-end test in a throwaway PostgreSQL container. Never connects to any other database.

    pip install "psycopg[binary]"
    python tests/run_tests.py          (needs Docker running)
"""
import os
import secrets
import subprocess
import sys
import threading
import time
from pathlib import Path

import psycopg
from psycopg import errors

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app"))
import customers as app  # noqa: E402

NAME = "email-uniq-test-" + secrets.token_hex(4)
PASSWORD = secrets.token_hex(8)
IMAGE = os.environ.get("PG_IMAGE", "postgres:16")


def sh(*args, check=True):
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8")
    if check and r.returncode:
        raise RuntimeError(f"{' '.join(args)}\n{r.stdout}\n{r.stderr}")
    return r


def psql(*files, check=True, variables=()):
    args = ["docker", "exec", NAME, "psql", "-U", "postgres", "-X", "-v", "ON_ERROR_STOP=1"]
    for v in variables:
        args += ["-v", v]
    for f in files:
        args += ["-f", "/work/" + f]
    print("$ psql", " ".join(files), *variables)
    return sh(*args, check=check)


def check(label, condition):
    if not condition:
        raise AssertionError(label)
    print("  PASS", label)


def expect(exc_type, label, fn):
    try:
        fn()
    except exc_type:
        print("  PASS", label)
        return
    raise AssertionError(f"{label}: expected {exc_type.__name__}")


def scalar(db, sql, *params):
    return db.execute(sql, params or None).fetchone()[0]


INSERT = "INSERT INTO customers (tenant_id, email) VALUES (%s, %s)"


def race(connect, first, second, finish_first):
    """A inserts and stays open; B must wait, then succeed or fail depending on A."""
    a, b, monitor, result = connect(), connect(), connect(), []

    def run_b():
        try:
            b.execute(INSERT, (1, second))
            result.append("inserted")
        except errors.UniqueViolation:
            result.append("rejected")
        except Exception as exc:
            result.append(repr(exc))

    a.execute("BEGIN")
    a.execute(INSERT, (1, first))
    t = threading.Thread(target=run_b)
    t.start()
    waiting = False
    for _ in range(100):
        row = monitor.execute("SELECT wait_event_type FROM pg_stat_activity WHERE pid=%s",
                              (b.info.backend_pid,)).fetchone()
        if row and row[0] == "Lock":
            waiting = True
            break
        time.sleep(0.05)
    a.execute(finish_first)
    t.join(10)
    for c in (a, b, monitor):
        c.close()
    check(f"second writer blocked behind first ({first})", waiting)
    return result[0] if result else "hung"


def stampede(connect, local, n=12):
    barrier, results = threading.Barrier(n), []

    def worker(i):
        with connect() as c:
            email = f"{local.upper() if i % 2 else local}@example.com"
            barrier.wait()
            try:
                c.execute(INSERT, (1, email))
                results.append("ok")
            except errors.UniqueViolation:
                results.append("dup")
            except Exception as exc:
                results.append(repr(exc))

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(n)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(30)
    check(f"{n} simultaneous inserts -> exactly 1 wins ({local}): {results}",
          results.count("ok") == 1 and results.count("dup") == n - 1)


def behaviour(connect, db, phase):
    """Checks that must hold in both the guard phase and the final index phase."""
    print(f"-- behaviour: {phase}")
    expect(errors.UniqueViolation, "case variant rejected", lambda: db.execute(INSERT, (1, "ANA@example.com")))
    expect(errors.UniqueViolation, "padded variant rejected", lambda: db.execute(INSERT, (1, "  ana@example.com\t")))
    for value in (None, None, "", "  "):
        db.execute(INSERT, (1, value))
    print("  PASS repeated NULL / blank allowed")
    db.execute(INSERT, (2, f"dee-{phase}@example.com"))
    db.execute(INSERT, (1, f"dee-{phase}@example.com"))
    print("  PASS same address allowed in another tenant")
    check("race, first commits -> rejected",
          race(connect, f"race-{phase}@x.test", f"RACE-{phase}@x.test", "COMMIT") == "rejected")
    check("race, first rolls back -> inserted",
          race(connect, f"undo-{phase}@x.test", f"UNDO-{phase}@x.test", "ROLLBACK") == "inserted")
    stampede(connect, f"stampede-{phase}")
    expect(app.EmailTaken, "app signup maps the error",
           lambda: app.signup(db, 1, "Ana@example.com", "h"))
    expect(app.EmailTaken, "app change_email maps the error",
           lambda: app.change_email(db, 13, "ANA@EXAMPLE.COM"))
    made, rejected = app.import_rows(db, 1, [(f"imp-{phase}@x.test", "a"), ("ana@example.com", "b")])
    check("import keeps good rows, reports bad", len(made) == 1 and rejected == [2])
    check("guest checkout reuses customer by key",
          app.guest_checkout(db, 1, "DEE@example.com", 10) == 13)
    fresh = app.signup(db, 1, f"login-{phase}@x.test", "h-new")
    check("login works with case variant",
          app.login(db, 1, f"LOGIN-{phase}@x.test", "p", lambda p, h: h == "h-new") == fresh)
    new = app.oauth_sign_in(db, 1, "google", f"sub-{phase}", f"oauth-{phase}@x.test")
    check("oauth sign-in is idempotent",
          app.oauth_sign_in(db, 1, "google", f"sub-{phase}", f"oauth-{phase}@x.test") == new)
    expect(app.EmailTaken, "oauth does not auto-link by email",
           lambda: app.oauth_sign_in(db, 1, "google", f"other-{phase}", "ana@example.com"))
    expect(app.EmailTaken, "restore of conflicting archived row rejected",
           lambda: app.restore_customer(db, 17))


def main():
    sh("docker", "run", "-d", "--rm", "--name", NAME, "-e", f"POSTGRES_PASSWORD={PASSWORD}",
       "-p", "127.0.0.1::5432", IMAGE)
    try:
        for _ in range(60):
            # -h 127.0.0.1 ignores the socket-only temporary server used during init
            if sh("docker", "exec", NAME, "pg_isready", "-h", "127.0.0.1", "-U", "postgres",
                  check=False).returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("PostgreSQL did not start")
        sh("docker", "cp", str(ROOT) + os.sep + ".", f"{NAME}:/work")
        port = sh("docker", "port", NAME, "5432/tcp").stdout.strip().splitlines()[0].rsplit(":", 1)[1]
        dsn = f"host=127.0.0.1 port={port} user=postgres password={PASSWORD} dbname=postgres"

        def connect():
            return psycopg.connect(dsn, autocommit=True)

        psql("db/migrations/001_init.sql")
        psql("tests/seed.sql")
        db = connect()
        print(scalar(db, "SELECT version()"))
        snapshot = "SELECT md5(string_agg(c::text, '|' ORDER BY id)) FROM customers c"

        before = scalar(db, snapshot)
        out = psql("audit/duplicate_audit.sql").stdout
        print(out)
        check("audit changed nothing", scalar(db, snapshot) == before)

        psql("db/migrations/002_email_key_function.sql")
        psql("db/migrations/003_email_lookup_index.sql")
        groups = ("SELECT array_agg(ids ORDER BY ids[1]) FROM (SELECT array_agg(id ORDER BY id) ids"
                  " FROM customers WHERE deleted_at IS NULL AND customer_email_key(email) IS NOT NULL"
                  " GROUP BY tenant_id, customer_email_key(email) HAVING count(*) > 1) g")
        check("conflicting groups are {1,2} {3,4} {5,6}", scalar(db, groups) == [[1, 2], [3, 4], [5, 6]])

        print("-- app before the guard exists")
        check("ambiguous login refused",
              app.login(db, 1, "ANA@EXAMPLE.COM", "p", lambda p, h: True) is None)
        check("exact match still logs in legacy duplicate",
              app.login(db, 1, "ana@example.com", "p", lambda p, h: h == "h1") == 1)

        psql("db/migrations/004_email_guard_trigger.sql")
        db.execute("UPDATE customers SET email = email, name = 'x' WHERE id = 2")
        print("  PASS legacy duplicate row still editable")
        behaviour(connect, db, "guard")
        rr = connect()
        rr.execute("BEGIN ISOLATION LEVEL REPEATABLE READ")
        expect(errors.FeatureNotSupported, "guard refuses REPEATABLE READ email writes",
               lambda: rr.execute(INSERT, (1, "rr@x.test")))
        rr.close()

        print("-- unique index with duplicates present")
        check("005 preflight stops",
              psql("db/migrations/005_email_unique_index.sql", check=False).returncode != 0)
        check("no index left behind", scalar(db, "SELECT to_regclass('customers_email_key_uniq')::text") is None)
        expect(errors.UniqueViolation, "a raw concurrent build fails", lambda: db.execute(
            "CREATE UNIQUE INDEX CONCURRENTLY customers_email_key_uniq ON customers"
            " (tenant_id, customer_email_key(email)) WHERE deleted_at IS NULL"
            " AND customer_email_key(email) IS NOT NULL"))
        check("...leaving an INVALID index", scalar(
            db, "SELECT NOT indisvalid FROM pg_index WHERE indexrelid='customers_email_key_uniq'::regclass"))
        db.execute("DROP INDEX CONCURRENTLY customers_email_key_uniq")

        print("-- cleanup")
        files = ("cleanup/approved_actions.example.sql", "cleanup/apply_cleanup.sql")
        before = scalar(db, snapshot)
        psql(*files)
        check("dry run changed nothing", scalar(db, snapshot) == before)
        psql(*files, variables=("outcome=COMMIT",))
        check("no conflicting groups remain", scalar(db, groups) is None)
        check("stale approval is refused", psql(*files, check=False).returncode != 0)

        psql("db/migrations/005_email_unique_index.sql")
        psql("db/migrations/006_drop_email_guard.sql")
        behaviour(connect, db, "index")

        print("-- rollback")
        psql("db/rollback/rollback_email_uniqueness.sql")
        db.execute(INSERT, (1, "ana@example.com"))
        print("  PASS schema rollback removes enforcement")
        db.close()
        print("ALL TESTS PASSED")
    finally:
        sh("docker", "rm", "-f", NAME, check=False)


if __name__ == "__main__":
    main()
