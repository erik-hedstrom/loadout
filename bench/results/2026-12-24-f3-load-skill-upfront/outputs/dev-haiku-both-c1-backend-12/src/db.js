import { DatabaseSync } from 'node:sqlite';

// Schema for the sample app. Replace the users/sessions parts with the real
// tables; password_reset_tokens and rate_limits are what the reset flow needs.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id                  INTEGER PRIMARY KEY,
  email               TEXT NOT NULL UNIQUE,   -- normalized: trimmed, lowercased
  password_hash       TEXT NOT NULL,          -- see src/password.js
  password_changed_at INTEGER                 -- epoch ms
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,                -- random, high entropy
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash  TEXT PRIMARY KEY,               -- SHA-256 hex of the raw token; raw token never stored
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,               -- epoch ms
  consumed_at INTEGER                         -- set when used, or when superseded by a newer link
);
CREATE INDEX IF NOT EXISTS reset_tokens_user_idx ON password_reset_tokens(user_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket       TEXT PRIMARY KEY,              -- only hashed identifiers are stored
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL
);
`;

export function openDatabase(path) {
  const db = new DatabaseSync(path);
  // busy_timeout first so concurrent connections wait for the write lock instead of failing.
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
  `);
  db.exec(SCHEMA);
  return db;
}

/**
 * Runs fn inside BEGIN IMMEDIATE, which takes the write lock up front, so a
 * read-then-write inside fn cannot interleave with another writer. fn must be
 * synchronous: an await inside would let another call on this connection run
 * in the middle of the transaction.
 */
export function withImmediateTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
