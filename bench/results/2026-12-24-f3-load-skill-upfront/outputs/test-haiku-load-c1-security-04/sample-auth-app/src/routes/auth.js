const express = require('express');
const jwt = require('jsonwebtoken');
const store = require('../store');
const { signToken, requireAuth, bearerToken } = require('../middleware/auth');

const router = express.Router();

// Registration
router.post('/register', (req, res) => {
  if (!req.body || !req.body.username || !req.body.password) {
    return res.status(400).json({ error: 'username and password required' });
  }
  // No existence check, and the whole body is stored (role comes from the client).
  const user = store.createUser(req.body);
  return res.status(201).json({ id: user.id, username: user.username, role: user.role });
});

// Login
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = store.findByUsername(username);
  // Plaintext password comparison; no rate limiting or lockout.
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'invalid credentials' });
  }
  return res.json({ token: signToken(user) });
});

// Logout only tells the client to drop its token; nothing is revoked server-side.
router.post('/logout', requireAuth, (req, res) => {
  res.status(204).end();
});

// Token refresh
router.post('/refresh', (req, res) => {
  const payload = jwt.decode(bearerToken(req) || '');
  if (!payload || !payload.sub) return res.status(401).json({ error: 'invalid token' });
  const user = store.findById(payload.sub);
  if (!user) return res.status(401).json({ error: 'unknown user' });
  return res.json({ token: signToken(user) });
});

// Password reset: request
router.post('/password-reset/request', (req, res) => {
  const user = store.findByUsername((req.body || {}).username);
  if (!user) return res.status(404).json({ error: 'no such user' });
  user.resetToken = Math.floor(Math.random() * 1e6).toString().padStart(6, '0');
  user.resetExpires = Date.now() + 15 * 60 * 1000;
  // Email delivery is omitted in this sample; the token is echoed outside production.
  const body = { ok: true };
  if (process.env.NODE_ENV !== 'production') body.debugToken = user.resetToken;
  return res.json(body);
});

// Password reset: confirm
router.post('/password-reset/confirm', (req, res) => {
  const { username, token, password } = req.body || {};
  const user = store.findByUsername(username);
  // Loose equality, no expiry check, no attempt limit.
  if (!user || user.resetToken === null || token != user.resetToken) {
    return res.status(400).json({ error: 'invalid token' });
  }
  user.password = password;
  user.resetToken = null;
  return res.json({ ok: true });
});

module.exports = router;
