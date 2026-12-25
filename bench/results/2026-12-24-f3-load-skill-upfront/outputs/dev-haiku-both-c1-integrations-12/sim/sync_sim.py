"""
Control-flow test for the PostgreSQL -> BigQuery nightly sync design.

SQLite stands in for BOTH PostgreSQL (source) and BigQuery (target).
The SQL below is SQLite, not BigQuery. The BigQuery equivalents are in ../sql/.
What is tested here is the control flow:
  watermark + lookback window, staging, key-set deletes, delete guard,
  reconciliation inside the apply transaction, checkpoint only on commit,
  retry after an interrupted run, and idempotent re-runs.

Run:  python sync_sim.py
"""
import hashlib
import sqlite3
from datetime import datetime, timedelta

ENTITY = "orders"
FMT = "%Y-%m-%dT%H:%M:%S"
LOOKBACK = timedelta(hours=6)   # must exceed the longest source transaction
MAX_DELETE_RATIO = 0.05         # refuse to apply if more than 5% of target would be deleted...
DELETE_GUARD_FLOOR = 100        # ...but only when more than this many rows would go (ratio is noise on tiny tables)
MIN_SOURCE_ROWS = 1             # refuse to apply if source returns no keys

SOURCE_DDL = """
CREATE TABLE orders (
  order_id     INTEGER PRIMARY KEY,
  customer_id  INTEGER NOT NULL,
  total_cents  INTEGER NOT NULL,
  order_status TEXT    NOT NULL,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);
"""

TARGET_DDL = """
CREATE TABLE bq_orders (
  order_id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL, total_cents INTEGER NOT NULL,
  order_status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  row_hash TEXT NOT NULL
);
CREATE TABLE stg_orders_changes (
  run_id TEXT NOT NULL, order_id INTEGER NOT NULL, customer_id INTEGER, total_cents INTEGER,
  order_status TEXT, created_at TEXT, updated_at TEXT, row_hash TEXT
);
CREATE TABLE stg_orders_keys (run_id TEXT NOT NULL, order_id INTEGER NOT NULL);
"""

CONTROL_DDL = """
CREATE TABLE sync_checkpoints (
  entity TEXT, run_id TEXT, status TEXT, watermark TEXT,
  rows_upserted INTEGER, rows_deleted INTEGER, recorded_at TEXT
);
CREATE TABLE sync_runs (run_id TEXT, entity TEXT, status TEXT, detail TEXT);
"""

UPSERT_SQL = """
INSERT INTO bq_orders (order_id, customer_id, total_cents, order_status, created_at, updated_at, row_hash)
SELECT order_id, customer_id, total_cents, order_status, created_at, updated_at, row_hash
FROM stg_orders_changes
WHERE run_id = ?
ON CONFLICT(order_id) DO UPDATE SET
  customer_id = excluded.customer_id,
  total_cents = excluded.total_cents,
  order_status = excluded.order_status,
  created_at = excluded.created_at,
  updated_at = excluded.updated_at,
  row_hash = excluded.row_hash
WHERE bq_orders.row_hash <> excluded.row_hash
"""

DELETE_CANDIDATES_SQL = """
SELECT COUNT(*) FROM bq_orders t
WHERE NOT EXISTS (SELECT 1 FROM stg_orders_keys k WHERE k.run_id = ? AND k.order_id = t.order_id)
"""

DELETE_SQL = """
DELETE FROM bq_orders
WHERE NOT EXISTS (SELECT 1 FROM stg_orders_keys k WHERE k.run_id = ? AND k.order_id = bq_orders.order_id)
"""

SELECT_SOURCE_SQL = """
SELECT order_id, customer_id, total_cents, order_status, created_at, updated_at
FROM orders ORDER BY order_id
"""


class Interrupted(Exception):
    """Simulated crash (process killed, network drop)."""


class GuardTripped(Exception):
    """A safety check refused to apply changes."""


def row_hash(r):
    return hashlib.md5("|".join(str(x) for x in r).encode()).hexdigest()


def hash_int(h):
    return int(h[:8], 16)


def get_watermark(dst):
    # Only APPLIED checkpoints count. Staged or failed runs never move the watermark.
    return dst.execute(
        "SELECT MAX(watermark) FROM sync_checkpoints WHERE entity = ? AND status = 'APPLIED'",
        (ENTITY,),
    ).fetchone()[0]


def log(dst, run_id, status, detail=""):
    dst.execute("INSERT INTO sync_runs VALUES (?, ?, ?, ?)", (run_id, ENTITY, status, detail))


