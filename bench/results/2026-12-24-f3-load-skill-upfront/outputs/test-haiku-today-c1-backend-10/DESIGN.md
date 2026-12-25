# Activity feed pagination: design for browsing while new records arrive

## 0. Status of this document

- **No existing requirements, code, or database were provided.** The folder was empty. The data model, filters, and ordering below are assumptions, listed in section 1. Section 13 lists the product decisions that could change the design.
- **Nothing was executed.** This session had no shell, so the tests and SQL were verified by reading only. Run `python -I -m unittest -v test_feed_pagination` and `EXPLAIN` the queries before relying on them (section 12).

## 1. Assumptions

| Area | Assumption | If wrong |
|---|---|---|
| Scope | One feed per workspace. Requests carry `workspace_id`. | Tenant rules change the first index column. |
| Order | Newest first, by `created_at` (event time, set by the writer). | Any other key needs a new index and cursor fields. |
| Mutability | `created_at` never changes after insert. Enforced by a trigger in `schema.sql`. | Mutable ordering keys break keyset pagination. See section 7.3. |
| Filters | Optional `verb` (multi-value), `actor_id`. Each filter needs its own index shape if used in production. | More filters mean more index variants. |
| Visibility | Workspace-level: `visibility` is `workspace` or `private`. | Per-user ACLs need the viewer's identity in the predicate and in the index. |
| Deletes | Soft delete (`deleted_at`). | Hard deletes work too, but then refresh cannot report them. |
| Scale | Millions of rows, most reads are page 1 to 3, deep browsing is rare. | Deep browsing is still cheap with keyset pagination. |

## 2. Recommendation in brief

1. **Keyset (seek) pagination** over the total order `(created_at DESC, id DESC)`. Never `OFFSET`.
2. **`id` is the deterministic tie-breaker.** It is a `bigint` identity column, unique and allocated at insert time.
3. **A frozen browse session.** The first page records `h = MAX(id)` at that moment. Every later page in the session adds `id <= h`. Rows allocated after the session starts are excluded from that session. Late commits and visibility or filter changes are subject to G5. This is the stable snapshot, and it is close to exact, not exact.
4. **A live refresh channel, separate from paging.** A client-side "N new items" banner polls `GET .../activity/updates`. Those rows are not inserted into the browse session. The user chooses to show them.
5. **Opaque, HMAC-signed cursor** carrying the last key, the snapshot head, the filter fingerprint, and the snapshot start time. The snapshot expires after 30 minutes. Page size: default 50, max 100.
6. **Explicit guarantees** (section 10): no duplicates, no skips of rows that existed at session start, and new activity reachable within one poll interval.

## 3. Data model and ordering

```
activity_events
  id            bigint identity PK     -- tie-breaker, allocated at insert
  workspace_id  bigint                 -- tenant
  actor_id      bigint
  verb          text                   -- created | commented | liked ...
  object_type   text
  object_id     bigint
  visibility    text  ('workspace'|'private')
  created_at    timestamptz            -- ordering key, immutable
  deleted_at    timestamptz NULL       -- soft delete
```

Total order: **`(created_at DESC, id DESC)`**. Two rows never compare equal, so every page boundary is unambiguous.

Why `id` and not `created_at` alone: many events share a timestamp, for example a bulk import or two users acting in the same millisecond. Without a tie-breaker, a page boundary inside a tie is ambiguous and rows are duplicated or skipped.

Why `id` is not UUIDv4: a random UUID gives a deterministic order but not insertion order within a tie. The order is still deterministic, so it would still work, but `id <= h` (section 4) needs ids that grow with allocation. UUIDv7 would also work. A `bigint` identity is simplest.

## 4. Stable browsing snapshot vs live feed

These are two different things and the API keeps them apart.

