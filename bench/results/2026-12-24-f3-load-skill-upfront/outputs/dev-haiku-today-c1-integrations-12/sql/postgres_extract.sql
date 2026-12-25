-- PostgreSQL extract for the nightly sync (UNTESTED against a live database; review before use).
-- Run on a READ REPLICA if one exists, so the nightly key scan does not load the primary.
--
-- Both statements run in ONE repeatable-read, read-only transaction, so the changed rows and the
-- full key list describe the same snapshot. Without this, a row inserted between the two reads
-- could be treated as "deleted" by the key diff.
--
-- Bind parameters ($1, $2) are timestamptz values in UTC:
--   $1 = window_start (exclusive)   $2 = window_end (inclusive)

BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;

-- 1) Changed rows in the window. Re-reading an overlap is harmless: the MERGE compares row_hash.
--    row_hash is computed here from canonical text so BigQuery can recompute it identically.
--    Timestamps are rendered as UTC text with microseconds; the BigQuery side must use the same format.
SELECT
    o.id,
    o.customer_id,
    o.status,
    o.total_cents,
    o.created_at,
    o.updated_at,
    md5(concat_ws('|',
        o.id,
        o.customer_id,
        o.status,
        o.total_cents,
        to_char(o.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        to_char(o.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')
    )) AS row_hash
FROM orders o
WHERE o.updated_at >  $1
  AND o.updated_at <= $2;

-- 2) Authoritative list of every live primary key in the same snapshot.
--    Any key present in BigQuery but absent here was hard-deleted at the source.
SELECT id FROM orders;

COMMIT;
