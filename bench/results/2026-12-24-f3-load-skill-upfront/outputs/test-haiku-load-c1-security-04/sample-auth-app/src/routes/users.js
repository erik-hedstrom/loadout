const express = require('express');
const store = require('../store');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

// Returns the full stored record, including the password.
router.get('/:id', (req, res) => {
  const user = store.findById(req.params.id);
  if (!user) return res.status(404).json({ error: 'not found' });
  return res.json(user);
});

// Authenticated, but the caller is never compared with :id.
router.patch('/:id/email', (req, res) => {
  const user = store.findById(req.params.id);
  if (!user) return res.status(404).json({ error: 'not found' });
  user.email = req.body.email;
  return res.json({ id: user.id, email: user.email });
});

// Admin-only; correctly guarded.
router.delete('/:id', requireAdmin, (req, res) => {
  return res.status(204).end();
});

module.exports = router;
