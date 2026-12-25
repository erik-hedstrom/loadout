-- Sample activity-feed schema for snapshot keyset pagination.
-- Target: PostgreSQL 13+ (transaction_timeout needs 17+; see design doc section 5).
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS activity_events (
    id            bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workspace_id  text        NOT NULL,
    actor_id      text        NOT NULL,
    type          text        NOT NULL,
    object_type   text        NOT NULL,
    object_id     text        NOT NULL,
    payload       jsonb       NOT NULL DEFAULT '{}'::jsonb,
    -- DB transaction START time. Never set this from the application clock.
    created_at    timestamptz NOT NULL DEFAULT now(),
    -- Soft delete. Rows are never hard-deleted by the feed code path.
    deleted_at    timestamptz NULL
);

-- Feed indexes. Partial on deleted_at IS NULL, so every feed query must
-- include "deleted_at IS NULL" literally for the planner to use them.
-- Column order mirrors ORDER BY created_at DESC, id DESC.
CREATE INDEX IF NOT EXISTS activity_events_feed_idx
    ON activity_events (workspace_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS activity_events_actor_feed_idx
    ON activity_events (workspace_id, actor_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS activity_events_type_feed_idx
    ON activity_events (workspace_id, type, created_at DESC, id DESC)
    WHERE deleted_at IS NULL;

-- Ordering and filter fields are immutable. Corrections must be new events.
-- payload, object_type, object_id and deleted_at may change.
CREATE OR REPLACE FUNCTION activity_events_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.id           IS DISTINCT FROM OLD.id
    OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
    OR NEW.actor_id     IS DISTINCT FROM OLD.actor_id
    OR NEW.type         IS DISTINCT FROM OLD.type
    OR NEW.created_at   IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'activity_events: ordering and filter fields are immutable';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS activity_events_immutable ON activity_events;
CREATE TRIGGER activity_events_immutable
    BEFORE UPDATE ON activity_events
    FOR EACH ROW EXECUTE FUNCTION activity_events_guard();

-- Write-path limits (run once by the DBA, not in this file):
--   ALTER ROLE app_writer SET statement_timeout = '2s';
--   ALTER ROLE app_writer SET idle_in_transaction_session_timeout = '2s';
--   ALTER ROLE app_writer SET transaction_timeout = '2s';   -- PostgreSQL 17+
-- These keep write transactions shorter than the settle window (5s default).