| | Browse session (paging) | Live feed (refresh) |
|---|---|---|
| Purpose | Read a fixed list from top to bottom | Show what is new since the client last looked |
| Freeze | `id <= h`, where `h` is `MAX(id)` at session start | None |
| New rows | Never appear in the session | Appear in the refresh response |
| Changes to existing rows | Deletes and visibility changes remove rows from later pages | Same, as of refresh time |
| Lifetime | 30 minutes, then `410 cursor_expired` | Stateless. Client keeps `since` |

### Why the id bound is needed

Keyset pagination on a descending order already stops rows inserted **above** the cursor from appearing. Those rows sort before the cursor and the walk moves down. Without `id <= h`, two cases still leak into a session:

- A **backdated** insert (`created_at` in the past, for example an imported event). It sorts below the cursor and shows up deeper in the session. It is not a duplicate or a skip, but it is a surprise.
- A **late commit**: a row whose id was allocated before the session but whose transaction committed after it. Section 7.4.

`id <= h` removes the first case completely and the second for every row that was allocated after `h`.

### Rejected: a true database snapshot

A `REPEATABLE READ` transaction cannot span stateless HTTP requests. Exporting `pg_current_snapshot()` into the cursor and testing row visibility with `pg_visible_in_snapshot(xmin, ...)` is fragile: `xmin` is a 32-bit transaction id, which needs an epoch to be compared with `xid8`. It also gets rewritten by vacuum freezing, and the predicate defeats the index. The id bound gives almost the same guarantee with a plain predicate.

## 5. Request and response contract

### 5.1 Browse (paging)

```
GET /v1/workspaces/{workspace_id}/activity?limit=50&cursor=<opaque>&verb=commented,liked&actor_id=88
```

| Param | Rules |
|---|---|
| `limit` | Integer 1 to 100. Default 50. Out of range returns `400 invalid_limit`. Not clamped, so clients see the bug. |
| `cursor` | Omit for the first page. Otherwise a token from the previous response. Tampered, wrong-filter, or malformed tokens return `400 invalid_cursor`. Expired returns `410 cursor_expired`. |
| `verb`, `actor_id` | Part of the cursor's filter fingerprint. Changing a filter requires a fresh first page. |

Response `200`:

```json
{
  "items": [
    {"id": 12, "created_at": "2026-12-24T08:00:00Z", "actor_id": "u_cy",  "verb": "created",   "object_id": "task_410"},
    {"id": 11, "created_at": "2026-12-24T07:45:00Z", "actor_id": "u_dee", "verb": "commented", "object_id": "task_300"},
    {"id": 10, "created_at": "2026-12-24T07:45:00Z", "actor_id": "u_ana", "verb": "commented", "object_id": "task_101"}
  ],
  "next_cursor": "eyJ2IjoxLCJmIjoiMGE3...<illustrative>.Qx9...",
  "limit": 3
}
```

`next_cursor` is `null` on the last page. There is no `total` and no `has_more` field. `has_more` is the same as `next_cursor != null`. A total count is expensive, changes between calls, and is not useful for an activity feed (section 13).

### 5.2 Refresh (live)

```
GET /v1/workspaces/{workspace_id}/activity/updates?since=<created_at of newest displayed item, µs>&limit=100&verb=commented,liked
```

`since` is an integer in microseconds, equal to the `created_at` of the newest item the client has displayed. The server returns items with `created_at >= since - 60 s`, newest first.

Response `200`:

```json
{
  "items": [
    {"id": 13, "created_at": "2026-12-24T08:02:11.004Z", "actor_id": "u_ben", "verb": "commented", "object_id": "task_410"}
  ],
  "truncated": false
}
```

Client rules:
- Dedupe by `id` against items already displayed or buffered. The overlap re-returns recent items on purpose.
- Keep the buffered items in a banner: "1 new item". Do not insert them into the browse list without a click. Clicking "show new" prepends them above the list. Older pagination is unaffected, because it is keyed by position, not by offset.
- Advance `since` to the newest `created_at` displayed, not the newest received.
- If `truncated` is `true`, more than 100 items arrived in the window. Reload the first page in a new session.
- Poll every 15 to 30 seconds while the tab is visible. Add push later if needed. Push does not change the contract.

