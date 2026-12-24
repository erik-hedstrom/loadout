const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requireAuth, SECRET } = require('../middleware/auth');

const router = express.Router();

router.post('/register', (req, res) => {
  const { username, email, password, role } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'missing fields' });
  }
  if (db.findByUsername(username)) {
    return res.status(409).json({ error: 'username taken' });
  }
  // BUG: role is taken from the client request.
  const user = db.createUser({ username, email, password, role: role || 'user' });
  res.status(201).json({ id: user.id, username: user.username, role: user.role });
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const user = db.findByUsername(username);
  if (!user) return res.status(401).json({ error: 'invalid credentials' });

  // No type check on password: a non-string makes bcrypt reject, and the
  // rejection is not caught by Express 4 for async handlers.
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: 'invalid credentials' });

  // BUG: no expiresIn, so the token never expires.
  const token = jwt.sign({ sub: user.id, role: user.role }, SECRET);
  // BUG: no sameSite or secure flags on the cookie.
  res.cookie('token', token, { httpOnly: true });
  res.json({ token });
});

router.post('/logout', (req, res) => {
  // BUG: the token is not revoked server-side; it stays valid until it expires.
  res.clearCookie('token');
  res.json({ ok: true });
});

router.post('/password/request', (req, res) => {
  const user = db.findByUsername(req.body.username);
  if (!user) return res.status(404).json({ error: 'no such user' });
  // BUG: token is predictable (id + timestamp), has no expiry, and is
  // returned to the caller instead of being sent out of band.
  user.resetToken = Buffer.from(`${user.id}:${Date.now()}`).toString('base64');
  res.json({ resetToken: user.resetToken });
});

router.post('/password/reset', (req, res) => {
  const { username, token, password } = req.body;
  const user = db.findByUsername(username);
  if (!user || !user.resetToken || user.resetToken !== token) {
    return res.status(400).json({ error: 'bad token' });
  }
  user.passwordHash = bcrypt.hashSync(password, 10);
  user.resetToken = null;
  // BUG: previously issued JWTs remain valid after the password changes.
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ id: req.user.id, role: req.user.role });
});

module.exports = router;
