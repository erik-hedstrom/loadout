'use strict';

const { unauthorized } = require('./errors');

// Returns the signed-in user, or throws 401.
function authenticate(req, db, now = Date.now()) {
  const match = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || '');
  const session = match && db.sessions.get(match[1]);
  if (!session || session.expiresAt <= now) throw unauthorized();

  const user = db.users.get(session.userId);
  if (!user) throw unauthorized();
  return user;
}

module.exports = { authenticate };
