"""
Simulation of the nightly PostgreSQL -> BigQuery sync control flow.

Stand-ins (stdlib only, runs anywhere with Python 3):
  source = SQLite database            (plays PostgreSQL)
  target = SQLite database            (plays BigQuery; sync_checkpoint / sync_runs play sync_control.*)

The SQL in ../sql/ is the production dialect. This file checks the control flow:
  - window computation with overlap and safety lag
  - one source read transaction for changed rows AND the full key list
  - run-scoped staging that can be replaced on retry
  - apply + checkpoint in ONE atomic transaction
  - retry of the failed window, idempotent re-runs, delete guard

Run from the work folder:   python sim/sync_sim.py
"""
import hashlib
import os
import sqlite3
import sys
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE_DDL = os.path.join(HERE, "..", "sample", "source_schema.sql")

TABLE = "orders"
OVERLAP = timedelta(minutes=10)     # production: >= 1 hour, and longer than the longest open source transaction
SAFETY_LAG = timedelta(minutes=5)   # production: 5 minutes
MAX_DELETE_FRACTION = 0.5           # sample is tiny; production: e.g. 0.01 with an absolute floor
EPOCH = "1970-01-01T00:00:00Z"

TARGET_DDL = """
CREATE TABLE orders (
  id INTEGER PRIMARY KEY, customer_id INTEGER, status TEXT, total_cents INTEGER,
  updated_at TEXT, row_hash TEXT, synced_run_id TEXT);
CREATE TABLE stg_orders (
  run_id TEXT, id INTEGER, customer_id INTEGER, status TEXT, total_cents INTEGER,
  updated_at TEXT, row_hash TEXT);
CREATE TABLE stg_keys (run_id TEXT, id INTEGER, PRIMARY KEY (run_id, id));
CREATE TABLE sync_checkpoint (table_name TEXT PRIMARY KEY, high_watermark TEXT, last_run_id TEXT);
CREATE TABLE sync_runs (
  run_id TEXT PRIMARY KEY, window_start TEXT, window_end TEXT, status TEXT,
  attempts INTEGER DEFAULT 0, rows_upserted INTEGER, rows_deleted INTEGER,
  error TEXT, finished_at TEXT);
INSERT INTO sync_checkpoint VALUES ('orders', NULL, NULL);
"""

UPSERT_SQL = """
INSERT INTO orders (id, customer_id, status, total_cents, updated_at, row_hash, synced_run_id)
SELECT id, customer_id, status, total_cents, updated_at, row_hash, ?
FROM stg_orders WHERE run_id = ? AND 1
ON CONFLICT(id) DO UPDATE SET
  customer_id = excluded.customer_id, status = excluded.status, total_cents = excluded.total_cents,
  updated_at = excluded.updated_at, row_hash = excluded.row_hash, synced_run_id = excluded.synced_run_id
WHERE orders.row_hash <> excluded.row_hash
"""


class InjectedFailure(Exception):
    """Simulates a crash (process killed, network drop, timeout) at a chosen point."""


class GuardTripped(Exception):
    """Simulates a safety guard refusing to apply a suspicious change set."""


def ts(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def at(s):
    return datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc)


def row_hash(*vals):
    return hashlib.sha256("|".join(map(str, vals)).encode("utf-8")).hexdigest()[:16]


