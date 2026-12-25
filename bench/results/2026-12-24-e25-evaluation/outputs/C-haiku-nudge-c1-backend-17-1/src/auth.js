'use strict';

// Resolves "Authorization: Bearer <token>" to a user record.
// Returns null when the header is missing or malformed, or the token is unknown.
// (Sample only: production code should look sessions up in the real auth store.)
function authenticate(req, tokens) {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;

  const match = /^Bearer\s+(\S+)$/.exec(header);
  if (!match) return null;

  return tokens.get(match[1]) || null;
}

module.exports = { authenticate };
