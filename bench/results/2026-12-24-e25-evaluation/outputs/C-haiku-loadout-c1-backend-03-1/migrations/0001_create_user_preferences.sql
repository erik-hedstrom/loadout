-- Migration 0001: per-user preferences (key/value, jsonb values)
-- NOT APPLIED. Requires approval before running against any database with real data.
--
-- Assumes an existing users(id uuid) table.
-- Ownership is enforced twice:
--   1. Application code always passes the id of the authenticated session user.
--   2. Row-level security only returns/changes rows whose user_id matches
--      app.current_user_id, which the app sets per transaction with set_config(..., true).
-- The app's database role must NOT be a superuser and must NOT have BYPASSRLS,
-- otherwise RLS is silently skipped.

BEGIN;

CREATE TABLE user_preferences (
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key        text        NOT NULL CHECK (key ~ '^[a-z][a-z0-9_.]{0,63}$'),
  value      jsonb       NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
-- The primary key already indexes (user_id, key), which serves the
-- "all preferences for one user" lookup at sign-in. No extra index needed.

ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences FORCE ROW LEVEL SECURITY;

CREATE POLICY user_preferences_owner ON user_preferences
  FOR ALL
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

COMMIT;

-- ---------------------------------------------------------------------------
-- DOWN (rollback)
-- BEGIN;
-- DROP TABLE user_preferences;
-- COMMIT;
