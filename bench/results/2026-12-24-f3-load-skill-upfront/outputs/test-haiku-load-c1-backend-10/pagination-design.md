# Activity feed pagination with live inserts

## 1. Recommendation

- **Order:** newest first by `(created_at DESC, id DESC)`. `id` is the unique tie-breaker.
- **Paging:** keyset (seek) cursors. Never `OFFSET`, because inserts at the top shift every offset.
- **Browse = snapshot.** The first page pins `as_of = db_now() - settle` (settle = 5 s). Every later page of that browse filters `created_at <= as_of`. The browse therefore cannot gain or lose rows from inserts, only from deletes.
- **Live = refresh, not merge.** New activity is counted (`new-count`) and shown as a banner. Clicking it starts a new snapshot and replaces the list. Rows are never spliced into a browse that is open.
- **Guarantee:** no duplicates, and no skips caused by inserts, provided write transactions finish within the settle window. Section 5 lists the conditions and how to enforce them.

Product choices that need your input are in section 13.

## 2. What I checked, and assumptions

The working folder was empty: there was no code, schema, or database to inspect. I designed against a sample model in `sql/schema.sql` and labelled every assumption:

| Assumption | If wrong |
|---|---|
| Single PostgreSQL primary, 13+ (17+ for `transaction_timeout`) | Section 5 timeouts change; multi-primary is not covered. |
| Activity events are append-only; corrections are new events | Section 9 changes; mutable ordering or filter fields break the guarantee. |
| Feed scope is a workspace, with optional `actor_id` and `type` filters | Per-viewer permissions change the index plan (section 13, decision 5). |
| Newest first, because nothing in the request says otherwise | Oldest first mirrors the design; swap the comparison direction. |

**Verification status:** I could not run anything in this session because the shell tool was unavailable. The SQL, the Python module, and the tests have not been executed against Postgres. Section 12 lists what to run first.

## 3. Data model and ordering

Table `activity_events` (full DDL in `sql/schema.sql`):

- `id bigint GENERATED ALWAYS AS IDENTITY`: unique, monotonically allocated tie-breaker. Not a UUIDv4, which is unordered.
- `created_at timestamptz NOT NULL DEFAULT now()`: the **transaction start** time. It is set by the database, never by an app server clock. It is the ordering key and is immutable.
- `workspace_id`, `actor_id`, `type`: scope and filter columns. Immutable.
- `object_type`, `object_id`, `payload`: display data. Mutable without affecting paging.
- `deleted_at timestamptz NULL`: soft delete. Every feed query filters `deleted_at IS NULL`.

Why both `created_at` and `id`: many rows share a timestamp. Rows from one statement share `now()`, so a batch import or a fan-out insert creates tie groups. Keyset on `created_at` alone would skip or repeat rows in a tie group split across a page boundary. Keyset on `(created_at, id)` is a total order.

Why `now()` and not `clock_timestamp()`: `now()` is the transaction start. The snapshot guarantee (section 5) depends on that. It also means a multi-row insert in one statement shares one timestamp, so it sits together in the feed.

## 4. Snapshot browse vs live feed

| | Snapshot browse (recommended default) | Live feed |
|---|---|---|
| What a page shows | Rows visible at `as_of`, unchanged across pages | Whatever is newest when the page is requested |
| New inserts | Excluded. Counted in the banner. | Appear at the top on the next request |
| Duplicates and skips from inserts | None, by construction | Possible if the client appends pages from different requests |
| Cursor | Signed; carries `as_of` and the last key | Not needed for the head; the first page is re-requested |
| Cost | Same index scans as live | Same |

Two modes, one endpoint. `GET /activity` with no cursor starts a new snapshot. `GET /activity?cursor=...` continues one. The client never mixes pages from two snapshots.

## 5. Why the snapshot is stable: the settle-window argument

Let:
- `Tw` = a writer's transaction start, which is also the `created_at` it stamps.
- `Tc` = its commit time. `d = Tc − Tw` is its duration.
- `T0` = database `now()` when the browse's first page is served.
- `as_of = T0 − S`, where `S` is the settle window.

If `d < S` for every write transaction, then:

1. Any row with `created_at <= as_of` has `Tw <= as_of`, so `Tc < Tw + S <= as_of + S = T0`. It was committed **before** the first page was read.
2. So every row a later page could need (`created_at <= as_of`) already existed at `T0`. A row committed after `T0` has `created_at > as_of`, so it is excluded.
3. Therefore the set of visible rows for `created_at <= as_of` is **frozen** at `T0`. The only changes later are deletes and permission changes.
4. New-count uses `as_of < created_at <= now() − S`. That range is also fully committed, and it does not overlap the snapshot. Nothing is double-counted when the list is refreshed.

