-- 001_create_user_preferences.sql
--
-- ASSUMPTION: an existing `users` table has a uuid primary key named `id`.
-- The DEFAULT values below must match src/preferences/defaults.js.
-- test/schema-defaults.test.js checks this.
--
-- NOT APPLIED. Run only after review and approval (see README.md).

BEGIN;

CREATE TABLE user_preferences (
  user_id             uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  theme               text    NOT NULL DEFAULT 'system'
                              CHECK (theme IN ('light', 'dark', 'system')),
  locale              text    NOT NULL DEFAULT 'en-US'
                              CHECK (char_length(locale) BETWEEN 2 AND 35),
  timezone            text    NOT NULL DEFAULT 'UTC'
                              CHECK (char_length(timezone) BETWEEN 1 AND 64),
  email_notifications boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

COMMIT;
