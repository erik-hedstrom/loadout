// Runs the real migrations and SQL against PostgreSQL, inside a throwaway schema.
// Skipped unless TEST_DATABASE_URL is set. Point it at a disposable database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createPool } from '../src/db.js';
import { getPreferences, savePreferences } from '../src/preferences.js';

const url = process.env.TEST_DATABASE_URL;

test('PostgreSQL: migrations, upsert, isolation, constraints, cascade', {
  skip: !url && 'TEST_DATABASE_URL not set',
}, async () => {
  const schema = `prefs_test_${randomBytes(6).toString('hex')}`;
  const db = await createPool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  });
  try {
    await db.query(`CREATE SCHEMA ${schema}`);
    for (const file of ['001_create_users', '002_create_sessions', '003_create_user_preferences']) {
      await db.query(await readFile(new URL(`../migrations/${file}.sql`, import.meta.url), 'utf8'));
    }
    const addUser = async (email) =>
      (await db.query(
        'INSERT INTO users (email, display_name, password_hash) VALUES ($1, $1, $2) RETURNING id',
        [email, 'x'],
      )).rows[0].id;
    const alice = await addUser('alice@example.test');
    const bob = await addUser('bob@example.test');

    assert.equal((await getPreferences(db, alice)).theme, 'system');

    await savePreferences(db, alice, { theme: 'dark' });
    const merged = await savePreferences(db, alice, { emailNotifications: false });
    assert.equal(merged.theme, 'dark');
    assert.equal(merged.emailNotifications, false);
    assert.equal((await getPreferences(db, bob)).theme, 'system');
    assert.equal((await savePreferences(db, alice, { theme: null })).theme, 'system');

    // 23514 = check_violation
    await assert.rejects(
      db.query('UPDATE user_preferences SET items_per_page = 5 WHERE user_id = $1', [alice]),
      { code: '23514' },
    );

    await db.query('DELETE FROM users WHERE id = $1', [alice]);
    const left = await db.query('SELECT count(*)::int AS n FROM user_preferences');
    assert.equal(left.rows[0].n, 0);
  } finally {
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await db.end();
  }
});
