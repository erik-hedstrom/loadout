"""Logic simulation of the nightly PostgreSQL -> BigQuery sync (orders table).

SQLite stands in for both databases so the control flow can be exercised on any
machine: watermark + overlap window, snapshot read, key-set delete detection,
staging, guarded apply inside one transaction, checkpoint advanced only on commit,
retry after an interrupted run, and a fencing check.

This is NOT a BigQuery test. The production apply step is sql/apply_changes.sql,
which has not been executed against BigQuery (no access from this workspace).

Run:  python -I sim/sync_sim.py
"""
import sqlite3

OVERLAP_S = 3600          # re-read window; must exceed the longest writer transaction
COLS = "id, customer_id, status, total_cents, updated_at"


class Injected(Exception):
    """Simulated crash between staging and commit."""


def make_source():
    src = sqlite3.connect(":memory:", isolation_level=None)  # autocommit
    src.execute(
        "CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL, "
        "status TEXT NOT NULL, total_cents INTEGER NOT NULL, updated_at INTEGER NOT NULL)"
    )
    return src


def make_target():
    tgt = sqlite3.connect(":memory:", isolation_level=None)  # explicit BEGIN/COMMIT
    tgt.executescript(
        """
        CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER, status TEXT,
                             total_cents INTEGER, updated_at INTEGER, synced_run_id TEXT);
        CREATE TABLE sync_state (table_name TEXT PRIMARY KEY, watermark INTEGER NOT NULL,
                                 last_run_id TEXT);
        CREATE TABLE sync_runs (run_id TEXT PRIMARY KEY, status TEXT NOT NULL,
                                window_start INTEGER, snapshot_at INTEGER,
                                rows_upserted INTEGER, rows_deleted INTEGER, error TEXT);
        INSERT INTO sync_state VALUES ('orders', 0, NULL);
        """
    )
    return tgt


