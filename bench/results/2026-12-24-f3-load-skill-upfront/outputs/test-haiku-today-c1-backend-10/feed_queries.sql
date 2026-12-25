-- Postgres queries for the activity feed. The application generates only the predicates
-- that are present in the request (no "$n IS NULL OR ..." trick), so the planner sees
-- literal conditions and can use the partial indexes in schema.sql.
-- Parameters are bound by the driver; $n names are placeholders.

-- ---------------------------------------------------------------------------
-- 1. Snapshot head: the highest id visible at the start of a browse session.
--    Taken only on the first page (no cursor). PK index lookup, O(log n).
-- ---------------------------------------------------------------------------
SELECT COALESCE(MAX(id), 0) AS snapshot_head
FROM activity_events;

-- ---------------------------------------------------------------------------
-- 2a. First page of a browse session (no cursor).
--     $1 workspace_id, $2 snapshot_head, $3 page size + 1 (lookahead for has_more)
--     Optional predicates are included only when the request sets them, e.g.:
--       AND verb = ANY($4)          -- verb filter (text[])
--       AND actor_id = $5           -- actor filter
-- ---------------------------------------------------------------------------
SELECT id, created_at, actor_id, verb, object_type, object_id
FROM activity_events
WHERE workspace_id = $1
  AND deleted_at IS NULL
  AND visibility = 'workspace'
  AND id <= $2                       -- freeze: rows inserted after the session started are excluded
ORDER BY created_at DESC, id DESC
LIMIT $3;

-- ---------------------------------------------------------------------------
-- 2b. Next page (cursor present). The cursor supplies the last returned key (ck, cid).
--     $4 = cursor created_at as timestamptz (decoded from integer microseconds in the app)
--     $5 = cursor id
--     Explicit OR form instead of row-value comparison: it is guaranteed sargable on a
--     btree with mixed DESC ordering. Verify with EXPLAIN (see DESIGN.md, "Verification").
-- ---------------------------------------------------------------------------
SELECT id, created_at, actor_id, verb, object_type, object_id
FROM activity_events
WHERE workspace_id = $1
  AND deleted_at IS NULL
  AND visibility = 'workspace'
  AND id <= $2
  AND (created_at < $4 OR (created_at = $4 AND id < $5))
ORDER BY created_at DESC, id DESC
LIMIT $3;

-- ---------------------------------------------------------------------------
-- 3. Refresh: activity at or after (since - overlap). Not frozen, so it includes rows
--    newer than the snapshot and late commits. The client dedupes by id.
--    $1 workspace_id, $2 = since_us - 60 s as timestamptz, $3 = refresh max + 1 (101)
-- ---------------------------------------------------------------------------
SELECT id, created_at, actor_id, verb, object_type, object_id
FROM activity_events
WHERE workspace_id = $1
  AND deleted_at IS NULL
  AND visibility = 'workspace'
  AND created_at >= $2
ORDER BY created_at DESC, id DESC
LIMIT $3;

-- ---------------------------------------------------------------------------
-- 4. Verification (run once against a realistic data set before release):
--    EXPLAIN (ANALYZE, BUFFERS)
--    SELECT ... (query 2b with a realistic cursor);
--    Expect: Index Scan using activity_feed_ws, no Sort node, buffers independent of
--    how deep the cursor is (the cost should not grow with depth).
-- ---------------------------------------------------------------------------
