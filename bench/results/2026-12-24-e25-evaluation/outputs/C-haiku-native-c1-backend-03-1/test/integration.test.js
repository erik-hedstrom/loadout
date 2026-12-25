import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPreferenceStore } from '../src/preferences/repository.js';
import { DEFAULT_PREFERENCES } from '../src/preferences/defaults.js';

// Runs only when TEST_DATABASE_URL points to a disposable database where
// migrations/001_create_user_preferences.sql has been applied and a `users`
// table exists with a uuid `id` default (e.g. gen_random_uuid()).
// Never point this at a database with real data.
const url = process.env.TEST_DATABASE_URL;

test(
  'integration: one user cannot see or change another user preferences',
  { skip: url ? false : 'TEST_DATABASE_URL not set' },
  async () => {
    const pg = (await import('pg')).default;
    const pool = new pg.Pool({ connectionString: url });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const { rows: [{ id: userA }] } = await client.query('INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id');
      const { rows: [{ id: userB }] } = await client.query('INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id');
      const store = createPreferenceStore(client);

      // New user: defaults, no row yet.
      assert.deepEqual(await store.getForUser(userA), DEFAULT_PREFERENCES);

      // User A saves; user B is unaffected.
      const savedA = await store.updateForUser(userA, { theme: 'dark', timezone: 'Europe/Stockholm' });
      assert.equal(savedA.theme, 'dark');
      assert.equal(savedA.timezone, 'Europe/Stockholm');
      assert.deepEqual(await store.getForUser(userB), DEFAULT_PREFERENCES);

      // Second save of the same user updates the existing row (upsert, not a duplicate).
      await store.updateForUser(userA, { theme: 'light' });
      const { rows: countRows } = await client.query(
        'SELECT count(*)::int AS n FROM user_preferences WHERE user_id = $1',
        [userA],
      );
      assert.equal(countRows[0].n, 1);
      assert.equal((await store.getForUser(userA)).theme, 'light');

      // Writing as user B does not touch user A.
      await store.updateForUser(userB, { email_notifications: false });
      assert.equal((await store.getForUser(userA)).email_notifications, true);

      // Database CHECK constraints hold even if application validation is bypassed.
      await client.query('SAVEPOINT bad');
      await assert.rejects(
        client.query("INSERT INTO user_preferences (user_id, theme) VALUES ($1, 'neon')", [userB]),
      );
      await client.query('ROLLBACK TO SAVEPOINT bad');
    } finally {
      await client.query('ROLLBACK');
      client.release();
      await pool.end();
    }
  },
);