def run_sync(src, tgt, run_id, now, fail_at=None, during_extract=None):
    # Lease: one writer at a time (production: single scheduler slot + this check).
    busy = tgt.execute("SELECT run_id FROM sync_runs WHERE status = 'running'").fetchall()
    if busy:
        raise RuntimeError(f"lease held by {busy}")

    (wm,) = tgt.execute("SELECT watermark FROM sync_state WHERE table_name = 'orders'").fetchone()
    window_start = max(0, wm - OVERLAP_S)
    tgt.execute("INSERT INTO sync_runs VALUES (?, 'running', ?, ?, NULL, NULL, NULL)",
                (run_id, window_start, now))
    try:
        # 1. Extract. One read stands in for a REPEATABLE READ READ ONLY transaction,
        #    so the key set and the changed rows come from the same snapshot.
        snapshot = src.execute(f"SELECT {COLS} FROM orders").fetchall()
        if not snapshot:
            raise RuntimeError("source returned 0 rows; refusing to apply")
        if during_extract:
            during_extract()  # concurrent writes land AFTER the snapshot; invisible here
        changed = [r for r in snapshot if r[4] >= window_start]
        keys = [(r[0],) for r in snapshot]

        # 2. Stage (production: run-scoped load jobs from GCS; lease makes names safe).
        tgt.execute("DROP TABLE IF EXISTS stg_orders")
        tgt.execute("DROP TABLE IF EXISTS stg_keys")
        tgt.execute("CREATE TABLE stg_orders (id INTEGER PRIMARY KEY, customer_id INTEGER, "
                    "status TEXT, total_cents INTEGER, updated_at INTEGER)")
        tgt.execute("CREATE TABLE stg_keys (id INTEGER PRIMARY KEY)")
        tgt.executemany("INSERT INTO stg_orders VALUES (?,?,?,?,?)", changed)
        tgt.executemany("INSERT INTO stg_keys VALUES (?)", keys)

        if fail_at == "after_stage":
            raise Injected("crash after staging, before commit")

        # 3. Guard: refuse suspicious delete volume (protects against a bad source read).
        (to_delete,) = tgt.execute(
            "SELECT COUNT(*) FROM orders WHERE id NOT IN (SELECT id FROM stg_keys)").fetchone()
        (total,) = tgt.execute("SELECT COUNT(*) FROM orders").fetchone()
        if to_delete > max(10, total // 100):
            raise RuntimeError(f"delete guard tripped: {to_delete} of {total} rows")

        # 4. Apply + checkpoint in ONE transaction. Either all of it commits or none does.
        tgt.execute("BEGIN IMMEDIATE")
        (cur_wm,) = tgt.execute(
            "SELECT watermark FROM sync_state WHERE table_name = 'orders'").fetchone()
        if cur_wm != wm:  # fencing: checkpoint moved since this run was planned
            raise RuntimeError("fenced: checkpoint moved since this run was planned")
        upserted = tgt.execute(
            f"""INSERT INTO orders ({COLS}, synced_run_id)
                SELECT {COLS}, ? FROM stg_orders WHERE 1
                ON CONFLICT(id) DO UPDATE SET
                  customer_id = excluded.customer_id, status = excluded.status,
                  total_cents = excluded.total_cents, updated_at = excluded.updated_at,
                  synced_run_id = excluded.synced_run_id
                WHERE excluded.updated_at >= orders.updated_at""",
            (run_id,)).rowcount
        deleted = tgt.execute(
            "DELETE FROM orders WHERE id NOT IN (SELECT id FROM stg_keys)").rowcount
        tgt.execute("UPDATE sync_state SET watermark = ?, last_run_id = ? WHERE table_name = 'orders'",
                    (now, run_id))
        tgt.execute("UPDATE sync_runs SET status = 'success', rows_upserted = ?, rows_deleted = ? "
                    "WHERE run_id = ?", (upserted, deleted, run_id))
        tgt.execute("COMMIT")
    except BaseException as exc:
        if tgt.in_transaction:
            tgt.execute("ROLLBACK")
        tgt.execute("UPDATE sync_runs SET status = 'failed', error = ? WHERE run_id = ?",
                    (f"{type(exc).__name__}: {exc}", run_id))
        raise
    return upserted, deleted


def rows(conn, sql):
    return sorted(conn.execute(sql).fetchall())


def assert_matches(src, tgt, label):
    s, t = rows(src, f"SELECT {COLS} FROM orders"), rows(tgt, f"SELECT {COLS} FROM orders")
    assert s == t, f"{label}: MISMATCH\n  source={s}\n  target={t}"
    print(f"  OK  {label}: target == source ({len(s)} rows)")


def watermark(tgt):
    return tgt.execute("SELECT watermark FROM sync_state").fetchone()[0]


def run_status(tgt, run_id):
    return tgt.execute("SELECT status FROM sync_runs WHERE run_id = ?", (run_id,)).fetchone()[0]


def main():
    src, tgt = make_source(), make_target()
    # Timestamps are epoch seconds (stand-in for timestamptz from the source clock).
    src.executemany("INSERT INTO orders VALUES (?,?,?,?,?)", [
        (100, 1, "pending", 4500, 1000),
        (101, 2, "pending", 1200, 1000),
    ])

    print("1. Initial load (watermark 0 => full extract, same code path)")
    run_sync(src, tgt, "init", now=2000)
    assert_matches(src, tgt, "initial load")
    assert watermark(tgt) == 2000

    print("2. Day-1 changes: insert 102, update 100 (bumps updated_at), hard-delete 101")
    src.execute("INSERT INTO orders VALUES (102, 3, 'pending', 999, 2500)")
    src.execute("UPDATE orders SET status = 'shipped', updated_at = 2600 WHERE id = 100")
    src.execute("DELETE FROM orders WHERE id = 101")  # no updated_at change can reveal this

    print("3. nightly-1 crashes after staging, before commit")
    try:
        run_sync(src, tgt, "nightly-1", now=3000, fail_at="after_stage")
        raise AssertionError("expected injected failure")
    except Injected as exc:
        print(f"  interrupted: {exc}")
    assert watermark(tgt) == 2000, "checkpoint must not move on failure"
    assert rows(tgt, "SELECT id, status FROM orders") == [(100, "pending"), (101, "pending")], \
        "nothing may be applied on failure"
    assert run_status(tgt, "nightly-1") == "failed"
    print("  OK  checkpoint still 2000, target untouched, run logged as failed")

    print("4. nightly-2 retry (fresh snapshot, same window logic)")
    up, de = run_sync(src, tgt, "nightly-2", now=3100)
    print(f"  upserted={up} deleted={de}")
    assert_matches(src, tgt, "after retry")
    assert watermark(tgt) == 3100 and run_status(tgt, "nightly-2") == "success"
    assert rows(tgt, "SELECT id FROM orders") == [(100,), (102,)], "101 must be deleted"

    print("5. Write lands during extraction (after snapshot) => picked up next run")
    run_sync(src, tgt, "nightly-3", now=3200,
             during_extract=lambda: src.execute(
                 "INSERT INTO orders VALUES (103, 1, 'pending', 700, 3150)"))
    assert rows(tgt, "SELECT id FROM orders") == [(100,), (102,)], "103 not in snapshot"
    assert watermark(tgt) == 3200
    print("  OK  nightly-3 committed snapshot without row 103")

    print("6. nightly-4 (no new writes) picks up 103 via overlap window; re-run is idempotent")
    run_sync(src, tgt, "nightly-4", now=3300)
    assert_matches(src, tgt, "nightly-4")
    run_sync(src, tgt, "nightly-5", now=3400)  # replay with no new source changes
    assert_matches(src, tgt, "idempotent replay nightly-5")

    print("\nRun log:")
    for r in tgt.execute("SELECT run_id, status, window_start, snapshot_at, rows_upserted, "
                         "rows_deleted, error FROM sync_runs ORDER BY run_id"):
        print("  ", r)
    print("\nALL SCENARIO CHECKS PASSED")


if __name__ == "__main__":
    main()