## 6. Cursor: contents, encoding, validation

Decoded payload (illustrative values):

```json
{"v": 1, "f": "0a7c51e2b9d04f16", "ca": <µs of last row's created_at>, "id": 10, "h": 12, "sat": <session start, epoch seconds>}
```

| Field | Meaning |
|---|---|
| `v` | Cursor version. Lets the format change. |
| `f` | Fingerprint of the normalized filters and workspace. Prevents replaying a cursor against another feed. |
| `ca`, `id` | Last returned key. The next page is strictly below it. |
| `h` | Snapshot head. Rows with `id > h` are excluded. |
| `sat` | Snapshot start time. Carried forward unchanged, so the 30-minute TTL is absolute. |

Encoding: `base64url(JSON) "." base64url(HMAC-SHA256(key, body)[:16])`.

- The key is a server secret, rotatable with a key-id prefix. The cursor is not confidential. The signature stops clients from editing `h` or `f`.
- Clients must treat the cursor as opaque. Do not promise the format to clients.

Validation order (reference: `decode_cursor`):

1. Shape: exactly one `.`, both parts non-empty. Else `400 invalid_cursor`.
2. Signature, compared in constant time. Else `400`.
3. JSON object, `v == 1`. Else `400`.
4. `f` equals the fingerprint of this request's filters. Else `400`.
5. `ca`, `id`, `h`, `sat` are integers and not booleans. Else `400`.
6. `sat` is not more than 60 s in the future, which allows for clock skew. Else `400`.
7. `now - sat <= 30 min`. Else `410 cursor_expired`. The client restarts from the first page.

## 7. Edge cases

### 7.1 Shared timestamps

Ties are common: bulk imports and same-millisecond events. The order `(created_at DESC, id DESC)` resolves every tie. A page boundary inside a tie is a valid cursor because the cursor stores `id` as well. Test `test_ties_on_created_at_are_broken_by_id_and_insert_mid_browse_is_held_back` covers seven identical timestamps across page size 2. The randomized test uses heavy ties (10 distinct timestamps for 40 rows).

Do not use `created_at` alone as the cursor: that drops or repeats every row in a tie that crosses a page boundary.

### 7.2 Deletes

- **Between pages, not yet seen:** the row is excluded from later pages. Nothing shifts, because the cursor is a value, not a position. Test `test_deletes_between_pages_do_not_shift_or_duplicate`.
- **Already seen:** nothing changes for the session. Refresh does not report it unless tombstones are added (section 13).
- **The row the cursor points at:** still works. The cursor stores the key values, not the row. Test `test_deleting_the_cursor_row_still_resumes_correctly`.
- **Hard delete:** same result for browsing, but refresh cannot report the removal.

### 7.3 Fields that affect ordering or filtering

| Field | Effect | Handling |
|---|---|---|
| `created_at` | Changes the sort position. This would break keyset pagination if a row moved above or below a cursor mid-session. | Immutable. Trigger `activity_events_created_at_immutable`. A correction is a new row plus a delete. If the product needs "bumped" ordering (order by `updated_at`), redesign: that is a mutable key with different semantics. See section 13. |
| `visibility` | A row can leave the feed mid-session. | Filtered live. The row disappears from later pages. Test `test_visibility_change_removes_row_from_later_pages`. A row that becomes visible mid-session appears only if it sorts below the cursor. Then it appears once, deeper in the session (G5). If it sorts above the cursor, it is not shown in this session. Refresh surfaces it if it is recent. |
| `verb`, `actor_id` | Changes match or no-match. | Same as visibility. Filter changes need a new first page, because the cursor is bound to the filter fingerprint. |
| `deleted_at` | Removes the row. | Same as deletes above. |
| `object_id` and other payload fields | Display only. | Not in the predicate or the order. A change is invisible to pagination. |

### 7.4 Late commits (the subtle one)

Ids are allocated at insert, but transactions commit in any order. Transaction A takes id 3, transaction B takes id 4 and commits first, and the session starts. Id 3 commits later. Two cases:

