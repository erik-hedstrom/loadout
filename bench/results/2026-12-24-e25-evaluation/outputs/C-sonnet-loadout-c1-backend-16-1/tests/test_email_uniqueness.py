"""Runs against a throwaway database that this file creates and drops.

    TEST_ADMIN_URL=postgresql://postgres:test@localhost:55432/postgres python -m pytest tests -v

TEST_ADMIN_URL must point at a disposable server, never production.
"""
import os
import sys
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import psycopg
import pytest
from psycopg import errors
from psycopg.conninfo import make_conninfo

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "sample_app"
sys.path[:0] = [str(APP), str(ROOT / "cleanup")]
import apply_cleanup  # noqa: E402
import customers  # noqa: E402

ADMIN = os.environ.get("TEST_ADMIN_URL")
pytestmark = pytest.mark.skipif(not ADMIN, reason="TEST_ADMIN_URL not set")
RULES = ["trim_exact", "domain_ci", "full_ci"]
INSERT = "INSERT INTO customers (tenant_id, email, name) VALUES (%s, %s, 'T')"


def run(conn, relative):
    conn.execute((ROOT / relative).read_text(encoding="utf-8"))


def migrate(conn, *names):
    for name in names:
        run(conn, f"sample_app/migrations/{name}.sql")


@pytest.fixture
def url():
    name = f"email_test_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(ADMIN, autocommit=True) as admin:
        admin.execute(f"CREATE DATABASE {name}")
    try:
        target = make_conninfo(ADMIN, dbname=name)
        with psycopg.connect(target, autocommit=True) as conn:
            migrate(conn, "001_init")
            run(conn, "sample_app/seed.sql")
        yield target
    finally:
        with psycopg.connect(ADMIN, autocommit=True) as admin:
            admin.execute(f"DROP DATABASE {name} WITH (FORCE)")


@pytest.fixture
def conn(url):
    with psycopg.connect(url, autocommit=True) as c:
        yield c


def expand(conn, rule):
    migrate(conn, f"rules/002_email_key__{rule}", "003_email_lookup_index", "004_email_duplicate_guard")


def resolve_all(conn, rule):
    ids = {"trim_exact": [2, 8], "domain_ci": [2, 4, 8], "full_ci": [2, 4, 8]}[rule]
    rows = []
    for cid in ids:
        email = conn.execute("SELECT email FROM customers WHERE id = %s", (cid,)).fetchone()[0]
        rows.append(dict(customer_id=str(cid), tenant_id="1", action="clear_email",
                         expected_email=email, new_email="", approved_by="test"))
    if rule == "full_ci":  # 6 has a login, so it gets a new address instead
        rows.append(dict(customer_id="6", tenant_id="1", action="set_email",
                         expected_email="cara@example.com", new_email="cara.m@example.com",
                         approved_by="test"))
    apply_cleanup.apply_plan(conn, rows, commit=True)


def test_audit_counts_and_nulls(conn):
    cur = conn.execute((ROOT / "audit/duplicate_audit.sql").read_text(encoding="utf-8"))
    results = []
    while True:
        if cur.description:
            results.append(cur.fetchall())
        if not cur.nextset():
            break
    summary = {(r, s): (g, n) for r, s, g, n in results[0]}
    assert summary == {
        ("trim_exact", "tenant"): (2, 4), ("trim_exact", "global"): (2, 5),
        ("domain_ci", "tenant"): (3, 6), ("domain_ci", "global"): (3, 7),
        ("full_ci", "tenant"): (4, 8), ("full_ci", "global"): (4, 9),
    }
    assert results[2] == [(2, 2)]


@pytest.mark.parametrize("rule", RULES)
def test_function_matches_audit_grouping(conn, rule):
    migrate(conn, f"rules/002_email_key__{rule}")
    groups = conn.execute(
        "SELECT count(*) FROM (SELECT 1 FROM customers WHERE customer_email_key(email) IS NOT NULL"
        " GROUP BY tenant_id, customer_email_key(email) HAVING count(*) > 1) g").fetchone()[0]
    assert groups == {"trim_exact": 2, "domain_ci": 3, "full_ci": 4}[rule]


@pytest.mark.parametrize("rule", RULES)
def test_guard_blocks_new_duplicates_and_variants(conn, rule):
    expand(conn, rule)
    for email in ["ana@example.com", " ana@example.com\t"]:
        with pytest.raises(errors.UniqueViolation):
            conn.execute(INSERT, (1, email))
    conn.execute(INSERT, (2, "new@example.com"))
    conn.execute(INSERT, (1, "new@example.com"))  # other tenant
    for blank in [None, None, "", "  "]:
        conn.execute(INSERT, (1, blank))
    conn.execute("UPDATE customers SET name = 'x', email = email WHERE id = 2")  # legacy row
    with pytest.raises(errors.UniqueViolation):
        conn.execute("UPDATE customers SET email = 'ana@example.com' WHERE id = 7")


@pytest.mark.parametrize("rule,domain_blocked,local_blocked", [
    ("trim_exact", False, False), ("domain_ci", True, False), ("full_ci", True, True)])
