-- NOT APPLIED. Get approval before running against a database with real data.
-- Additive only: creates one table, changes no existing table or row.
-- The columns are placeholders until the preference list is confirmed.
BEGIN;
SET LOCAL lock_timeout = '5s';  -- the foreign key briefly locks users

CREATE TABLE user_preferences (
  user_id             bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  -- NULL means the user has not chosen; the application supplies the default.
  theme               text CHECK (theme IN ('system', 'light', 'dark')),
  locale              text CHECK (locale IN ('en', 'sv')),
  email_notifications boolean,
  updated_at          timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences FORCE ROW LEVEL SECURITY;  -- applies to the table owner too

-- With app.user_id unset or empty, no row matches.
CREATE POLICY user_preferences_own_row ON user_preferences
  FOR ALL
  USING      (user_id = (SELECT nullif(current_setting('app.user_id', true), '')::bigint))
  WITH CHECK (user_id = (SELECT nullif(current_setting('app.user_id', true), '')::bigint));

-- If the app connects as a different role from the one running migrations:
-- GRANT SELECT, INSERT, UPDATE ON user_preferences TO <app_role>;

COMMIT;