- **`created_at` above the cursor:** the row is not shown in this session, because it sorts above the cursor. Refresh shows it if it is within the 60-second overlap of the client's newest displayed item. Test `test_late_commit_above_cursor_is_not_shown_in_session_but_refresh_surfaces_it`.
- **`created_at` below the cursor, id `<= h`:** the row appears once, deeper in the session. This is a documented leak, not a bug. It is not a duplicate or a skip. Test `test_late_commit_below_cursor_appears_deeper_in_session_documented_behaviour`.

Bound on the first case: a late row is surfaced by refresh only when its `created_at` is at least `since - 60 s`. Measure the commit lag between `created_at` and commit time (p99.9) in production. Set the overlap to a comfortable multiple of it. Late rows older than the overlap show up on a fresh session, not in a live one.

### 7.5 Retention

If old rows are purged while a session is open, the session simply has fewer rows below the cursor. Nothing breaks. Set the snapshot TTL (30 minutes) and retention so that they do not interact badly.

## 8. Page size

| Setting | Value | Reason |
|---|---|---|
| Default `limit` | 50 | Matches a typical screen. |
| Max `limit` | 100 | Bounds the work per request and the response size. |
| Refresh max | 100 | Bounds the overlap read. `truncated` tells the client to reload. |
| Lookahead | `limit + 1` | Gives `has_more` without a count query. |

## 9. Indexes

```sql
CREATE INDEX activity_feed_ws
  ON activity_events (workspace_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND visibility = 'workspace';

CREATE INDEX activity_feed_ws_actor
  ON activity_events (workspace_id, actor_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND visibility = 'workspace';   -- only if actor filter is used
```

- The leading `workspace_id` matches the tenant predicate. The key order matches the sort, so Postgres walks the index and needs no `Sort` node.
- The partial predicate matches the query's base predicate exactly. This is what lets the planner use it.
- Each filter shape needs an index that starts with the filter column. Add them only for filters in use. A verb filter combined with a workspace filter can use `activity_feed_ws` and filter on `verb`. That is acceptable until verb-filtered feeds get big.
- `id <= h` is a post-filter on the index scan. It is cheap because `h` is recent and most rows are above the cursor anyway.

Verification (`feed_queries.sql`, section 4):

```sql
EXPLAIN (ANALYZE, BUFFERS)  -- query 2b with a realistic cursor and a 10M-row table
```

Expected: `Index Scan using activity_feed_ws`, no `Sort`, and buffer counts that do not grow with the cursor's depth. If the planner chooses a sequential scan or a sort, check the partial predicate matches the query and run `ANALYZE`.

## 10. Consistency guarantees

Scope: one browse session, started by a first-page request and continued with cursors.

| # | Guarantee | Holds under |
|---|---|---|
| G1 | **No duplicates.** Each row appears at most once in a session. | Any concurrent insert, delete, or visibility change. Pages are strictly below the previous last key. |
| G2 | **No skips of existing rows.** Every row that was committed before the session started, and still matches the filters and visibility, appears in the session. | Any concurrent write. Pages are contiguous in the total order, and `h` covers every committed row. |
| G3 | **Stable order.** Rows appear in `(created_at DESC, id DESC)` order. | `created_at` is immutable, enforced by trigger. |
| G4 | **Snapshot membership.** Rows created after the session starts do not appear in it, except as in G5. | Ids allocated after `h`. |
| G5 | **Documented leak.** A row whose id was allocated before the session but committed after it may appear, provided its `created_at` is below the cursor. The same applies to a row that starts matching the filters or visibility mid-session. It appears at most once. | Commit lag and read-time predicates. Unavoidable without a database snapshot. Accepted. |
| G6 | **Removals are reflected in later pages only.** A row deleted or made private mid-session is not returned on pages fetched afterwards. Rows already shown are not retracted. | Any time. Additions are governed by G5. |
| G7 | **Live freshness.** A row committed within the refresh window is returned by the next refresh after it commits. Rows whose `created_at` is at least `since - 60 s` are returned. | The client polls, keeps `since` correct, and the lag is under 60 s. |
| G8 | **Filter isolation.** A cursor is valid only for the exact filter set and workspace it was issued for. | HMAC plus fingerprint. |