def run_sync(src, tgt, now, inject=None):
    """One nightly run. inject: None | 'after_stage' | 'mid_apply'."""
    checkpoint = tgt.execute(
        "SELECT high_watermark FROM sync_checkpoint WHERE table_name = ?", (TABLE,)).fetchone()[0]

    # Retry rule: if a failed run's window lies beyond the checkpoint, retry exactly that window.
    pending = tgt.execute(
        "SELECT window_start, window_end FROM sync_runs WHERE status = 'FAILED' AND window_end > ? "
        "ORDER BY window_end DESC LIMIT 1", (checkpoint or EPOCH,)).fetchone()
    if pending:
        w_start, w_end = pending
    else:
        w_start = ts(parse(checkpoint) - OVERLAP) if checkpoint else EPOCH
        w_end = ts(now - SAFETY_LAG)

    run_id = f"{TABLE}|{w_start}|{w_end}"   # deterministic: the same window always has the same id
    tgt.execute(
        "INSERT INTO sync_runs (run_id, window_start, window_end, status, attempts) VALUES (?, ?, ?, 'RUNNING', 1) "
        "ON CONFLICT(run_id) DO UPDATE SET status = 'RUNNING', attempts = attempts + 1, error = NULL",
        (run_id, w_start, w_end))

    try:
        # 1) Extract: ONE read snapshot for the changed rows and the full key list.
        src.execute("BEGIN")
        changed = src.execute(
            "SELECT id, customer_id, status, total_cents, updated_at FROM orders "
            "WHERE updated_at > ? AND updated_at <= ?", (w_start, w_end)).fetchall()
        keys = [r[0] for r in src.execute("SELECT id FROM orders")]
        src.execute("COMMIT")

        # 2) Stage: run-scoped, replaceable, so a retry starts clean.
        tgt.execute("BEGIN")
        tgt.execute("DELETE FROM stg_orders WHERE run_id = ?", (run_id,))
        tgt.execute("DELETE FROM stg_keys WHERE run_id = ?", (run_id,))
        tgt.executemany(
            "INSERT INTO stg_orders VALUES (?, ?, ?, ?, ?, ?, ?)",
            [(run_id, i, c, s, t, u, row_hash(i, c, s, t, u)) for i, c, s, t, u in changed])
        tgt.executemany("INSERT INTO stg_keys VALUES (?, ?)", [(run_id, k) for k in keys])
        tgt.execute("COMMIT")
        if inject == "after_stage":
            raise InjectedFailure("crash after staging, before apply")

        # 3) Apply + checkpoint: one transaction. Either everything commits or nothing does.
        tgt.execute("BEGIN IMMEDIATE")
        total = tgt.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
        to_delete = tgt.execute(
            "SELECT COUNT(*) FROM orders WHERE id NOT IN (SELECT id FROM stg_keys WHERE run_id = ?)",
            (run_id,)).fetchone()[0]
        if not keys or (total and to_delete > MAX_DELETE_FRACTION * total):
            raise GuardTripped(f"keys={len(keys)} to_delete={to_delete} of {total}")
        upserted = tgt.execute(UPSERT_SQL, (run_id, run_id)).rowcount
        if inject == "mid_apply":
            raise InjectedFailure("crash after upsert, before delete and checkpoint")
        deleted = tgt.execute(
            "DELETE FROM orders WHERE id NOT IN (SELECT id FROM stg_keys WHERE run_id = ?)",
            (run_id,)).rowcount
        tgt.execute("UPDATE sync_checkpoint SET high_watermark = ?, last_run_id = ? WHERE table_name = ?",
                    (w_end, run_id, TABLE))
        tgt.execute(
            "UPDATE sync_runs SET status = 'SUCCEEDED', rows_upserted = ?, rows_deleted = ?, error = NULL, "
            "finished_at = ? WHERE run_id = ?", (upserted, deleted, ts(now), run_id))
        tgt.execute("COMMIT")
    except Exception as e:
        if src.in_transaction:
            src.execute("ROLLBACK")
        if tgt.in_transaction:
            tgt.execute("ROLLBACK")   # undoes upserts, deletes AND the checkpoint move
        tgt.execute("UPDATE sync_runs SET status = 'FAILED', error = ? WHERE run_id = ?",
                    (f"{type(e).__name__}: {e}", run_id))
        raise

    tgt.execute("DELETE FROM stg_orders WHERE run_id = ?", (run_id,))   # cleanup; safe to repeat
    tgt.execute("DELETE FROM stg_keys WHERE run_id = ?", (run_id,))
    return {"window": (w_start, w_end), "changed": len(changed), "upserted": upserted, "deleted": deleted,
            "retry": bool(pending)}


def state(conn):
    return conn.execute("SELECT id, status, total_cents FROM orders ORDER BY id").fetchall()


def reconcile(src, tgt):
    s = {r[0]: row_hash(r[0], r[1], r[2], r[3], r[4])
         for r in src.execute("SELECT id, customer_id, status, total_cents, updated_at FROM orders")}
    t = {r[0]: r[1] for r in tgt.execute("SELECT id, row_hash FROM orders")}
    return {
        "source_count": len(s), "target_count": len(t),
        "missing_in_target": sorted(set(s) - set(t)),
        "extra_in_target": sorted(set(t) - set(s)),
        "mismatched": sorted(k for k in set(s) & set(t) if s[k] != t[k]),
    }