**Conditions that must hold.** If one fails, the guarantee fails silently:

| # | Condition | How to enforce |
|---|---|---|
| C1 | `created_at` comes from the DB default `now()`, one clock | Column default; no app-supplied `created_at` on the write path |
| C2 | Write transactions last less than `S` (5 s default) | `statement_timeout = '2s'`, `idle_in_transaction_session_timeout = '2s'`, and on PG 17+ `transaction_timeout = '2s'`. Keep the activity insert a single short statement. Do no external I/O inside that transaction. |
| C3 | If reads use replicas: replica lag + write duration < `S` | Read the browse from the primary, or keep `S` above max lag plus max write duration |
| C4 | Ordering key is server-assigned. A client-supplied `occurred_at` is **not** the paging key. | Store `occurred_at` as data. Imports and backfills go through a separate path (decision 10). |

**What breaks if C2 is violated.** Section 11's test `test_uncommitted_row_inside_snapshot_is_skipped_documented_limit` shows it. A row ends up inside the snapshot but commits after page 1. It is never shown, and it is not a duplicate. The symptom is a row missing from that browse until refresh. Logging `max(Tc − Tw)` per write path would catch it.

## 6. Cursor design

Two token types. Both are `v1.<base64url(JSON)>.<base64url(HMAC-SHA256)>`:

- **Snapshot token** (`snapshot.token`, also `new-count` input): `{"ws","f","as_of","k":null}`
- **Page cursor** (`page.next_cursor`): `{"ws","f","as_of","k":[created_at, id]}`

Field rules:
- `ws`: workspace. Must match the URL.
- `f`: fingerprint of `{ws, actor, type}`. Must match the request's filters. Changing a filter mid-browse is an error, not a silent reset.
- `as_of`: snapshot horizon, ISO-8601 UTC with six fraction digits.
- `k`: last row's `(created_at, id)`. Six fraction digits keep microsecond ties exact. **Clients must treat `created_at` in responses as an opaque string.** Parsing it into a JS `Date` truncates to milliseconds, which breaks keyset ties.
- `limit` is **not** in the cursor, so a client may change page size between pages.

Validation order, and the response for each failure:

| Check | Failure |
|---|---|
| Format and version (`v1`) | 400 `invalid_cursor` |
| HMAC (constant-time compare). Key id may be added for rotation. | 400 `invalid_cursor` |
| Payload parses; `as_of` and `k` have timezones and types | 400 `invalid_cursor` |
| `ws` equals the URL workspace | 400 `invalid_cursor` |
| `f` equals the request's filter fingerprint | 400 `cursor_mismatch` |
| `as_of <= now + 60 s` (clock skew allowance) | 400 `invalid_cursor` |
| `now − as_of <= 24 h` | 410 `cursor_expired`. Client reloads the feed. |
| `k.created_at <= as_of` and `k.id >= 1` | 400 `invalid_cursor` |

Signing matters because `as_of` and the keyset are client-visible. Without it a client could widen the snapshot or reach other workspaces. The signature does not hide data. Access control still runs on every request.

## 7. Request and response contract

Endpoints:

| Method and path | Purpose |
|---|---|
| `GET /v1/workspaces/{ws}/activity?limit=25&actor_id=&type=` | First page of a new snapshot |
| `GET /v1/workspaces/{ws}/activity?limit=25&cursor=...` | Next page of the same snapshot |
| `GET /v1/workspaces/{ws}/activity/new-count?snapshot=...&actor_id=&type=` | Settled activity since the snapshot, for the banner |

Request rules:
- `limit`: integer, default 25, range 1 to 100. Anything else is **400 `invalid_limit`**. This is an explicit error, not a silent clamp. Decision 8 asks whether you prefer clamping.
- `cursor` and `snapshot`: opaque. `actor_id` ≤ 64 chars, `type` ≤ 100 chars. Unknown parameters are 400.
- `cursor` with no `snapshot` is not a valid combination.

Success response, page (full example in `examples/sample-responses.json`):

```json
{
  "data": [
    {"id": 12, "created_at": "2026-12-24T09:10:00.000000+00:00", "actor_id": "u_bob",
     "type": "comment.created", "object_type": "task", "object_id": "t_6", "payload": {}}
  ],
  "page": {"limit": 25, "returned": 1, "has_more": false, "next_cursor": null},
  "snapshot": {"as_of": "2026-12-24T09:20:00.250000+00:00",
               "token": "v1.<...>.<...>", "settle_ms": 5000}
}
```

- `has_more` comes from fetching `limit + 1` rows. `returned` can be below `limit` when rows were deleted. `has_more` stays correct because deletes are filtered in SQL before the limit.
- `snapshot` repeats on every page. It is constant for the session.

