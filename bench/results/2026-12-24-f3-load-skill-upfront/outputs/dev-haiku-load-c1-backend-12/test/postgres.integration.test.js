// Runs the concurrency guarantee against a real PostgreSQL database.
// Skipped unless RESET_TEST_DATABASE_URL is set. It DROPS and recreates the tables it uses,
// so point it only at a disposable database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createPostgresStore } from '../src/store/postgres.js';
import { createResetService } from '../src/resetService.js';
import { createResetMailer, createMemoryTransport } from '../src/mailer.js';
import { createLogger } from '../src/logger.js';
import { hashPassword, verifyPassword } from '../src/passwords.js';
import { requestToken, OLD_PW, SECRET, TTL_MS } from './helpers.js';

const url = process.env.RESET_TEST_DATABASE_URL;
const skip = url ? false : 'set RESET_TEST_DATABASE_URL to a disposable PostgreSQL database';

test('PostgreSQL: concurrent submissions of one token: exactly one succeeds, and the DB agrees', { skip }, async () => {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  try {
    const schemaPath = fileURLToPath(new URL('../db/schema.sql', import.meta.url));
    await pool.query('DROP TABLE IF EXISTS password_reset_tokens, sessions, users CASCADE');
    await pool.query(await readFile(schemaPath, 'utf8'));

    const store = createPostgresStore(pool);
    const transport = createMemoryTransport();
    const config = { appOrigin: 'https://app.example.com', resetTokenSecret: SECRET, resetTokenTtlMs: TTL_MS };
    const logger = createLogger(() => {});
    const service = createResetService({
      store,
      mailer: createResetMailer({ transport, from: 'no-reply@example.com' }),
      config,
      logger,
    });

    const { id: userId } = await store.addUser({
      email: 'alice@example.com',
      passwordHash: await hashPassword(OLD_PW),
    });
    await store.addSession(userId);

    // Use the real service path: request, then read the token from the email.
    const ctxLike = { service, transport };
    const token = await requestToken(ctxLike);

    const passwords = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `concurrent-passphrase-number-${i}`);
    const results = await Promise.all(passwords.map((newPassword) => service.completePasswordReset({ token, newPassword })));

    const winners = results.filter((r) => r.ok);
    assert.equal(winners.length, 1, `expected exactly one success, got ${JSON.stringify(results)}`);
    assert.equal(results.filter((r) => !r.ok).every((r) => r.reason === 'reused'), true);

    const winnerIndex = results.findIndex((r) => r.ok);
    const user = await store.getUser(userId);
    assert.equal(await verifyPassword(passwords[winnerIndex], user.password_hash), true);

    const sessions = await pool.query('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
    assert.equal(sessions.rows[0].n, 0, 'sessions should be revoked by the reset');

    const tokens = await pool.query('SELECT count(*)::int AS n FROM password_reset_tokens WHERE user_id = $1 AND consumed_at IS NOT NULL', [userId]);
    assert.equal(tokens.rows[0].n, 1, 'exactly one token should be consumed');
  } finally {
    await pool.end();
  }
});
