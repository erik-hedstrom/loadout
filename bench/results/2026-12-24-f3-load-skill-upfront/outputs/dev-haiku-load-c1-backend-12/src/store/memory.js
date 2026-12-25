// In-memory store for tests and local development. It implements the same transaction
// interface as the Postgres store. Transactions run one at a time on a draft copy of the
// state, which is committed only if the callback succeeds. A failed transaction therefore
// leaves no partial writes behind, the same as a rollback.
import { randomUUID } from 'node:crypto';

export function createMemoryStore() {
  let state = { users: [], resetTokens: [], sessions: [] };
  let queue = Promise.resolve();

  function makeTx(d) {
    return {
      async insertUser({ email, passwordHash }) {
        const user = { id: randomUUID(), email, passwordHash, disabled: false, passwordChangedAt: null };
        d.users.push(user);
        return { id: user.id };
      },
      async latestResetTokenCreatedAt(userId) {
        let latest = null;
        for (const t of d.resetTokens) {
          if (t.userId === userId && (latest === null || t.createdAt > latest)) latest = t.createdAt;
        }
        return latest ? new Date(latest) : null;
      },
      async invalidateUnusedResetTokens(userId, now) {
        for (const t of d.resetTokens) {
          if (t.userId === userId && !t.consumedAt && !t.invalidatedAt) t.invalidatedAt = now;
        }
      },
      async insertResetToken({ userId, tokenHash, createdAt, expiresAt }) {
        d.resetTokens.push({ id: randomUUID(), userId, tokenHash, createdAt, expiresAt, consumedAt: null, invalidatedAt: null });
      },
      // Mirrors the atomic SQL UPDATE: the check and the claim happen in one step.
      async consumeResetToken(tokenHash, now) {
        const t = d.resetTokens.find(
          (r) => r.tokenHash === tokenHash && !r.consumedAt && !r.invalidatedAt && r.expiresAt > now,
        );
        if (!t) return null;
        t.consumedAt = now;
        return t.userId;
      },
      async findResetToken(tokenHash) {
        const t = d.resetTokens.find((r) => r.tokenHash === tokenHash);
        return t ? { consumedAt: t.consumedAt, invalidatedAt: t.invalidatedAt, expiresAt: t.expiresAt } : null;
      },
      async setPasswordHash(userId, passwordHash, now) {
        const u = d.users.find((x) => x.id === userId);
        if (!u) throw new Error('user not found');
        u.passwordHash = passwordHash;
        u.passwordChangedAt = now;
      },
      async insertSession(userId, now) {
        const s = { id: randomUUID(), userId, createdAt: now, revokedAt: null };
        d.sessions.push(s);
        return { id: s.id };
      },
      async revokeAllSessions(userId, now) {
        for (const s of d.sessions) {
          if (s.userId === userId && !s.revokedAt) s.revokedAt = now;
        }
      },
    };
  }

  function transaction(fn) {
    const run = queue.then(async () => {
      const draft = structuredClone(state);
      const result = await fn(makeTx(draft));
      state = draft; // commit
      return result;
    });
    queue = run.catch(() => {}); // keep the queue alive after a failed transaction
    return run;
  }

  return {
    transaction,

    addUser({ email, passwordHash }) {
      return transaction((tx) => tx.insertUser({ email, passwordHash }));
    },

    addSession(userId) {
      return transaction((tx) => tx.insertSession(userId, new Date()));
    },

    async findUserByEmail(email) {
      const u = state.users.find((x) => x.email === email);
      return u ? { id: u.id, email: u.email, disabled: u.disabled } : null;
    },

    async getUser(id) {
      const u = state.users.find((x) => x.id === id);
      return u ? structuredClone(u) : null;
    },

    async listActiveSessions(userId) {
      return state.sessions.filter((s) => s.userId === userId && !s.revokedAt).map((s) => ({ ...s }));
    },

    // Test helper: lets tests assert that no plaintext token is stored.
    snapshot() {
      return structuredClone(state);
    },
  };
}
