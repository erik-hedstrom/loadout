-- Feed queries (PostgreSQL). $n placeholders; feed_pagination.py uses the same shapes with %s.
-- The application appends the actor_id / type clauses only when those filters are present,
-- so the planner sees a plain index-friendly predicate each time.

-- Q1: first page of a new snapshot (no cursor).
-- $1 workspace_id, $2 as_of, $3 limit + 1
SELECT id, created_at, actor_id, type, object_type, object_id, payload
FROM activity_events
WHERE workspace_id = $1
  AND deleted_at IS NULL
  AND created_at <= $2
ORDER BY created_at DESC, id DESC
LIMIT $3;

-- Q2: next page of the same snapshot (keyset = last row of the previous page).
-- $1 workspace_id, $2 as_of, $3 last created_at, $4 last id, $5 limit + 1
SELECT id, created_at, actor_id, type, object_type, object_id, payload
FROM activity_events
WHERE workspace_id = $1
  AND deleted_at IS NULL
  AND created_at <= $2
  AND (created_at, id) < ($3, $4)
ORDER BY created_at DESC, id DESC
LIMIT $5;

-- Q3: Q2 with the optional actor and type filters appended.
-- Served by activity_events_actor_feed_idx / activity_events_type_feed_idx.
SELECT id, created_at, actor_id, type, object_type, object_id, payload
FROM activity_events
WHERE workspace_id = $1
  AND deleted_at IS NULL
  AND created_at <= $2
  AND (created_at, id) < ($3, $4)
  AND actor_id = $5
ORDER BY created_at DESC, id DESC
LIMIT $6;

-- Q4: new-activity count since a snapshot. Only settled rows, capped at 100.
-- $1 workspace_id, $2 as_of, $3 settle window in seconds, $4 cap
SELECT count(*) FROM (
    SELECT 1
    FROM activity_events
    WHERE workspace_id = $1
      AND deleted_at IS NULL
      AND created_at > $2
      AND created_at <= now() - make_interval(secs => $3)
    LIMIT $4
) AS capped;

-- Q5: checks to run once against a real database (expect Index Scan on an activity_events_*_idx,
-- no Sort node, and no Seq Scan):
--   EXPLAIN (ANALYZE, BUFFERS) <Q2 with literal values>;
--   EXPLAIN (ANALYZE, BUFFERS) <Q3 with literal values>;
