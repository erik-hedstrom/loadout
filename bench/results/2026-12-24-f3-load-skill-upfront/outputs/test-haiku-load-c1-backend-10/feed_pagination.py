"""Snapshot keyset pagination for a newest-first activity feed.

Reference implementation for pagination-design.md (PostgreSQL + psycopg 3).
Cursor encode/decode are pure functions. fetch_page, new_snapshot and new_count
take an open psycopg connection. The HTTP layer is out of scope here.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from typing import Optional

CURSOR_VERSION = "v1"
DEFAULT_LIMIT = 25
MAX_LIMIT = 100
DEFAULT_SETTLE = timedelta(seconds=5)
MAX_SNAPSHOT_AGE = timedelta(hours=24)
CLOCK_SKEW = timedelta(seconds=60)
COUNT_CAP = 100

ITEM_COLUMNS = "id, created_at, actor_id, type, object_type, object_id, payload"


class FeedError(Exception):
    status = 400
    code = "invalid_request"


class InvalidLimit(FeedError):
    code = "invalid_limit"


class InvalidCursor(FeedError):
    code = "invalid_cursor"


class CursorMismatch(FeedError):
    code = "cursor_mismatch"


class CursorExpired(FeedError):
    status = 410
    code = "cursor_expired"


# ---------- validation and cursor helpers (no database) ----------

def check_limit(limit) -> int:
    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= MAX_LIMIT:
        raise InvalidLimit(f"limit must be an integer between 1 and {MAX_LIMIT}")
    return limit


def _iso(ts: datetime) -> str:
    """Always UTC with six fraction digits. Keeps microsecond keyset ties exact."""
    return ts.astimezone(timezone.utc).isoformat(timespec="microseconds")


def filter_fingerprint(ws: str, actor: Optional[str], type_: Optional[str]) -> str:
    raw = json.dumps({"ws": ws, "actor": actor, "type": type_},
                     sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


def _b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign(key: bytes, payload: str) -> str:
    return _b64e(hmac.new(key, payload.encode(), hashlib.sha256).digest())


def encode_cursor(key: bytes, *, ws: str, actor: Optional[str], type_: Optional[str],
                  as_of: datetime, keyset: Optional[tuple] = None) -> str:
    """keyset=None gives a snapshot token. keyset=(created_at, id) gives a page cursor."""
    body = {
        "ws": ws,
        "f": filter_fingerprint(ws, actor, type_),
        "as_of": _iso(as_of),
        "k": None if keyset is None else [_iso(keyset[0]), int(keyset[1])],
    }
    payload = _b64e(json.dumps(body, sort_keys=True, separators=(",", ":")).encode())
    return f"{CURSOR_VERSION}.{payload}.{_sign(key, payload)}"


def decode_cursor(key: bytes, token: str, *, ws: str, actor: Optional[str],
                  type_: Optional[str], now: datetime) -> tuple:
    """Return (as_of, keyset_or_None). Raises FeedError subclasses on any problem."""
    parts = token.split(".") if isinstance(token, str) else []
    if len(parts) != 3 or parts[0] != CURSOR_VERSION:
        raise InvalidCursor("unrecognized cursor")
    _, payload, sig = parts
    if not hmac.compare_digest(_sign(key, payload), sig):
        raise InvalidCursor("cursor signature is invalid")
    try:
        body = json.loads(_b64d(payload))
        as_of = datetime.fromisoformat(body["as_of"])
        if as_of.tzinfo is None:
            raise ValueError("as_of must carry a timezone")
        raw_key = body["k"]
        keyset = None
        if raw_key is not None:
            keyset = (datetime.fromisoformat(raw_key[0]), int(raw_key[1]))
            if keyset[0].tzinfo is None or keyset[1] < 1:
                raise ValueError("bad keyset")
        cursor_ws = body["ws"]
        cursor_fp = body["f"]
    except (ValueError, KeyError, TypeError, IndexError):
        raise InvalidCursor("cursor payload is malformed")

    if cursor_ws != ws:
        raise InvalidCursor("cursor belongs to a different workspace")
    if cursor_fp != filter_fingerprint(ws, actor, type_):
        raise CursorMismatch("filters changed; start the feed again")
    if as_of > now + CLOCK_SKEW:
        raise InvalidCursor("cursor snapshot is in the future")
    if now - as_of > MAX_SNAPSHOT_AGE:
        raise CursorExpired("snapshot expired; reload the feed")
    if keyset is not None and keyset[0] > as_of:
        raise InvalidCursor("keyset lies outside its snapshot")
    return as_of, keyset


# ---------- database access ----------

def new_snapshot(conn, settle: timedelta = DEFAULT_SETTLE) -> datetime:
    """Snapshot horizon: database now() minus the settle window. One clock: the primary's."""
    (db_now,) = conn.execute("SELECT now()").fetchone()
    return db_now - settle


def _item(row) -> dict:
    id_, created_at, actor_id, type_, object_type, object_id, payload = row
    return {
        "id": id_,
        "created_at": _iso(created_at),
        "actor_id": actor_id,
        "type": type_,
        "object_type": object_type,
        "object_id": object_id,
        "payload": payload,
    }


def fetch_page(conn, ws: str, as_of: datetime, keyset: Optional[tuple], limit: int,
               actor: Optional[str] = None, type_: Optional[str] = None):
    """Return (items, has_more, next_keyset). next_keyset is None when has_more is False."""
    check_limit(limit)
    clauses = ["workspace_id = %s", "deleted_at IS NULL", "created_at <= %s"]
    params: list = [ws, as_of]
    if keyset is not None:
        clauses.append("(created_at, id) < (%s, %s)")
        params += [keyset[0], int(keyset[1])]
    if actor is not None:
        clauses.append("actor_id = %s")
        params.append(actor)
    if type_ is not None:
        clauses.append("type = %s")
        params.append(type_)
    sql = (f"SELECT {ITEM_COLUMNS} FROM activity_events "
           f"WHERE {' AND '.join(clauses)} "
           "ORDER BY created_at DESC, id DESC LIMIT %s")
    params.append(limit + 1)  # one extra row tells us whether another page exists
    rows = conn.execute(sql, params).fetchall()
    has_more = len(rows) > limit
    rows = rows[:limit]
    next_keyset = None
    if has_more and rows:
        last = rows[-1]
        next_keyset = (last[1], last[0])  # (created_at, id)
    return [_item(r) for r in rows], has_more, next_keyset


def new_count(conn, ws: str, as_of: datetime, actor: Optional[str] = None,
              type_: Optional[str] = None, settle: timedelta = DEFAULT_SETTLE,
              cap: int = COUNT_CAP) -> int:
    """Settled events newer than the snapshot. Capped so polling stays cheap."""
    clauses = ["workspace_id = %s", "deleted_at IS NULL", "created_at > %s",
               "created_at <= now() - make_interval(secs => %s)"]
    params: list = [ws, as_of, settle.total_seconds()]
    if actor is not None:
        clauses.append("actor_id = %s")
        params.append(actor)
    if type_ is not None:
        clauses.append("type = %s")
        params.append(type_)
    sql = (f"SELECT count(*) FROM (SELECT 1 FROM activity_events "
           f"WHERE {' AND '.join(clauses)} LIMIT %s) AS capped")
    params.append(cap)
    (n,) = conn.execute(sql, params).fetchone()
    return n
