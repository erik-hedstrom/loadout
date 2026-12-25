// In-memory store for tests and local development only. Not for multi-process deployment.
// Every method body is synchronous, so each call is atomic with respect to other JavaScript
// callers. That is what makes the consume step race-free in this store. The Postgres store
// (pg-store.js) gets the same guarantee from a conditional UPDATE.

export function createMemoryResetStore() {
  let nextId = 1;
  const users = new Map(); // id -> { id, email, passwordHash }
  const sessions = new Map(); // id -> { id, userId }
  const resetTokens = []; // { id, userId, tokenHash, createdAt, expiresAt, usedAt, revokedAt }

  const findUsableToken = (tokenHash, at) =>
    resetTokens.find(
      (t) => t.tokenHash === tokenHash && t.usedAt === null && t.revokedAt === null && at < t.expiresAt,
    ) ?? null;

  return {
    // Test and seed helpers
    addUser({ email, passwordHash }) {
      const user = { id: nextId++, email: email.toLowerCase(), passwordHash };
      users.set(user.id, user);
      return { ...user };
    },
    addSession(userId) {
      const id = nextId++;
      sessions.set(id, { id, userId });
      return id;
    },
    listSessions(userId) {
      return [...sessions.values()].filter((s) => s.userId === userId).map((s) => ({ ...s }));
    },
    getUser(id) {
      const user = users.get(id);
      return user ? { ...user } : null;
    },
    inspectResetTokens() {
      return resetTokens.map((t) => ({ ...t }));
    },

    // Store contract used by the reset service
    async findUserByEmail(email) {
      for (const user of users.values()) {
        if (user.email === email) return { id: user.id, email: user.email };
      }
      return null;
    },

    async replaceResetToken({ userId, tokenHash, createdAt, expiresAt }) {
      for (const t of resetTokens) {
        if (t.userId === userId && t.usedAt === null && t.revokedAt === null) t.revokedAt = createdAt;
      }
      resetTokens.push({ id: nextId++, userId, tokenHash, createdAt, expiresAt, usedAt: null, revokedAt: null });
    },

    async peekResetToken({ tokenHash, at }) {
      const t = findUsableToken(tokenHash, at);
      if (!t) return null;
      return { userId: t.userId, email: users.get(t.userId).email };
    },

    async completeReset({ tokenHash, passwordHash, at }) {
      const t = findUsableToken(tokenHash, at);
      if (!t) return null;

      t.usedAt = at;
      users.get(t.userId).passwordHash = passwordHash;
      for (const other of resetTokens) {
        if (other.userId === t.userId && other.usedAt === null && other.revokedAt === null) other.revokedAt = at;
      }
      for (const s of [...sessions.values()]) {
        if (s.userId === t.userId) sessions.delete(s.id);
      }
      return { userId: t.userId };
    },
  };
}
