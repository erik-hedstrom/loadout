// In-memory user store (sample only).
const users = new Map(); // keyed by username
let nextId = 1;

function createUser(fields) {
  const user = { role: 'user', resetToken: null, resetExpires: 0, ...fields, id: String(nextId++) };
  users.set(user.username, user);
  return user;
}

function findByUsername(username) {
  return users.get(username);
}

function findById(id) {
  for (const u of users.values()) if (u.id === id) return u;
  return undefined;
}

module.exports = { createUser, findByUsername, findById };