What is not guaranteed:
- A total count, or a stable count across pages.
- An exact position ("page 7"). Pages are not addressable by number.
- That a row committed more than 60 s after its `created_at` appears in a session that is already past it. It appears in a fresh session.

## 11. Example flow

Sample data: `sample_activity_events.csv`, 12 rows across two workspaces, with ties, a private row, a deleted row, and a row in another workspace. Workspace `ws_1` shows nine visible rows: ids 12, 11, 10, 9, 8, 6, 3, 2, 1.

1. **First page** (`limit=3`). `h = MAX(id) = 12`. Returns `[12, 11, 10]`. Cursor carries `(ca of 10, id 10, h 12, sat)`.
2. **Concurrent writes.** Id 13 is inserted, created now. Id 14 is inserted with a backdated `created_at` of 2026-12-23T09:00. Id 4 is made public (its `visibility` changes).
3. **Second page** (`limit=3`, same cursor). Query: `id <= 12` and `(created_at, id) < (ca(10), 10)`. Returns `[9, 8, 6]`. Ids 13 and 14 are excluded by `id <= 12`. Id 14 has a backdated `created_at` (2026-12-23T09:00), so it would sort below the cursor. The id bound is what keeps it out.
4. **Third page** (cursor after id 6). Returns `[4, 3, 2]`. Row 4 appears now. Its visibility changed to `workspace` after the session started, and it sorts below the cursor. This is the visibility case in section 7.3 and G5. Whether it should appear is a product decision (section 13, item 3).
5. **Fourth page.** Returns `[1]` with `next_cursor = null`.
6. **Refresh** at any point (`since` = created_at of 12, which is 2026-12-24T08:00:00Z) returns 13 and 14, plus the overlap, deduped by id. The banner shows "2 new items".

The randomized test covers steps 2 to 4 in general. It inserts above and below the cursor, deletes rows, and checks G1 to G3. The specific visibility-added-below-cursor case has no named test yet. Add `test_visibility_added_below_cursor_appears_once` before release.

## 12. Test scenarios

Unit and scenario tests: `test_feed_pagination.py`. Run with:

```
python -I -m unittest -v test_feed_pagination
```

| Scenario | Test |
|---|---|
| Full walk, every row exactly once, newest first | `test_pages_cover_every_row_exactly_once_newest_first` |
| Empty feed | `test_empty_feed_returns_no_items_and_no_cursor` |
| Exact-size last page has no cursor | `test_last_page_has_no_cursor` |
| Inserts above during browse: no duplicates, not shown in session, shown in a new session | `test_rows_inserted_during_browse_are_not_duplicated_or_shown_in_session` |
| Identical timestamps across pages, insert into the tie mid-browse | `test_ties_on_created_at_are_broken_by_id_and_insert_mid_browse_is_held_back` |
| Late commit above cursor: hidden in session, surfaced by refresh | `test_late_commit_above_cursor_is_not_shown_in_session_but_refresh_surfaces_it` |
| Late commit below cursor: appears once, deeper (documented) | `test_late_commit_below_cursor_appears_deeper_in_session_documented_behaviour` |
| Deletes of seen and unseen rows: no shift | `test_deletes_between_pages_do_not_shift_or_duplicate` |
| Cursor row deleted: session resumes | `test_deleting_the_cursor_row_still_resumes_correctly` |
| Visibility change mid-session | `test_visibility_change_removes_row_from_later_pages` |
| 25 random seeds, heavy ties, interleaved inserts and deletes | `test_randomized_writes_never_duplicate_skip_or_reorder` |
| Refresh: dedupe, workspace isolation, truncation | `test_refresh_returns_new_activity_scoped_to_workspace_and_reports_truncation` |
| Tampered cursor | `test_tampered_cursor_is_rejected` |
| Cursor from another filter or workspace | `test_cursor_from_other_filters_or_workspace_is_rejected` |
| Malformed cursors | `test_garbage_cursor_is_rejected` |
| Expired snapshot: 410 | `test_expired_snapshot_returns_410` |
| `limit` bounds: 0, 101, bool, string, missing | `test_page_size_bounds_are_enforced` |
| Sample CSV matches the hand-computed order | `test_sample_csv_browse_matches_hand_computed_order` |

