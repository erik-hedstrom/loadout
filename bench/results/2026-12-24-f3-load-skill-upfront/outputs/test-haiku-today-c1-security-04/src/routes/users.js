const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

// BUG (IDOR): any authenticated user can read any profile.
// BUG: the response includes passwordHash and resetToken.
router.get('/:id', (req, res) => {
  const user = db.findById(Number(req.params.id));
  if (!user) return res.status(404).json({ error: 'not found' });
  res.json(user);
});

// BUG (IDOR): the ownership check reads req.body.id, but the update uses req.params.id.
router.patch('/:id/email', (req, res) => {
  if (req.user.role !== 'admin' && req.user.id !== Number(req.body.id)) {
    return res.status(403).json({ error: 'forbidden' });
  }
  const user = db.findById(Number(req.params.id));
  if (!user) return res.status(404).json({ error: 'not found' });
  user.email = req.body.email;
  res.json({ id: user.id, email: user.email });
});

module.exports = router;
