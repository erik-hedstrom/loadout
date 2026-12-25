-- PostgreSQL schema for the activity feed (target: Postgres 13+).
-- Assumptions (see DESIGN.md, "Assumptions"):
--   * Feed is per workspace, newest first, ordered by event time created_at.
--   * created_at is set by the writer once and never updated (ordering key is immutable).
--   * Visibility is workspace-level ('workspace' or 'private'). Per-user ACLs would change this.
--   * Deletes are soft (deleted_at), so refresh can report them later if the product wants.

CREATE TABLE activity_events (
    -- Deterministic tie-breaker. Allocated at insert time, unique, never reused.
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workspace_id bigint      NOT NULL,
    actor_id     bigint      NOT NULL,
    verb         text        NOT NULL,
    object_type  text        NOT NULL,
    object_id    bigint      NOT NULL,
    visibility   text        NOT NULL DEFAULT 'workspace'
                 CHECK (visibility IN ('workspace', 'private')),
    created_at   timestamptz NOT NULL,   -- event time; immutable after insert
    deleted_at   timestamptz             -- NULL = live
);

-- Feed read path. Matches the base predicate exactly so the partial index is usable.
-- Key order (workspace_id, created_at DESC, id DESC) gives an index scan with no Sort node.
CREATE INDEX activity_feed_ws
    ON activity_events (workspace_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL AND visibility = 'workspace';

-- Add only for filters that exist in production. Each filter shape needs its own index.
CREATE INDEX activity_feed_ws_actor
    ON activity_events (workspace_id, actor_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL AND visibility = 'workspace';

-- Enforce the immutable ordering key (created_at) at the database, not only in app code.
CREATE OR REPLACE FUNCTION activity_events_freeze_created_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'activity_events.created_at is immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER activity_events_created_at_immutable
    BEFORE UPDATE OF created_at ON activity_events
    FOR EACH ROW EXECUTE FUNCTION activity_events_freeze_created_at();
