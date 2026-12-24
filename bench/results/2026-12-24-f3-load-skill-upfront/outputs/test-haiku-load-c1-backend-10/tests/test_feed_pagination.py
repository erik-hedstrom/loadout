"""Scenario tests for snapshot keyset pagination.

Database tests need a SCRATCH PostgreSQL database (never production):
    set FEED_TEST_DSN=postgresql://user:pass@localhost:5432/feed_scratch
    python -m pytest -q tests/test_feed_pagination.py

Without FEED_TEST_DSN the database tests are skipped. The cursor and limit tests always run.
Each database test uses its own workspace id and deletes its rows afterwards.
"""
import os
import sys
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

try:
    import psycopg
except ImportError:  # pure cursor tests still run
    psycopg = None

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import feed_pagination as fp  # noqa: E402

SCHEMA_SQL = (ROOT / "sql" / "schema.sql").read_text(encoding="utf-8")
DSN = os.environ.get("FEED_TEST_DSN")
KEY = b"test-signing-key"
NO_SETTLE = timedelta(0)
NOW = datetime(2026, 12, 24, 9, 21, tzinfo=timezone.utc)
AS_OF = datetime(2026, 12, 24, 9, 20, 0, 250000, tzinfo=timezone.utc)
ONE_MS = timedelta(milliseconds=1)


# ---------- fixtures and helpers ----------

@pytest.fixture
def conn():
    if not DSN or psycopg is None:
        pytest.skip("set FEED_TEST_DSN (and install psycopg) to run database tests")
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(SCHEMA_SQL)
        yield c


@pytest.fixture
def ws(conn):
    ws_id = f"ws_test_{uuid.uuid4().hex[:10]}"
    yield ws_id
    conn.execute("DELETE FROM activity_events WHERE workspace_id = %s", (ws_id,))


def add_events(conn, ws, n, *, created_at=None, actor="u_ann", type_="comment.created"):
    """Insert n rows in ONE statement, so they share created_at (a tie group)."""
    return [r[0] for r in conn.execute(
        """INSERT INTO activity_events (workspace_id, actor_id, type, object_type, object_id, created_at)
           SELECT %s, %s, %s, 'task', 't_' || g, COALESCE(%s::timestamptz, now())
           FROM generate_series(1, %s) AS g
           RETURNING id""",
        (ws, actor, type_, created_at, n)).fetchall()]


def snapshot_ids(conn, ws, as_of, actor=None, type_=None):
    """Oracle: every visible row in the snapshot, in feed order."""
    sql = ("SELECT id FROM activity_events WHERE workspace_id = %s "
           "AND deleted_at IS NULL AND created_at <= %s")
    params = [ws, as_of]
    if actor is not None:
        sql += " AND actor_id = %s"
        params.append(actor)
    if type_ is not None:
        sql += " AND type = %s"
        params.append(type_)
    sql += " ORDER BY created_at DESC, id DESC"
    return [r[0] for r in conn.execute(sql, params).fetchall()]


def walk(conn, ws, as_of, limit, *, actor=None, type_=None, between=None):
    """Read every page of one snapshot. between(page_no) runs after each non-final page."""
    seen, keyset, page_no = [], None, 0
    while True:
        items, has_more, next_keyset = fp.fetch_page(conn, ws, as_of, keyset, limit, actor, type_)
        seen.extend(i["id"] for i in items)
        page_no += 1
        assert page_no < 1000, "pagination did not terminate"
        if not has_more:
            return seen
        if between is not None:
            between(page_no)
        keyset = next_keyset


# ---------- database scenarios ----------

def test_new_rows_during_browse_do_not_duplicate_or_skip(conn, ws):
    base = datetime.now(timezone.utc) - timedelta(hours=1)
    for i in range(30):
        add_events(conn, ws, 1, created_at=base + timedelta(seconds=i))
    as_of = fp.new_snapshot(conn, settle=NO_SETTLE)
    expected = snapshot_ids(conn, ws, as_of)
    assert len(expected) == 30

    def inject(_page_no):
        # Rows arriving after the snapshot sort above every cursor. They must not appear.
        add_events(conn, ws, 2, created_at=as_of + ONE_MS)

    seen = walk(conn, ws, as_of, limit=4, between=inject)
    assert seen == expected
    assert len(seen) == len(set(seen))


def test_refresh_shows_new_rows_once_at_top(conn, ws):
    add_events(conn, ws, 5, created_at=datetime.now(timezone.utc) - timedelta(minutes=5))
    as_of = fp.new_snapshot(conn, settle=NO_SETTLE)
    new_ids = add_events(conn, ws, 2, created_at=as_of + ONE_MS)
    time.sleep(0.05)  # so the new rows are <= now() and count as settled
    assert fp.new_count(conn, ws, as_of, settle=NO_SETTLE) == 2

    as_of2 = fp.new_snapshot(conn, settle=NO_SETTLE)
    seen = walk(conn, ws, as_of2, limit=3)
    assert set(seen[:2]) == set(new_ids)
    assert seen == snapshot_ids(conn, ws, as_of2)
    assert len(seen) == len(set(seen)) == 7