def main():
    src = sqlite3.connect(":memory:", isolation_level=None)
    tgt = sqlite3.connect(":memory:", isolation_level=None)
    with open(SOURCE_DDL, encoding="utf-8") as f:
        src.executescript(f.read())
    tgt.executescript(TARGET_DDL)

    failures = []

    def expect(cond, msg):
        print(("  PASS  " if cond else "  FAIL  ") + msg)
        if not cond:
            failures.append(msg)

    def show_reconcile(label):
        r = reconcile(src, tgt)
        ok = not (r["missing_in_target"] or r["extra_in_target"] or r["mismatched"])
        print(f"  reconcile [{label}]: source={r['source_count']} target={r['target_count']} "
              f"missing={r['missing_in_target']} extra={r['extra_in_target']} "
              f"mismatched={r['mismatched']} -> {'OK' if ok else 'DIFF'}")
        return ok

    def last_run():
        return tgt.execute("SELECT window_start, window_end, status, attempts, error FROM sync_runs "
                           "ORDER BY window_end DESC LIMIT 1").fetchone()

    # ---- Step 1: initial load -------------------------------------------------------------
    print("STEP 1  initial load (no checkpoint, window starts at epoch) at 2026-12-20 02:00 UTC")
    r = run_sync(src, tgt, at("2026-12-20 02:00"))
    print(f"  window={r['window']} changed={r['changed']} upserted={r['upserted']} deleted={r['deleted']}")
    expect(state(tgt) == [(1, "open", 2500), (2, "open", 7200), (3, "open", 1800)], "target = 3 seeded orders")
    expect(show_reconcile("after step 1") and True, "reconciliation clean after initial load")

    # ---- Step 2: insert + update + HARD DELETE, normal run ---------------------------------
    print("\nSTEP 2  source changes: INSERT id=4, UPDATE id=2 (shipped), HARD DELETE id=3; run 2026-12-21 02:00")
    src.execute("INSERT INTO orders VALUES (4, 103, 'open', 4500, '2026-12-21T01:30:00Z')")
    src.execute("UPDATE orders SET status = 'shipped', updated_at = '2026-12-21T01:45:00Z' WHERE id = 2")
    src.execute("DELETE FROM orders WHERE id = 3")
    r = run_sync(src, tgt, at("2026-12-21 02:00"))
    print(f"  window={r['window']} changed={r['changed']} upserted={r['upserted']} deleted={r['deleted']}")
    expect(state(tgt) == [(1, "open", 2500), (2, "shipped", 7200), (4, "open", 4500)],
           "insert 4 applied, update 2 applied, delete 3 applied")
    expect(last_run()[2] == "SUCCEEDED", "run recorded SUCCEEDED")
    expect(show_reconcile("after step 2") and True, "reconciliation clean after step 2")

    # ---- Step 3: update + delete, run INTERRUPTED mid-apply ------------------------------
    print("\nSTEP 3  source changes: UPDATE id=1 (refunded), HARD DELETE id=4; run 2026-12-22 02:00 "
          "CRASHES after upsert, before commit")
    src.execute("UPDATE orders SET status = 'refunded', updated_at = '2026-12-22T01:50:00Z' WHERE id = 1")
    src.execute("DELETE FROM orders WHERE id = 4")
    try:
        run_sync(src, tgt, at("2026-12-22 02:00"), inject="mid_apply")
        expect(False, "injected crash should have raised")
    except InjectedFailure as e:
        print(f"  injected failure raised: {e}")
    expect(state(tgt) == [(1, "open", 2500), (2, "shipped", 7200), (4, "open", 4500)],
           "rollback: target unchanged (update 1 not visible, delete 4 not applied)")
    cp = tgt.execute("SELECT high_watermark FROM sync_checkpoint").fetchone()[0]
    expect(cp == "2026-12-21T01:55:00Z", f"checkpoint NOT advanced (still {cp})")
    lr = last_run()
    expect(lr[2] == "FAILED" and lr[3] == 1, f"run recorded FAILED with attempts=1 (window_end={lr[1]})")
    expect(not show_reconcile("after failed run") and True, "reconciliation shows DIFF while the failed window is pending")

    # ---- Step 4: retry the SAME window --------------------------------------------------
    print("\nSTEP 4  retry at 2026-12-22 02:30 (scheduler retry): must reuse the failed window")
    r = run_sync(src, tgt, at("2026-12-22 02:30"))
    print(f"  window={r['window']} retry={r['retry']} changed={r['changed']} upserted={r['upserted']} "
          f"deleted={r['deleted']}")
    expect(r["retry"] and r["window"][1] == "2026-12-22T01:55:00Z", "retry reused the failed window_end 01:55")
    expect(state(tgt) == [(1, "refunded", 2500), (2, "shipped", 7200)],
           "retry applied update 1 and delete 4 exactly once")
    expect(last_run()[2:4] == ("SUCCEEDED", 2), "run recorded SUCCEEDED with attempts=2")
    expect(show_reconcile("after step 4") and True, "reconciliation clean after retry")

    # ---- Step 5: duplicate processing (re-run with no source changes) -----------------
    print("\nSTEP 5  idempotency: re-run at 2026-12-22 02:35 with no new source changes")
    before = state(tgt)
    r = run_sync(src, tgt, at("2026-12-22 02:35"))
    print(f"  window={r['window']} changed(re-read overlap)={r['changed']} deleted={r['deleted']}")
    expect(state(tgt) == before and r["deleted"] == 0, "no-op: overlap re-read matches by hash, nothing deleted")
    expect(show_reconcile("after step 5") and True, "reconciliation clean after re-run")

    # ---- Step 6: safety guard -------------------------------------------------------------
    print("\nSTEP 6  guard: source table accidentally emptied (TRUNCATE-like) at 2026-12-23 02:00")
    src.execute("DELETE FROM orders")
    try:
        run_sync(src, tgt, at("2026-12-23 02:00"))
        expect(False, "guard should have tripped")
    except GuardTripped as e:
        print(f"  guard tripped: {e}")
    expect(state(tgt) == [(1, "refunded", 2500), (2, "shipped", 7200)], "target untouched by the guarded run")
    expect(last_run()[2] == "FAILED", "guarded run recorded FAILED; checkpoint still at last success")

    print("\nRUN HISTORY (sync_runs)")
    for row in tgt.execute("SELECT window_start, window_end, status, attempts, rows_upserted, rows_deleted, "
                           "COALESCE(error, '') FROM sync_runs ORDER BY window_end, run_id"):
        print("  ", row)

    print("\nRESULT:", "ALL CHECKS PASSED" if not failures else f"{len(failures)} CHECK(S) FAILED")
    for f in failures:
        print("  -", f)
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