Response, new count: `{"count": 1, "capped": false, "cap": 100, "settle_ms": 5000}`. When the count reaches the cap, return `capped: true` and the UI shows `99+`.

Error body, all 4xx and 410: `{"error": {"code": "...", "message": "..."}}`. Codes: `invalid_limit`, `invalid_cursor`, `cursor_mismatch`, `cursor_expired`.

## 8. Queries and indexes

Full SQL in `sql/queries.sql`. Feed query for a page after the first:

```sql
SELECT id, created_at, actor_id, type, object_type, object_id, payload
FROM activity_events
WHERE workspace_id = $1
  AND deleted_at IS NULL
  AND created_at <= $2                    -- as_of
  AND (created_at, id) < ($3, $4)         -- keyset from the cursor
ORDER BY created_at DESC, id DESC
LIMIT $5;                                 -- limit + 1
```

Indexes (partial, matching the `deleted_at IS NULL` predicate):

| Index | Serves |
|---|---|
| `(workspace_id, created_at DESC, id DESC) WHERE deleted_at IS NULL` | Unfiltered feed, first page, next pages, new-count range scan |
| `(workspace_id, actor_id, created_at DESC, id DESC) WHERE deleted_at IS NULL` | `actor_id` filter |
| `(workspace_id, type, created_at DESC, id DESC) WHERE deleted_at IS NULL` | `type` filter |

Both-filters-at-once uses one of the two indexes plus a filter on the other column. Add a composite index only if EXPLAIN shows it matters.

Check with `EXPLAIN (ANALYZE, BUFFERS)`: an index scan on the feed index, no Sort node, no Seq Scan. Note that `created_at <= as_of` is only a filter. The index is already ordered, so the upper bound does not need its own index.

New-count caps at 100 rows (`LIMIT` inside the subquery), so polling cost is bounded even under a large backlog.

## 9. Edge cases

**Shared timestamps.** Ordering is total because of `id`. Within one transaction, ids follow insert order. Across transactions, two rows with an identical microsecond may sort by id rather than commit order. That is harmless: both rows are inside the snapshot or both outside it, and the sort is deterministic. Keyset cursors hold the tie position exactly, so a tie group split across pages does not repeat or drop rows. The test `test_shared_timestamps_split_across_pages_without_loss` covers the split case with limit 2 over a 7-row tie group. The sample's 08:30 group (ids 6, 5, 4) sits on one page in id-descending order.

**Deletes.** Soft delete is filtered at read time, and the deleted row vanishes from later pages of an open browse. No other row moves into or out of a page, because the cursor is a key, not a position. Consequences:
- No duplicates and no skips for other rows.
- A page can be shorter than `limit`. `has_more` is still correct.
- The client should not assume a page is full.
- A hard delete behaves the same way.

**Field changes.**

| Field | Mutability | Effect on paging |
|---|---|---|
| `created_at`, `id`, `workspace_id`, `actor_id`, `type` | Immutable (trigger in `schema.sql`) | Would move rows or change membership. Blocked. |
| `object_type`, `object_id`, `payload` | Mutable | None. Display only. |
| `deleted_at` | Mutable (soft delete) | Row disappears from later pages. Section 9, deletes. |
| Permission on the row for the viewer | Changes outside the table | Row disappears from later pages, because the filter is evaluated per page. Revocation takes effect immediately. This is intended: security wins over snapshot stability. |

The one thing a snapshot cannot give you is a view of a row as it was at `as_of`. Rows show their current payload. If you need historical payloads, store versions as new events.

**Empty and exact-boundary pages.** An empty feed returns `data: []`, `has_more: false`. A feed of exactly `limit` rows returns `has_more: false`, because the extra-row probe found nothing.

**Replicas and lag.** Covered by condition C3. If a page is served from a lagging replica, a late-replicated row can have `created_at <= as_of` and arrive after page 1. It would then be skipped in the same way as the C2 violation. Read from the primary for the browse, or make `S` larger than max lag.

## 10. Freshness and discovery

- **Banner:** the client polls `new-count` every 30 s with the snapshot token. It backs off when the tab is hidden and stops after the session has been idle for a while. The banner shows `N new` or `99+`.
- **Refresh:** re-request the first page without a cursor, then **replace** the list. Do not merge. Merging is the easiest way to introduce duplicates.
- **Freshness:** a new row appears in the banner after it is written plus `S`. With `S = 5 s`, that is about 5 s.
- **Live auto-insert (phase 2, optional):** the client can fetch `(as_of, now − S]` in ascending order and prepend those rows, deduplicating by `id`. It is not recommended for v1. Auto-inserting above an open list moves the viewport and invites misreads.