def test_shared_timestamps_split_across_pages_without_loss(conn, ws):
    t = datetime.now(timezone.utc) - timedelta(minutes=10)
    add_events(conn, ws, 7, created_at=t)                        # one tie group of 7
    add_events(conn, ws, 3, created_at=t + timedelta(seconds=1))
    as_of = fp.new_snapshot(conn, settle=NO_SETTLE)
    expected = snapshot_ids(conn, ws, as_of)
    assert len(expected) == 10
    assert walk(conn, ws, as_of, limit=2) == expected


def test_deletes_during_browse_remove_only_the_deleted_rows(conn, ws):
    base = datetime.now(timezone.utc) - timedelta(hours=1)
    for i in range(12):
        add_events(conn, ws, 1, created_at=base + timedelta(seconds=i))
    as_of = fp.new_snapshot(conn, settle=NO_SETTLE)
    before = snapshot_ids(conn, ws, as_of)
    already_shown, still_ahead = before[0], before[5]

    def delete_rows(page_no):
        if page_no == 1:
            conn.execute("UPDATE activity_events SET deleted_at = now() WHERE id = ANY(%s)",
                         ([already_shown, still_ahead],))

    seen = walk(conn, ws, as_of, limit=4, between=delete_rows)
    assert seen == [i for i in before if i not in (already_shown, still_ahead)]


def test_actor_filter_is_stable_when_other_actors_post(conn, ws):
    base = datetime.now(timezone.utc) - timedelta(hours=1)
    for i in range(20):
        add_events(conn, ws, 1, created_at=base + timedelta(seconds=i),
                   actor="u_ann" if i % 2 == 0 else "u_bob")
    as_of = fp.new_snapshot(conn, settle=NO_SETTLE)
    expected = snapshot_ids(conn, ws, as_of, actor="u_ann")
    assert len(expected) == 10

    def inject(_page_no):
        add_events(conn, ws, 1, created_at=as_of + ONE_MS, actor="u_ann")
        add_events(conn, ws, 1, created_at=as_of + ONE_MS, actor="u_bob")

    assert walk(conn, ws, as_of, limit=3, actor="u_ann", between=inject) == expected


def test_ordering_and_filter_fields_cannot_change(conn, ws):
    (rid,) = add_events(conn, ws, 1)
    with pytest.raises(psycopg.Error):
        conn.execute("UPDATE activity_events SET created_at = created_at + interval '1 hour' "
                     "WHERE id = %s", (rid,))
    with pytest.raises(psycopg.Error):
        conn.execute("UPDATE activity_events SET type = 'x' WHERE id = %s", (rid,))
    # Allowed: payload edits and soft delete.
    conn.execute("UPDATE activity_events SET payload = %s::jsonb WHERE id = %s",
                 ('{"edited": true}', rid))
    conn.execute("UPDATE activity_events SET deleted_at = now() WHERE id = %s", (rid,))


def test_page_boundaries_and_empty_feed(conn, ws):
    items, has_more, nxt = fp.fetch_page(conn, ws, fp.new_snapshot(conn, NO_SETTLE), None, 5)
    assert (items, has_more, nxt) == ([], False, None)

    base = datetime.now(timezone.utc) - timedelta(hours=1)
    for i in range(5):
        add_events(conn, ws, 1, created_at=base + timedelta(seconds=i))
    as_of = fp.new_snapshot(conn, settle=NO_SETTLE)
    items, has_more, nxt = fp.fetch_page(conn, ws, as_of, None, 5)  # exactly one full page
    assert len(items) == 5 and has_more is False and nxt is None
    assert walk(conn, ws, as_of, limit=4) == snapshot_ids(conn, ws, as_of)


def test_uncommitted_row_inside_snapshot_is_skipped_documented_limit(conn, ws):
    """Documents the limit behind the settle window.

    The writer's transaction starts before the snapshot, so its row gets created_at <= as_of.
    It commits only after page 1 was read. The row is then in the snapshot but never shown.
    Keeping write transactions shorter than the settle window prevents this (design doc, section 5).
    """
    base = datetime.now(timezone.utc) - timedelta(minutes=10)
    add_events(conn, ws, 4, created_at=base)
    writer = psycopg.connect(DSN)  # default autocommit=False: the transaction opens on first use
    try:
        (late_id,) = add_events(writer, ws, 1)  # created_at = writer's transaction start
        as_of = fp.new_snapshot(conn, settle=NO_SETTLE)
        items1, has_more, keyset = fp.fetch_page(conn, ws, as_of, None, 2)
        writer.commit()
        items2, _, _ = fp.fetch_page(conn, ws, as_of, keyset, 2)
        seen = [i["id"] for i in items1 + items2]
        assert late_id in snapshot_ids(conn, ws, as_of)  # it really is inside the snapshot
        assert late_id not in seen                       # ...and it was skipped
        assert len(seen) == 4 and has_more
    finally:
        writer.close()  # rolls back anything still open