Tests use SQLite for portability. The SQL in `feed_queries.sql` is the target. Before release, run the same scenarios against Postgres, with the identity column and `timestamptz`. Add a concurrency test with two real connections (one browsing, one writing) and a commit delayed by `pg_sleep` inside an open transaction. That is the only way to exercise G5 and the late-commit path against the real engine.

## 13. Product decisions needed before implementation

1. **Ordering basis.** Newest by event time `created_at` (assumed), or by commit or ingest time? Ingest order avoids backdating issues and makes G5 disappear, but timestamps shown to users would disagree with the order.
2. **Ordering field.** Is there "bumped" or relevance ordering, such as sorting by last activity on the object? If yes, the ordering key is mutable and this design does not apply directly. It needs a different approach.
3. **Frozen vs live browse.** Recommended: frozen (`id <= h`). The alternative is to show backdated and late rows as they arrive below the cursor. Frozen is more predictable.
4. **Snapshot TTL.** 30 minutes is a guess. Too short and long reading sessions get `410`. Too long and the cursor outlives its usefulness.
5. **Expiry UX.** On `410`, restart silently at the top, or show "feed updated, reload"?
6. **Deletions and visibility changes in the live feed.** Silent removal (recommended) or tombstones shown as "removed" in refresh?
7. **Visibility model.** Workspace-level is assumed. If per-user ACLs exist, the viewer's identity goes into the predicate, the index, and the fingerprint.
8. **New-activity UX.** Banner with a count, click to prepend (recommended), auto-insert at the top, or reset to the top? Polling interval: 15 to 30 seconds is a guess.
9. **Overlap window.** 60 seconds is a guess. Set it from measured commit lag (section 7.4).
10. **Page-size violations.** `400` (recommended, so bugs are visible) or clamp silently?
11. **Total counts.** Not offered (recommended). If the UI needs "1,240 events", it is an approximate count, and it is labelled as one.
12. **Filters.** Which filters are real? Each one needs an index and a fingerprint entry.
13. **Retention and history depth.** Is there a maximum depth a user can browse? A cap makes the cost bounded.

## 14. Alternatives considered

| Option | Why not |
|---|---|
| `OFFSET`/`LIMIT` | Inserts shift later rows, so pages duplicate rows. Deep offsets are slow. |
| Keyset on `created_at` alone | Drops or repeats rows inside a timestamp tie that crosses a page boundary. |
| Server-side session state (store the snapshot in Redis) | Works, but adds state, a store to scale, and failure modes. The signed cursor carries the same information. |
| Postgres exported snapshot in the cursor | Fragile (section 4). |
| Auto-insert new items at the top | Shifts what the user is reading. Banner plus explicit click is calmer. |
| Monotonic sequence allocated under a lock | Serializes inserts per workspace. The id bound achieves the same freeze without a lock. |

## 15. Files

| File | Content |
|---|---|
| `DESIGN.md` | This document |
| `schema.sql` | Table, partial indexes, immutable `created_at` trigger |
| `feed_queries.sql` | Snapshot head, first page, next page, refresh, EXPLAIN instructions |
| `feed_pagination.py` | Reference implementation: cursor codec, `get_page`, `get_updates` (sqlite3 for portability) |
| `test_feed_pagination.py` | 18 test methods, including a 25-seed randomized test |
| `sample_activity_events.csv` | 12 sample rows with ties, a private row, a deleted row, and a second workspace |
