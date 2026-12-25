-- NEW. Additive only: creates one table and does not alter or backfill others.
-- NULL means "the user has not chosen", so the application default applies.
-- That is why the preference columns have no DEFAULT clauses.
CREATE TABLE user_preferences (
  user_id             BIGINT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  theme               TEXT    CHECK (theme IN ('system', 'light', 'dark')),
  -- Format check only. The list of supported locales lives in src/preferences.js.
  locale              TEXT    CHECK (locale ~ '^[a-z]{2}-[A-Z]{2}$'),
  email_notifications BOOLEAN,
  items_per_page      INTEGER CHECK (items_per_page BETWEEN 10 AND 100),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rollback (deletes all saved preferences):
--   DROP TABLE user_preferences;
--   DELETE FROM schema_migrations WHERE name = '003_create_user_preferences.sql';