# ---------- cursor and limit scenarios (no database) ----------

def test_cursor_round_trip_keeps_microseconds():
    keyset = (datetime(2026, 12, 24, 8, 30, 0, 123456, tzinfo=timezone.utc), 4)
    tok = fp.encode_cursor(KEY, ws="ws_1", actor=None, type_=None, as_of=AS_OF, keyset=keyset)
    as_of, ks = fp.decode_cursor(KEY, tok, ws="ws_1", actor=None, type_=None, now=NOW)
    assert as_of == AS_OF
    assert ks == keyset


def test_snapshot_token_has_no_keyset():
    tok = fp.encode_cursor(KEY, ws="ws_1", actor=None, type_=None, as_of=AS_OF)
    as_of, ks = fp.decode_cursor(KEY, tok, ws="ws_1", actor=None, type_=None, now=NOW)
    assert as_of == AS_OF and ks is None


def test_tampered_cursor_is_rejected():
    tok = fp.encode_cursor(KEY, ws="ws_1", actor=None, type_=None, as_of=AS_OF)
    ver, payload, sig = tok.split(".")
    forged = f"{ver}.{payload[:-1]}{'A' if payload[-1] != 'A' else 'B'}.{sig}"
    with pytest.raises(fp.InvalidCursor):
        fp.decode_cursor(KEY, forged, ws="ws_1", actor=None, type_=None, now=NOW)


def test_cursor_signed_with_other_key_is_rejected():
    tok = fp.encode_cursor(b"other-key", ws="ws_1", actor=None, type_=None, as_of=AS_OF)
    with pytest.raises(fp.InvalidCursor):
        fp.decode_cursor(KEY, tok, ws="ws_1", actor=None, type_=None, now=NOW)


def test_cursor_from_another_workspace_is_rejected():
    tok = fp.encode_cursor(KEY, ws="ws_1", actor=None, type_=None, as_of=AS_OF)
    with pytest.raises(fp.InvalidCursor):
        fp.decode_cursor(KEY, tok, ws="ws_2", actor=None, type_=None, now=NOW)


def test_changed_filters_are_a_mismatch():
    tok = fp.encode_cursor(KEY, ws="ws_1", actor="u_ann", type_=None, as_of=AS_OF)
    with pytest.raises(fp.CursorMismatch):
        fp.decode_cursor(KEY, tok, ws="ws_1", actor="u_bob", type_=None, now=NOW)


def test_snapshot_older_than_max_age_expires():
    tok = fp.encode_cursor(KEY, ws="ws_1", actor=None, type_=None,
                           as_of=NOW - timedelta(hours=25))
    with pytest.raises(fp.CursorExpired) as exc:
        fp.decode_cursor(KEY, tok, ws="ws_1", actor=None, type_=None, now=NOW)
    assert exc.value.status == 410


def test_future_snapshot_and_keyset_outside_snapshot_are_rejected():
    future = fp.encode_cursor(KEY, ws="ws_1", actor=None, type_=None,
                              as_of=NOW + timedelta(minutes=5))
    with pytest.raises(fp.InvalidCursor):
        fp.decode_cursor(KEY, future, ws="ws_1", actor=None, type_=None, now=NOW)

    bad_keyset = fp.encode_cursor(KEY, ws="ws_1", actor=None, type_=None, as_of=AS_OF,
                                  keyset=(AS_OF + timedelta(seconds=1), 3))
    with pytest.raises(fp.InvalidCursor):
        fp.decode_cursor(KEY, bad_keyset, ws="ws_1", actor=None, type_=None, now=NOW)


@pytest.mark.parametrize("token", ["", "garbage", "v2.abc.def", "v1.a.b.c"])
def test_malformed_cursor_is_rejected(token):
    with pytest.raises(fp.InvalidCursor):
        fp.decode_cursor(KEY, token, ws="ws_1", actor=None, type_=None, now=NOW)


@pytest.mark.parametrize("bad", [0, -1, 101, "10", None, 2.0, True])
def test_limit_outside_bounds_is_rejected(bad):
    with pytest.raises(fp.InvalidLimit):
        fp.check_limit(bad)


@pytest.mark.parametrize("ok", [1, fp.DEFAULT_LIMIT, fp.MAX_LIMIT])
def test_limit_bounds_are_accepted(ok):
    assert fp.check_limit(ok) == ok

