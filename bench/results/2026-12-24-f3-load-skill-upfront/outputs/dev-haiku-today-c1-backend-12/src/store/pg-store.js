// PostgreSQL store. UNTESTED: this session had no database or shell, so it has been checked by
// reading only. Run it against a real database before relying on it.
// `pool` is a node-postgres (pg) Pool or any object with the same query/connect API.

async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export function createPgResetStore({ pool }) {
  return {
    async findUserByEmail(email) {
      const { rows } = await pool.query('SELECT id, email FROM users WHERE email = $1', [email]);
      return rows[0] ?? null;
    },

    // New request: revoke older unused links for this user, then insert the new hash only.
    async replaceResetToken({ userId, tokenHash, createdAt, expiresAt }) {
      await withTransaction(pool, async (c) => {
        await c.query(
          `UPDATE password_reset_tokens
              SET revoked_at = $2
            WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
          [userId, new Date(createdAt)],
        );
        await c.query(
          `INSERT INTO password_reset_tokens (user_id, token_hash, created_at, expires_at)
           VALUES ($1, $2, $3, $4)`,
          [userId, tokenHash, new Date(createdAt), new Date(expiresAt)],
        );
      });
    },

    // Read-only check used to validate the password before the token is consumed.
    async peekResetToken({ tokenHash, at }) {
      const { rows } = await pool.query(
        `SELECT t.user_id, u.email
           FROM password_reset_tokens t
           JOIN users u ON u.id = t.user_id
          WHERE t.token_hash = $1
            AND t.used_at IS NULL
            AND t.revoked_at IS NULL
            AND t.expires_at > $2`,
        [tokenHash, new Date(at)],
      );
      return rows[0] ? { userId: rows[0].user_id, email: rows[0].email } : null;
    },

    // Authoritative step. The conditional UPDATE takes a row lock. A concurrent submission
    // waits on that lock, then re-checks used_at IS NULL and matches zero rows. Consume, password
    // update, other-link revocation, and session deletion commit or roll back together.
    async completeReset({ tokenHash, passwordHash, at }) {
      const when = new Date(at);
      return withTransaction(pool, async (c) => {
        const consumed = await c.query(
          `UPDATE password_reset_tokens
              SET used_at = $2
            WHERE token_hash = $1
              AND used_at IS NULL
              AND revoked_at IS NULL
              AND expires_at > $2
           RETURNING user_id`,
          [tokenHash, when],
        );
        if (consumed.rowCount !== 1) return null;

        const userId = consumed.rows[0].user_id;
        await c.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, passwordHash]);
        await c.query(
          `UPDATE password_reset_tokens
              SET revoked_at = $2
            WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
          [userId, when],
        );
        await c.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
        return { userId };
      });
    },
  };
}