def extract(src, watermark):
    """Stands in for one REPEATABLE READ snapshot in PostgreSQL."""
    all_rows = src.execute(SELECT_SOURCE_SQL).fetchall()
    if watermark is None:
        changes = all_rows  # initial load or forced full reload
    else:
        lower = (datetime.strptime(watermark, FMT) - LOOKBACK).strftime(FMT)
        changes = [r for r in all_rows if r[5] >= lower]  # updated_at >= lower bound
    keys = [r[0] for r in all_rows]
    # Reconciliation aggregates from the same snapshot: count, sum(total), checksum of row hashes.
    agg = (
        len(all_rows),
        sum(r[2] for r in all_rows),
        sum(hash_int(row_hash(r)) for r in all_rows),
    )
    return changes, keys, agg


def stage(dst, run_id, changes, keys):
    ids = [r[0] for r in changes]
    if len(ids) != len(set(ids)):
        raise RuntimeError("duplicate primary keys in extract; refusing to stage")
    dst.execute("DELETE FROM stg_orders_changes WHERE run_id = ?", (run_id,))
    dst.execute("DELETE FROM stg_orders_keys WHERE run_id = ?", (run_id,))
    dst.executemany(
        "INSERT INTO stg_orders_changes VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [(run_id, *r, row_hash(r)) for r in changes],
    )
    dst.executemany("INSERT INTO stg_orders_keys VALUES (?, ?)", [(run_id, k) for k in keys])


def reconcile_target(dst):
    cnt, tot = dst.execute("SELECT COUNT(*), COALESCE(SUM(total_cents), 0) FROM bq_orders").fetchone()
    chk = sum(hash_int(h) for (h,) in dst.execute("SELECT row_hash FROM bq_orders"))
    return (cnt, tot, chk)


def apply(dst, run_id, agg, now, fail_at=None):
    """Single transaction: guards, MERGE-equivalent, delete, reconcile, checkpoint."""
    dst.execute("BEGIN")
    try:
        staged_keys = dst.execute(
            "SELECT COUNT(*) FROM stg_orders_keys WHERE run_id = ?", (run_id,)
        ).fetchone()[0]
        if staged_keys < MIN_SOURCE_ROWS:
            raise GuardTripped("source returned no keys; refusing to delete anything")

        n_target = dst.execute("SELECT COUNT(*) FROM bq_orders").fetchone()[0]
        n_pending = dst.execute(DELETE_CANDIDATES_SQL, (run_id,)).fetchone()[0]
        if n_pending > DELETE_GUARD_FLOOR and n_pending > MAX_DELETE_RATIO * n_target:
            raise GuardTripped(f"would delete {n_pending} of {n_target} rows; over {MAX_DELETE_RATIO:.0%}")

        n_up = dst.execute(UPSERT_SQL, (run_id,)).rowcount
        n_del = dst.execute(DELETE_SQL, (run_id,)).rowcount

        if fail_at == "before_commit":
            raise Interrupted("simulated crash before commit")

        got = reconcile_target(dst)
        if got != agg:
            raise GuardTripped(f"reconcile mismatch: source={agg} target={got}")

        dst.execute(
            "INSERT INTO sync_checkpoints VALUES (?, ?, 'APPLIED', ?, ?, ?, ?)",
            (ENTITY, run_id, now, n_up, n_del, now),
        )
        dst.execute("COMMIT")
        return n_up, n_del
    except BaseException:
        dst.execute("ROLLBACK")
        raise


def run_sync(src, dst, run_id, now, fail_at=None, force_full=False):
    log(dst, run_id, "STARTED", f"now={now} force_full={force_full}")
    try:
        wm = None if force_full else get_watermark(dst)
        changes, keys, agg = extract(src, wm)
        stage(dst, run_id, changes, keys)
        if fail_at == "after_stage":
            raise Interrupted("simulated crash after staging")
        n_up, n_del = apply(dst, run_id, agg, now, fail_at)
    except Exception as e:
        log(dst, run_id, "FAILED", f"{type(e).__name__}: {e}")
        raise
    log(dst, run_id, "APPLIED", f"upserted={n_up} deleted={n_del} watermark={now}")
    return n_up, n_del


# ---------- test harness ----------

def ts(day, hhmm):
    return f"2026-12-{day}T{hhmm}:00"


def new_env():
    src = sqlite3.connect(":memory:", isolation_level=None)
    src.executescript(SOURCE_DDL)
    dst = sqlite3.connect(":memory:", isolation_level=None)
    dst.executescript(TARGET_DDL + CONTROL_DDL)
    return src, dst


def seed(src):
    src.executemany(
        "INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?)",
        [
            (1, 10, 2500, "paid", ts("23", "01:00"), ts("23", "01:00")),
            (2, 11, 4000, "paid", ts("23", "01:05"), ts("23", "01:05")),
            (3, 10, 1200, "paid", ts("23", "01:10"), ts("23", "01:10")),
        ],
    )


