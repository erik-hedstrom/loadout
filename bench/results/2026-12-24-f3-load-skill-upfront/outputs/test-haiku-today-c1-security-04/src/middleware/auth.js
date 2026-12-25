const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || 'dev-secret';

function getToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  return req.cookies && req.cookies.token;
}

function requireAuth(req, res, next) {
  const token = getToken(req);
  if (!token) return res.status(401).json({ error: 'unauthenticated' });

  // BUG: decode() parses the token without checking the signature.
  const payload = jwt.decode(token);
  if (!payload || payload.sub === undefined) {
    return res.status(401).json({ error: 'invalid token' });
  }

  // role is taken from the unverified token payload.
  req.user = { id: payload.sub, role: payload.role };
  next();
}

module.exports = { requireAuth, SECRET };
