"""Scenario tests for snapshot-bounded keyset pagination with live writes.

Run:  python -I -m unittest -v test_feed_pagination   (from this folder)

Not executed in the authoring session (no interpreter access). Treat results as
unverified until this has been run.
"""

import csv
import os
import random
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone

import feed_pagination as fp

KEY = b"test-only-key"
NOW = 1_800_000_000            # fixed "wall clock" in seconds
T0 = 1_800_000_000_000_000     # base event time in microseconds
S = 1_000_000                  # one second in microseconds
WS = "ws_1"
FILTERS = fp.normalize_filters(WS)
EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

SCHEMA = """
CREATE TABLE activity_events (
  id INTEGER PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  verb TEXT NOT NULL,
  object_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'workspace',
  deleted_at INTEGER
);
CREATE INDEX activity_feed_ws ON activity_events (workspace_id, created_at, id);
"""


def make_db():
    conn = sqlite3.connect(":memory:")
    conn.executescript(SCHEMA)
    return conn


def add(conn, created_at, ws=WS, actor="u1", verb="commented", obj="o1",
        visibility="workspace", id_=None):
    cur = conn.execute(
        "INSERT INTO activity_events (id, workspace_id, actor_id, verb, object_id, created_at, visibility)"
        " VALUES (?,?,?,?,?,?,?)",
        (id_, ws, actor, verb, obj, created_at, visibility),
    )
    return cur.lastrowid


def page(conn, cursor=None, limit=3, filters=FILTERS, now=NOW):
    return fp.get_page(conn, KEY, filters, limit=limit, cursor=cursor, now_s=now)


def ids(result):
    return [item["id"] for item in result["items"]]


def browse_all(conn, limit=3, filters=FILTERS):
    collected, result = [], page(conn, limit=limit, filters=filters)
    while True:
        collected.extend(ids(result))
        if result["next_cursor"] is None:
            return collected
        result = page(conn, cursor=result["next_cursor"], limit=limit, filters=filters)


def soft_delete(conn, row_id):
    conn.execute("UPDATE activity_events SET deleted_at = ? WHERE id = ?", (T0, row_id))


def to_us(ts):
    return (datetime.fromisoformat(ts.replace("Z", "+00:00")) - EPOCH) // timedelta(microseconds=1)