def target_state(dst):
    return dst.execute(
        "SELECT order_id, total_cents, order_status FROM bq_orders ORDER BY order_id"
    ).fetchall()


def scenario_main():
    print("== Scenario 1: insert, update, delete, interrupted run, retry, duplicate run ==")
    src, dst = new_env()
    seed(src)

    print("Run 1 (initial load)")
    assert run_sync(src, dst, "run-001", ts("23", "02:00")) == (3, 0)
    print("  target:", target_state(dst))
    assert target_state(dst) == [(1, 2500, "paid"), (2, 4000, "paid"), (3, 1200, "paid")]

    # Day-time source activity: insert, update (with updated_at bump), hard delete.
    src.execute("INSERT INTO orders VALUES (4, 12, 900, 'paid', ?, ?)", (ts("23", "10:00"), ts("23", "10:00")))
    src.execute("UPDATE orders SET order_status = 'shipped', updated_at = ? WHERE order_id = 2", (ts("23", "10:05"),))
    src.execute("DELETE FROM orders WHERE order_id = 3")
    print("Source changes: insert 4, update 2 -> shipped, delete 3")

    print("Run 2 (interrupted before commit)")
    try:
        run_sync(src, dst, "run-002", ts("24", "02:00"), fail_at="before_commit")
        raise AssertionError("expected Interrupted")
    except Interrupted as e:
        print("  interrupted:", e)
    assert target_state(dst) == [(1, 2500, "paid"), (2, 4000, "paid"), (3, 1200, "paid")], "rollback failed"
    assert get_watermark(dst) == ts("23", "02:00"), "watermark advanced on a failed run"
    print("  target unchanged, watermark still", get_watermark(dst))

    print("Run 2 retry (new run id, same unchanged watermark)")
    assert run_sync(src, dst, "run-002-retry", ts("24", "02:30")) == (2, 1)
    print("  target:", target_state(dst))
    assert target_state(dst) == [(1, 2500, "paid"), (2, 4000, "shipped"), (4, 900, "paid")]

    print("Run 3 (duplicate processing of the same window)")
    assert run_sync(src, dst, "run-003", ts("24", "02:45")) == (0, 0)
    print("  no-op: 0 upserts, 0 deletes")
    assert target_state(dst) == [(1, 2500, "paid"), (2, 4000, "shipped"), (4, 900, "paid")]

    print("Checkpoints:")
    for r in dst.execute("SELECT run_id, status, watermark, rows_upserted, rows_deleted FROM sync_checkpoints"):
        print("  ", r)
    print("Run log:")
    for r in dst.execute("SELECT run_id, status, detail FROM sync_runs"):
        print("  ", r)


def scenario_missed_bump():
    print("\n== Scenario 2: source update that does NOT bump updated_at ==")
    src, dst = new_env()
    seed(src)
    run_sync(src, dst, "run-001", ts("23", "02:00"))
    # A quiet successful run moves the watermark past order 2's old updated_at,
    # so the 6h lookback no longer covers it.
    assert run_sync(src, dst, "run-002", ts("24", "02:00")) == (0, 0)
    src.execute("UPDATE orders SET total_cents = 4500 WHERE order_id = 2")  # no updated_at bump
    try:
        run_sync(src, dst, "run-003", ts("24", "03:00"))
        raise AssertionError("expected reconcile failure")
    except GuardTripped as e:
        print("  caught:", e)
    assert get_watermark(dst) == ts("24", "02:00")
    assert target_state(dst)[1] == (2, 4000, "paid")
    print("  watermark held; target still stale (reconcile checksum caught it)")

    print("  forced full reload")
    assert run_sync(src, dst, "run-003-full", ts("24", "03:10"), force_full=True) == (1, 0)
    assert target_state(dst)[1] == (2, 4500, "paid")
    print("  target fixed:", target_state(dst))


def scenario_empty_source():
    print("\n== Scenario 3: source outage returns zero rows ==")
    src, dst = new_env()
    seed(src)
    run_sync(src, dst, "run-001", ts("23", "02:00"))
    src.execute("DELETE FROM orders")
    try:
        run_sync(src, dst, "run-002", ts("24", "02:00"))
        raise AssertionError("expected guard")
    except GuardTripped as e:
        print("  caught:", e)
    assert len(target_state(dst)) == 3
    print("  target still has 3 rows; nothing deleted")


if __name__ == "__main__":
    scenario_main()
    scenario_missed_bump()
    scenario_empty_source()
    print("\nALL CHECKS PASSED")