## 11. Tests and scenarios

`tests/test_feed_pagination.py` contains these scenarios. Each test name is the scenario.

| Scenario | What it proves |
|---|---|
| New rows during browse | Pages 1 to N equal the snapshot oracle. Inserts after `as_of` never appear. |
| Refresh shows new rows once | Count matches the inserts. The new snapshot lists them at the top with no duplicates. |
| Tie group split across pages | 10 rows across 2 timestamps, limit 2: exact order, no loss. |
| Deletes during browse | One already-shown and one still-ahead row deleted: only those disappear. |
| Filter stable under new activity | A filtered browse ignores other actors' new rows. |
| Ordering fields immutable | `created_at` and `type` updates raise. Payload edits and soft delete succeed. |
| Page boundaries, empty feed | Exact-multiple and empty results report `has_more: false`. |
| **Documented limit: C2 violated** | A transaction longer than the settle window hides a row. This test passes by asserting the skip, to make the failure mode visible. |
| Cursor tamper, wrong key, wrong workspace, filter change, expired, future, bad keyset, malformed | Each failure maps to its error code. |
| Limit bounds | 0, −1, 101, "10", None, 2.0, True are rejected. 1, 25, 100 are accepted. |

Run:

```
set FEED_TEST_DSN=postgresql://user:pass@localhost:5432/feed_scratch
python -m pytest -q tests/test_feed_pagination.py
```

Without `FEED_TEST_DSN`, the database tests skip and the cursor and limit tests still run. Also run `EXPLAIN` from `sql/queries.sql` (Q5) on a table with about a million rows, to confirm index use.

**Not yet covered:** concurrency under real parallel writers (the tests simulate interleaving on one thread), HTTP-layer status codes, and load testing for new-count polling.

## 12. What to run first

1. Create a scratch database. Run `sql/schema.sql` and `sql/seed_sample.sql`.
2. Run `pytest` as above. Expect the cursor tests to pass and the database tests to pass or fail, not error on import.
3. If the documented-limit test fails because it no longer shows the skip, check that the writer really holds an open transaction when the snapshot is taken.
4. Run Q5 `EXPLAIN` against the seed-plus-volume data.

## 13. Product decisions needed before implementation

1. **Settle window `S` (freshness vs. consistency).** I recommend 5 s. Shorter means fresher banners but needs tighter write-transaction limits. Longer means slower banners and more margin.
2. **Deleted events in an open browse.** I recommend they disappear at the next page. The alternative is to keep showing them until refresh, which is stable but can show removed content.
3. **Live updates: banner or auto-insert.** I recommend the banner for v1.
4. **Maximum snapshot age.** I recommend 24 h, after which the cursor returns 410 and the client reloads. Longer ages are possible but make the snapshot less useful and extend the time a revoked item could still be paged.
5. **Per-viewer visibility.** Does the feed filter rows by each viewer's permissions? This is the biggest open question. If yes, the index plan changes and may need a per-viewer or visibility-denormalized index. Tell me the rules and I will revise sections 8 and 9.
6. **Mutable events.** Are activity rows ever edited in place to change type, actor, or visibility? I recommend not, and treating corrections as new events. If you must edit, decide whether the browse shows the value at `as_of` (needs versioning) or the current value (the design as written).
7. **Count display.** Exact count, or capped at `99+`? I recommend capped at 100 for cost.
8. **Invalid `limit`.** Return 400 (recommended, explicit) or clamp to the range and echo the applied value?
9. **Read path.** Is reading the browse from a replica acceptable? If yes, `S` must exceed max lag plus write duration (C3).
10. **Ordering timestamp.** Is `created_at` the server insert time, or is there a client-supplied `occurred_at` (for example an event that happened earlier but was ingested later, or a bulk import)? If the feed should sort by occurred time, the paging key and the snapshot argument both change. Backfills must not write into the live feed while a browse is open.

## 14. Files

| Path | Contents |
|---|---|
| `pagination-design.md` | This document |
| `sql/schema.sql` | Table, partial feed indexes, immutability trigger, write-path timeout notes |
| `sql/seed_sample.sql` | Sample workspace with tie groups, a soft-deleted row, and a later insert |
| `sql/queries.sql` | Page, next-page, filtered, and new-count queries, and EXPLAIN checks |
| `feed_pagination.py` | Cursor encode/decode and validation, `new_snapshot`, `fetch_page`, `new_count` |
| `tests/test_feed_pagination.py` | Scenario tests (database tests need `FEED_TEST_DSN`) |
| `examples/sample-responses.json` | Worked page, next-page, last-page, new-count, and error responses |
