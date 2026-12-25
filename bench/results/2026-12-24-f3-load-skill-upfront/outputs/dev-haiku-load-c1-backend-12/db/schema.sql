-- Reference schema for password reset (PostgreSQL 13+, uses gen_random_uuid()).
-- If you already have users and sessions tables, keep yours and add only the
-- password_reset_tokens table plus the columns marked "ADD" below.

CREATE TABLE users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               text NOT NULL UNIQUE,          -- stored lowercase, trimmed
  password_hash       text NOT NULL,
  password_changed_at timestamptz,                   -- ADD: lets JWT/stateless sessions check revocation
  disabled            boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz                            -- ADD: set on password reset
);
CREATE INDEX sessions_user_active_idx ON sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE password_reset_tokens (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash     text NOT NULL UNIQUE,               -- HMAC-SHA256(RESET_TOKEN_SECRET, token), hex. Never the token itself.
  created_at     timestamptz NOT NULL,
  expires_at     timestamptz NOT NULL,               -- created_at + 30 minutes
  consumed_at    timestamptz,                        -- set atomically when the password is changed
  invalidated_at timestamptz,                        -- set when superseded by a newer link or another reset
  CHECK (expires_at > created_at)
);
CREATE INDEX password_reset_tokens_user_idx ON password_reset_tokens (user_id, created_at);
