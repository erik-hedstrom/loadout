'use strict';

const crypto = require('node:crypto');

// Server-side session store. The cookie carries only an opaque random id.
function createSessionStore({ ttlMs = 60 * 60 * 1000, now = () => Date.now() } = {}) {
  const sessions = new Map();

  return {
    create(userId) {
      const id = crypto.randomBytes(32).toString('base64url');
      sessions.set(id, { userId, expiresAt: now() + ttlMs });
      return id;
    },
    get(id) {
      if (!id) return null;
      const session = sessions.get(id);
      if (!session) return null;
      if (now() >= session.expiresAt) {
        sessions.delete(id);
        return null;
      }
      return session;
    },
  };
}

module.exports = { createSessionStore };
