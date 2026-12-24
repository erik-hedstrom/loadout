'use strict';

// Repository layer: the only code that knows the users table's column names.
// Rows come back with database column names (snake_case); everything above
// this file works with the domain shape (camelCase).

function toUser(row) {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    emailVerified: row.email_verified,
  };
}

function createUserStore(rows) {
  return {
    findByEmail(email) {
      const normalized = String(email || '').trim().toLowerCase();
      const row = rows.find((r) => r.email === normalized);
      return row ? toUser(row) : null;
    },
    findById(id) {
      const row = rows.find((r) => r.id === id);
      return row ? toUser(row) : null;
    },
  };
}

module.exports = { createUserStore, toUser };
