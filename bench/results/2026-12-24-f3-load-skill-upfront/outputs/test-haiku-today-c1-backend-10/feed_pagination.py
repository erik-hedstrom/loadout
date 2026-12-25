"""Reference logic for snapshot-bounded keyset pagination over an activity feed.

Production target is PostgreSQL (schema.sql, feed_queries.sql). This module runs the
same logic on sqlite3 so the tests need no server. The SQL is kept portable:
row-value comparison, LIMIT, IN, COALESCE.

Times are integer microseconds since the Unix epoch. In Postgres, convert the cursor
value to a timestamptz with datetime arithmetic (exact), not floats.

Not run in this session. Verified by reading; run test_feed_pagination.py to check.
"""

import base64
import hashlib
import hmac
import json
import time

PAGE_DEFAULT = 50
PAGE_MAX = 100
CURSOR_TTL_S = 30 * 60        # absolute snapshot lifetime; carried forward, not renewed per page
CLOCK_SKEW_S = 60
OVERLAP_US = 60 * 1_000_000   # refresh re-reads this far before the client's newest-seen time
REFRESH_MAX = 100
CURSOR_VERSION = 1


class FeedError(Exception):
    """Maps to an HTTP status and a stable machine-readable code."""

    def __init__(self, status, code, message=None):
        super().__init__(message or code)
        self.status = status
        self.code = code


# --------------------------------------------------------------------------- helpers

def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64d(text: str) -> bytes:
    try:
        return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
    except (ValueError, TypeError) as exc:
        raise FeedError(400, "invalid_cursor") from exc


def _check_limit(limit, maximum):
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= maximum:
        raise FeedError(400, "invalid_limit", f"limit must be an integer from 1 to {maximum}")


def normalize_filters(workspace_id, verbs=(), actor_id=None):
    """Canonical filter set. The cursor is bound to a fingerprint of this set."""
    if not isinstance(workspace_id, str) or not workspace_id:
        raise FeedError(400, "invalid_request", "workspace_id is required")
    return {"ws": workspace_id, "verbs": sorted(set(verbs)), "actor": actor_id}


def fingerprint(filters) -> str:
    blob = json.dumps(filters, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(blob).hexdigest()[:16]


def _sign(body: str, key: bytes) -> str:
    return _b64e(hmac.new(key, body.encode("ascii"), hashlib.sha256).digest()[:16])


def encode_cursor(key: bytes, payload: dict) -> str:
    body = _b64e(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8"))
    return f"{body}.{_sign(body, key)}"


def decode_cursor(key: bytes, token, fp: str, now_s: int) -> dict:
    if not isinstance(token, str) or token.count(".") != 1:
        raise FeedError(400, "invalid_cursor")
    body, sig = token.split(".")
    if not hmac.compare_digest(sig, _sign(body, key)):
        raise FeedError(400, "invalid_cursor", "signature mismatch")
    try:
        payload = json.loads(_b64d(body))
    except ValueError as exc:  # includes UnicodeDecodeError
        raise FeedError(400, "invalid_cursor") from exc
    if not isinstance(payload, dict) or payload.get("v") != CURSOR_VERSION:
        raise FeedError(400, "invalid_cursor", "unsupported cursor version")
    if payload.get("f") != fp:
        raise FeedError(400, "invalid_cursor", "cursor was issued for different filters")
    for field in ("ca", "id", "h", "sat"):
        value = payload.get(field)
        if isinstance(value, bool) or not isinstance(value, int):
            raise FeedError(400, "invalid_cursor", f"field {field} must be an integer")
    if payload["sat"] > now_s + CLOCK_SKEW_S:
        raise FeedError(400, "invalid_cursor", "snapshot time is in the future")
    if now_s - payload["sat"] > CURSOR_TTL_S:
        raise FeedError(410, "cursor_expired", "browse snapshot expired; restart from the first page")
    return payload


def _filter_clauses(filters):
    clauses = ["workspace_id = ?", "deleted_at IS NULL", "visibility = 'workspace'"]
    params = [filters["ws"]]
    if filters["verbs"]:
        clauses.append("verb IN (" + ",".join("?" for _ in filters["verbs"]) + ")")
        params.extend(filters["verbs"])
    if filters["actor"] is not None:
        clauses.append("actor_id = ?")
        params.append(filters["actor"])
    return clauses, params


_COLUMNS = "id, created_at, actor_id, verb, object_id"


def _rows_to_items(rows):
    return [
        {"id": r[0], "created_at": r[1], "actor_id": r[2], "verb": r[3], "object_id": r[4]}
        for r in rows
    ]


# --------------------------------------------------------------------------- browsing

def get_page(conn, key: bytes, filters, limit=PAGE_DEFAULT, cursor=None, now_s=None) -> dict:
    """First page (cursor=None) or next page. Returns items, next_cursor, limit."""
    now_s = int(time.time()) if now_s is None else now_s
    _check_limit(limit, PAGE_MAX)
    fp = fingerprint(filters)
    clauses, params = _filter_clauses(filters)

    if cursor is None:
        # Freeze point: everything with id <= snapshot_head existed when the session began.
        snapshot_head = conn.execute("SELECT COALESCE(MAX(id), 0) FROM activity_events").fetchone()[0]
        session_start = now_s
    else:
        payload = decode_cursor(key, cursor, fp, now_s)
        snapshot_head, session_start = payload["h"], payload["sat"]
        clauses.append("(created_at, id) < (?, ?)")
        params.extend([payload["ca"], payload["id"]])

    clauses.append("id <= ?")
    params.append(snapshot_head)

    sql = (
        f"SELECT {_COLUMNS} FROM activity_events WHERE " + " AND ".join(clauses)
        + " ORDER BY created_at DESC, id DESC LIMIT ?"
    )
    rows = conn.execute(sql, params + [limit + 1]).fetchall()
    has_more = len(rows) > limit
    rows = rows[:limit]

    next_cursor = None
    if has_more:
        last = rows[-1]
        next_cursor = encode_cursor(key, {
            "v": CURSOR_VERSION,
            "f": fp,
            "ca": last[1],
            "id": last[0],
            "h": snapshot_head,
            "sat": session_start,
        })
    return {"items": _rows_to_items(rows), "next_cursor": next_cursor, "limit": limit}


# --------------------------------------------------------------------------- refresh

def get_updates(conn, filters, since_us: int, limit=REFRESH_MAX) -> dict:
    """Activity at or after (since_us - OVERLAP_US). Not frozen. Client dedupes by id.

    since_us is the created_at of the newest item the client has displayed. The overlap
    re-reads a little older activity so late commits are not missed.
    """
    _check_limit(limit, REFRESH_MAX)
    if isinstance(since_us, bool) or not isinstance(since_us, int) or since_us < 0:
        raise FeedError(400, "invalid_since", "since must be a non-negative integer (microseconds)")
    clauses, params = _filter_clauses(filters)
    clauses.append("created_at >= ?")
    params.append(since_us - OVERLAP_US)
    sql = (
        f"SELECT {_COLUMNS} FROM activity_events WHERE " + " AND ".join(clauses)
        + " ORDER BY created_at DESC, id DESC LIMIT ?"
    )
    rows = conn.execute(sql, params + [limit + 1]).fetchall()
    truncated = len(rows) > limit
    return {"items": _rows_to_items(rows[:limit]), "truncated": truncated}
