-- Password reset tokens. Only a SHA-256 hex digest of each token is stored.
-- ASSUMES existing tables: users(id BIGINT PK, email UNIQUE, password_hash TEXT)
--                          sessions(id, user_id REFERENCES users(id))
-- Adjust the foreign key and column names to match your schema.

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          BIGSERIAL   PRIMARY KEY,
  user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64)    NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  revoked_at  TIMESTAMPTZ,
  CHECK (expires_at > created_at)
);

-- Speeds up "revoke this user's other live links" in both write paths.
CREATE INDEX IF NOT EXISTS password_reset_tokens_user_live_idx
  ON password_reset_tokens (user_id)
  WHERE used_at IS NULL AND revoked_at IS NULL;

-- Optional housekeeping: delete rows that are expired or finished, older than a retention window.
-- Schedule this from a job, e.g.:
--   DELETE FROM password_reset_tokens WHERE expires_at < now() - interval '1 day';
