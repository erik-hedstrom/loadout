// PostgreSQL store. Takes a `pg` Pool. The reset-token claim is a single conditional
// UPDATE, so the database itself guarantees that only one concurrent request can claim a
// token. The password update and session revocation run in the same transaction, so a
// failure anywhere rolls back the claim too.

export function createPostgresStore(pool) {
  function makeTx(client) {
    const q = (text, params) => client.query(text, params);

    return {
      async insertUser({ email, passwordHash }) {
        const r = await q('INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id', [email, passwordHash]);
        return { id: r.rows[0].id };
      },

      async latestResetTokenCreatedAt(userId) {
        const r = await q('SELECT max(created_at) AS latest FROM password_reset_tokens WHERE user_id = $1', [userId]);
        return r.rows[0].latest ?? null;
      },

      async invalidateUnusedResetTokens(userId, now) {
        await q(
          `UPDATE password_reset_tokens
              SET invalidated_at = $2
            WHERE user_id = $1 AND consumed_at IS NULL AND invalidated_at IS NULL`,
          [userId, now],
        );
      },

      async insertResetToken({ userId, tokenHash, createdAt, expiresAt }) {
        await q(
          `INSERT INTO password_reset_tokens (user_id, token_hash, created_at, expires_at)
           VALUES ($1, $2, $3, $4)`,
          [userId, tokenHash, createdAt, expiresAt],
        );
      },

      // Atomic claim. Under READ COMMITTED, a concurrent UPDATE on the same row waits for
      // the first transaction to commit, then re-checks the WHERE clause and matches 0 rows.
      async consumeResetToken(tokenHash, now) {
        const r = await q(
          `UPDATE password_reset_tokens
              SET consumed_at = $2
            WHERE token_hash = $1
              AND consumed_at IS NULL
              AND invalidated_at IS NULL
              AND expires_at > $2
           RETURNING user_id`,
          [tokenHash, now],
        );
        return r.rows[0]?.user_id ?? null;
      },

      async findResetToken(tokenHash) {
        const r = await q(
          'SELECT consumed_at, invalidated_at, expires_at FROM password_reset_tokens WHERE token_hash = $1',
          [tokenHash],
        );
        const row = r.rows[0];
        return row
          ? { consumedAt: row.consumed_at, invalidatedAt: row.invalidated_at, expiresAt: row.expires_at }
          : null;
      },

      async setPasswordHash(userId, passwordHash, now) {
        await q('UPDATE users SET password_hash = $2, password_changed_at = $3 WHERE id = $1', [
          userId,
          passwordHash,
          now,
        ]);
      },

      async insertSession(userId, now) {
        const r = await q(
          `INSERT INTO sessions (user_id, created_at, expires_at)
           VALUES ($1, $2, $2::timestamptz + interval '7 days') RETURNING id`,
          [userId, now],
        );
        return { id: r.rows[0].id };
      },

      async revokeAllSessions(userId, now) {
        await q('UPDATE sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL', [userId, now]);
      },
    };
  }

  async function transaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(makeTx(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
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
      const r = await pool.query('SELECT id, email, disabled FROM users WHERE email = $1', [email]);
      return r.rows[0] ?? null;
    },

    async getUser(id) {
      const r = await pool.query('SELECT id, email, password_hash, password_changed_at FROM users WHERE id = $1', [id]);
      return r.rows[0] ?? null;
    },

    async listActiveSessions(userId) {
      const r = await pool.query('SELECT id FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
      return r.rows;
    },
  };
}
