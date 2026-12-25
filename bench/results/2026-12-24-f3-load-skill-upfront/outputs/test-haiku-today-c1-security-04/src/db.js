const bcrypt = require('bcryptjs');

// In-memory store for the sample. Real code would use a database.
const users = new Map();
let nextId = 1;

function createUser({ username, email, password, role = 'user' }) {
  const user = {
    id: nextId++,
    username,
    email,
    role,
    passwordHash: bcrypt.hashSync(password, 10),
    resetToken: null,
  };
  users.set(user.id, user);
  return user;
}

function findByUsername(username) {
  for (const user of users.values()) {
    if (user.username === username) return user;
  }
  return null;
}

function findById(id) {
  return users.get(id) || null;
}

function reset() {
  users.clear();
  nextId = 1;
}

module.exports = { createUser, findByUsername, findById, reset, users };