class FeedPaginationTests(unittest.TestCase):

    def setUp(self):
        self.conn = make_db()

    # ---- basic contract -------------------------------------------------------

    def test_pages_cover_every_row_exactly_once_newest_first(self):
        for i in range(1, 11):
            add(self.conn, T0 + i * S)
        self.assertEqual(browse_all(self.conn, limit=3), list(range(10, 0, -1)))

    def test_empty_feed_returns_no_items_and_no_cursor(self):
        result = page(self.conn)
        self.assertEqual(result["items"], [])
        self.assertIsNone(result["next_cursor"])

    def test_last_page_has_no_cursor(self):
        for i in range(1, 4):
            add(self.conn, T0 + i * S)
        result = page(self.conn, limit=3)  # exactly 3 rows: no lookahead row, so no cursor
        self.assertEqual(ids(result), [3, 2, 1])
        self.assertIsNone(result["next_cursor"])

    # ---- live writes during a browse session ---------------------------------

    def test_rows_inserted_during_browse_are_not_duplicated_or_shown_in_session(self):
        for i in range(1, 10):
            add(self.conn, T0 + i * S)                 # ids 1..9
        r1 = page(self.conn, limit=3)
        self.assertEqual(ids(r1), [9, 8, 7])
        for i in range(10, 15):                        # ids 10..14, newer than everything
            add(self.conn, T0 + i * S)
        r2 = page(self.conn, cursor=r1["next_cursor"], limit=3)
        r3 = page(self.conn, cursor=r2["next_cursor"], limit=3)
        self.assertEqual(ids(r2), [6, 5, 4])
        self.assertEqual(ids(r3), [3, 2, 1])
        self.assertIsNone(r3["next_cursor"])
        # A new browse session sees the new rows at the top.
        self.assertEqual(ids(page(self.conn, limit=3)), [14, 13, 12])

    def test_ties_on_created_at_are_broken_by_id_and_insert_mid_browse_is_held_back(self):
        for _ in range(7):
            add(self.conn, T0)                         # ids 1..7, identical timestamp
        self.assertEqual(browse_all(self.conn, limit=2), [7, 6, 5, 4, 3, 2, 1])

        r1 = page(self.conn, limit=2)
        self.assertEqual(ids(r1), [7, 6])
        add(self.conn, T0)                             # id 8, same timestamp, inserted mid-browse
        collected = ids(r1)
        result = r1
        while result["next_cursor"] is not None:
            result = page(self.conn, cursor=result["next_cursor"], limit=2)
            collected.extend(ids(result))
        self.assertEqual(collected, [7, 6, 5, 4, 3, 2, 1])

    def test_late_commit_above_cursor_is_not_shown_in_session_but_refresh_surfaces_it(self):
        # Id 3 is reserved first and commits late, with a created_at newer than the cursor.
        add(self.conn, T0 + 1 * S, id_=1)
        add(self.conn, T0 + 2 * S, id_=2)
        add(self.conn, T0 + 4 * S, id_=4)
        add(self.conn, T0 + 5 * S, id_=5)
        r1 = page(self.conn, limit=2)                  # snapshot head = 5
        self.assertEqual(ids(r1), [5, 4])
        add(self.conn, T0 + 4_500_000, id_=3)          # late commit, sits between 5 and 4
        r2 = page(self.conn, cursor=r1["next_cursor"], limit=10)
        self.assertEqual(ids(r2), [2, 1])              # 3 is above the cursor: not shown here

        seen = {5, 4, 2, 1}
        updates = fp.get_updates(self.conn, FILTERS, T0 + 5 * S)
        new = [i for i in ids(updates) if i not in seen]
        self.assertEqual(new, [3])

    def test_late_commit_below_cursor_appears_deeper_in_session_documented_behaviour(self):
        # Id 3 is reserved before the session starts and commits late, below the cursor.
        # Expected: it appears once, deeper in the session. No duplicate and no skip.
        add(self.conn, T0 + 1 * S, id_=1)
        add(self.conn, T0 + 2 * S, id_=2)
        add(self.conn, T0 + 4 * S, id_=4)
        add(self.conn, T0 + 5 * S, id_=5)
        r1 = page(self.conn, limit=2)
        self.assertEqual(ids(r1), [5, 4])
        add(self.conn, T0 + 2_500_000, id_=3)
        r2 = page(self.conn, cursor=r1["next_cursor"], limit=10)
        self.assertEqual(ids(r2), [3, 2, 1])

    # ---- deletes and field changes -------------------------------------------

    def test_deletes_between_pages_do_not_shift_or_duplicate(self):
        for i in range(1, 10):
            add(self.conn, T0 + i * S)
        r1 = page(self.conn, limit=3)
        self.assertEqual(ids(r1), [9, 8, 7])
        soft_delete(self.conn, 8)                      # already seen
        soft_delete(self.conn, 5)                      # not yet seen
        r2 = page(self.conn, cursor=r1["next_cursor"], limit=3)
        r3 = page(self.conn, cursor=r2["next_cursor"], limit=3)
        self.assertEqual(ids(r2), [6, 4, 3])
        self.assertEqual(ids(r3), [2, 1])

    def test_deleting_the_cursor_row_still_resumes_correctly(self):
        for i in range(1, 10):
            add(self.conn, T0 + i * S)
        r1 = page(self.conn, limit=3)                  # cursor points at id 7
        soft_delete(self.conn, 7)
        r2 = page(self.conn, cursor=r1["next_cursor"], limit=3)
        self.assertEqual(ids(r2), [6, 5, 4])

    def test_visibility_change_removes_row_from_later_pages(self):
        for i in range(1, 7):
            add(self.conn, T0 + i * S)
        r1 = page(self.conn, limit=2)
        self.assertEqual(ids(r1), [6, 5])
        self.conn.execute("UPDATE activity_events SET visibility = 'private' WHERE id = 3")
        collected = ids(r1)
        result = r1
        while result["next_cursor"] is not None:
            result = page(self.conn, cursor=result["next_cursor"], limit=2)
            collected.extend(ids(result))
        self.assertEqual(collected, [6, 5, 4, 2, 1])

    def test_randomized_writes_never_duplicate_skip_or_reorder(self):
        for seed in range(25):
            rng = random.Random(seed)
            conn = make_db()
            for _ in range(40):
                add(conn, T0 + rng.randrange(10) * S)  # heavy timestamp ties
            limit = rng.randint(1, 7)
            snapshot_ids = set(range(1, 41))
            never_deleted = set(snapshot_ids)
            returned = []
            result = page(conn, limit=limit)
            while True:
                returned.extend(ids(result))
                for _ in range(rng.randrange(4)):      # concurrent inserts, above and below cursor
                    add(conn, T0 + rng.randrange(-5, 15) * S)
                pending = sorted(never_deleted - set(returned))
                for row_id in rng.sample(pending, min(2, len(pending))):
                    soft_delete(conn, row_id)
                    never_deleted.discard(row_id)
                if result["next_cursor"] is None:
                    break
                result = page(conn, cursor=result["next_cursor"], limit=limit)

            with self.subTest(seed=seed):
                self.assertEqual(len(returned), len(set(returned)), "duplicate row")
                self.assertTrue(set(returned) <= snapshot_ids, "row outside the session snapshot")
                self.assertTrue(never_deleted <= set(returned), "row skipped")
                keys = {i: c for i, c in conn.execute("SELECT id, created_at FROM activity_events")}
                order = [(keys[i], i) for i in returned]
                self.assertEqual(order, sorted(order, reverse=True), "order broken")

    # ---- refresh --------------------------------------------------------------

    def test_refresh_returns_new_activity_scoped_to_workspace_and_reports_truncation(self):
        for i in range(1, 4):
            add(self.conn, T0 + i * S)
        u1 = fp.get_updates(self.conn, FILTERS, T0 + 3 * S)
        self.assertFalse(u1["truncated"])
        seen = set(ids(u1))
        self.assertEqual(seen, {1, 2, 3})

        add(self.conn, T0 + 4 * S)
        add(self.conn, T0 + 5 * S)
        add(self.conn, T0 + 6 * S, ws="ws_2")          # other workspace: must not appear
        u2 = fp.get_updates(self.conn, FILTERS, T0 + 5 * S)
        new = [i for i in ids(u2) if i not in seen]
        self.assertEqual(sorted(new), [4, 5])
        self.assertNotIn(6, ids(u2))

        small = fp.get_updates(self.conn, FILTERS, T0 + 5 * S, limit=2)
        self.assertEqual(len(small["items"]), 2)
        self.assertTrue(small["truncated"])

    # ---- cursor and request validation ---------------------------------------

    def test_tampered_cursor_is_rejected(self):
        for i in range(1, 6):
            add(self.conn, T0 + i * S)
        token = page(self.conn, limit=2)["next_cursor"]
        body, sig = token.split(".")
        flipped = body[:-1] + ("A" if body[-1] != "A" else "B")
        with self.assertRaises(fp.FeedError) as ctx:
            page(self.conn, cursor=f"{flipped}.{sig}", limit=2)
        self.assertEqual((ctx.exception.status, ctx.exception.code), (400, "invalid_cursor"))

    def test_cursor_from_other_filters_or_workspace_is_rejected(self):
        for i in range(1, 6):
            add(self.conn, T0 + i * S)
        token = page(self.conn, limit=2)["next_cursor"]
        other_verb = fp.normalize_filters(WS, verbs=["liked"])
        other_ws = fp.normalize_filters("ws_2")
        for filters in (other_verb, other_ws):
            with self.subTest(filters=filters), self.assertRaises(fp.FeedError) as ctx:
                page(self.conn, cursor=token, limit=2, filters=filters)
            self.assertEqual(ctx.exception.code, "invalid_cursor")

    def test_garbage_cursor_is_rejected(self):
        for bad in ("", "abc", "a.b.c", "!!!.???"):
            with self.subTest(cursor=bad), self.assertRaises(fp.FeedError) as ctx:
                page(self.conn, cursor=bad)
            self.assertEqual(ctx.exception.status, 400)

    def test_expired_snapshot_returns_410(self):
        for i in range(1, 6):
            add(self.conn, T0 + i * S)
        token = page(self.conn, limit=2, now=NOW)["next_cursor"]
        with self.assertRaises(fp.FeedError) as ctx:
            page(self.conn, cursor=token, limit=2, now=NOW + fp.CURSOR_TTL_S + 1)
        self.assertEqual((ctx.exception.status, ctx.exception.code), (410, "cursor_expired"))

    def test_page_size_bounds_are_enforced(self):
        add(self.conn, T0 + S)
        for bad in (0, -1, 101, None, True, "10"):
            with self.subTest(limit=bad), self.assertRaises(fp.FeedError) as ctx:
                page(self.conn, limit=bad)
            self.assertEqual(ctx.exception.code, "invalid_limit")
        self.assertEqual(ids(page(self.conn, limit=100)), [1])

    # ---- sample data ----------------------------------------------------------

    def test_sample_csv_browse_matches_hand_computed_order(self):
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample_activity_events.csv")
        with open(path, newline="", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                self.conn.execute(
                    "INSERT INTO activity_events (id, workspace_id, actor_id, verb, object_id,"
                    " created_at, visibility, deleted_at) VALUES (?,?,?,?,?,?,?,?)",
                    (int(row["id"]), row["workspace_id"], row["actor_id"], row["verb"],
                     row["object_id"], to_us(row["created_at"]), row["visibility"],
                     to_us(row["deleted_at"]) if row["deleted_at"] else None),
                )
        # Excludes: 4 (private), 5 (deleted), 7 (other workspace). Ties 2/3 and 10/11 order by id desc.
        self.assertEqual(browse_all(self.conn, limit=4), [12, 11, 10, 9, 8, 6, 3, 2, 1])


if __name__ == "__main__":
    unittest.main()