def test_case_variants(conn, rule, domain_blocked, local_blocked):
    expand(conn, rule)
    conn.execute(INSERT, (1, "Zed@example.com"))
    for email, blocked in [("Zed@EXAMPLE.com", domain_blocked), ("zed@example.com", local_blocked)]:
        if blocked:
            with pytest.raises(errors.UniqueViolation):
                conn.execute(INSERT, (1, email))
        else:
            conn.execute(INSERT, (1, email))


def test_guard_refuses_repeatable_read(url, conn):
    expand(conn, "domain_ci")
    with psycopg.connect(url) as other:
        other.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
        with pytest.raises(errors.FeatureNotSupported):
            other.execute(INSERT, (1, "rr@example.com"))


@pytest.mark.parametrize("phase", ["guard", "index"])
def test_second_writer_waits_then_fails(url, conn, phase):
    expand(conn, "domain_ci")
    if phase == "index":
        resolve_all(conn, "domain_ci")
        migrate(conn, "005_email_unique_index", "006_drop_email_guard", "007_drop_lookup_index")
    with psycopg.connect(url) as first, psycopg.connect(url) as second, ThreadPoolExecutor(1) as pool:
        second.execute("SET statement_timeout = '15s'")  # a failed assert cannot hang the run
        second.commit()
        first.execute(INSERT, (1, "race@example.com"))
        future = pool.submit(second.execute, INSERT, (1, "race@EXAMPLE.com"))
        with pytest.raises(TimeoutError):
            future.result(timeout=1)
        first.commit()
        with pytest.raises(errors.UniqueViolation):
            future.result(timeout=10)
        second.rollback()


@pytest.mark.parametrize("phase", ["guard", "index"])
def test_concurrent_app_checkouts_create_one_row(url, conn, phase):
    expand(conn, "domain_ci")
    if phase == "index":
        resolve_all(conn, "domain_ci")
        migrate(conn, "005_email_unique_index", "006_drop_email_guard")
    barrier = threading.Barrier(8)

    def worker(_):
        with psycopg.connect(url, autocommit=True) as c:
            barrier.wait(timeout=10)
            return customers.guest_checkout_customer(c, 1, "rush@example.com", "R")

    with ThreadPoolExecutor(8) as pool:
        ids = set(pool.map(worker, range(8)))
    assert len(ids) == 1


def test_app_paths(conn):
    expand(conn, "domain_ci")
    with pytest.raises(customers.EmailTaken):
        customers.signup(conn, 1, "ana@EXAMPLE.com", "A", "h")
    with pytest.raises(customers.EmailTaken):
        customers.update_email(conn, 1, 7, "ana@example.com")
    with pytest.raises(customers.AmbiguousEmail):
        customers.guest_checkout_customer(conn, 1, "Ben@EXAMPLE.COM", "B")
    inserted, skipped = customers.import_customers(
        conn, 1, [("imp@example.com", "I"), ("imp@Example.com", "J"), ("  ", "K")])
    assert (len(inserted), skipped) == (2, [2])
    assert customers.login(conn, 1, "ana@Example.com", lambda h: h == "pw-ana") == 1
    assert customers.login(conn, 1, "cara@example.com", lambda h: h == "pw-cara") is None


def test_index_fails_safely_with_duplicates(conn):
    expand(conn, "domain_ci")
    with pytest.raises(errors.UniqueViolation):
        migrate(conn, "005_email_unique_index")
    valid = conn.execute("SELECT indisvalid FROM pg_index WHERE indexrelid ="
                         " 'customers_tenant_email_key_uq'::regclass").fetchone()[0]
    assert valid is False
    with pytest.raises(errors.RaiseException):
        migrate(conn, "006_drop_email_guard")
    conn.execute("ROLLBACK")
    conn.execute("DROP INDEX CONCURRENTLY customers_tenant_email_key_uq")


def test_cleanup_is_dry_by_default_and_atomic(conn):
    expand(conn, "domain_ci")
    good = dict(customer_id="2", tenant_id="1", action="clear_email",
                expected_email="ana@example.com", new_email="", approved_by="test")
    apply_cleanup.apply_plan(conn, [good])
    unapproved = dict(good, customer_id="8", approved_by="")
    with_login = dict(good, customer_id="6", expected_email="cara@example.com")
    stale = dict(good, expected_email="old@example.com")
    for bad in [unapproved, with_login, stale]:
        with pytest.raises(apply_cleanup.Rejected):
            apply_cleanup.apply_plan(conn, [good, bad], commit=True)
    assert conn.execute("SELECT email FROM customers WHERE id = 2").fetchone()[0] == "ana@example.com"


@pytest.mark.parametrize("rule", RULES)
def test_full_rollout(conn, rule):
    expand(conn, rule)
    resolve_all(conn, rule)
    migrate(conn, "005_email_unique_index", "006_drop_email_guard", "007_drop_lookup_index")
    with pytest.raises(errors.UniqueViolation):
        conn.execute(INSERT, (1, "ana@example.com"))
    assert conn.execute("SELECT count(*) FROM customers").fetchone()[0] == 13
    assert conn.execute("SELECT count(*) FROM orders").fetchone()[0] == 4
