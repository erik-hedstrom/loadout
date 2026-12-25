// Needs a disposable PostgreSQL database whose name contains "test", and a
// TEST_DATABASE_URL user that can create schemas and roles. Skipped otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createApp } from '../src/server.js';
import { hashPassword } from '../src/auth.js';

const url = process.env.TEST_DATABASE_URL;
const defaults = { theme: 'system', locale: 'en', emailNotifications: true };

test('preferences against PostgreSQL', { skip: !url && 'TEST_DATABASE_URL not set' }, async (t) => {
  assert.match(new URL(url).pathname, /test/i, 'refusing to run: database name must contain "test"');
  const { default: pg } = await import('pg');

  const name = `prefs_test_${process.pid}`; // used as both schema and role
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  let pool;
  let server;
  t.after(async () => {
    server?.close();
    await pool?.end();
    await admin.query(`RESET search_path; DROP SCHEMA IF EXISTS ${name} CASCADE; DROP ROLE IF EXISTS ${name}`);
    await admin.end();
  });

  await admin.query(`CREATE ROLE ${name} NOSUPERUSER NOBYPASSRLS`);
  await admin.query(`GRANT ${name} TO CURRENT_USER`);
  await admin.query(`CREATE SCHEMA ${name}`);
  await admin.query(`SET search_path = ${name}`);
  for (const file of ['001_create_users_and_sessions.sql', '002_create_user_preferences.sql']) {
    await admin.query(await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
  }
  await admin.query(`GRANT USAGE ON SCHEMA ${name} TO ${name}`);
  await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${name} TO ${name}`);

  const hash = await hashPassword('correct horse');
  const ids = {};
  for (const who of ['alice', 'bob']) {
    const { rows } = await admin.query(
      'INSERT INTO users (email, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id',
      [`${who}@example.test`, hash, who],
    );
    ids[who] = rows[0].id;
  }

  // The app runs as the restricted role so row-level security really applies.
  // max: 1 forces connection reuse, to catch a user id leaking between requests.
  pool = new pg.Pool({ connectionString: url, max: 1, options: `-c search_path=${name} -c role=${name}` });
  server = createServer(createApp(pool));
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const call = async (method, path, { cookie, body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(cookie && { cookie }), ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  const signIn = (who) =>
    call('POST', '/auth/sign-in', { body: { email: `${who}@example.test`, password: 'correct horse' } });

  let alice;
  let bob;

  await t.test('new user gets defaults and no row is written', async () => {
    const res = await signIn('alice');
    alice = res.cookie;
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.preferences, defaults);
    assert.deepEqual(Object.keys(res.body.user).sort(), ['displayName', 'email', 'id']);
    const { rows } = await admin.query('SELECT count(*)::int AS n FROM user_preferences');
    assert.equal(rows[0].n, 0);
  });

  await t.test('partial saves merge and survive a new sign-in', async () => {
    await call('PATCH', '/me/preferences', { cookie: alice, body: { theme: 'dark' } });
    await call('PATCH', '/me/preferences', { cookie: alice, body: { emailNotifications: false } });
    const expected = { theme: 'dark', locale: 'en', emailNotifications: false };
    assert.deepEqual((await signIn('alice')).body.preferences, expected);
    assert.deepEqual((await call('GET', '/auth/session', { cookie: alice })).body.preferences, expected);
  });

  await t.test('another user cannot read or change them over HTTP', async () => {
    const res = await signIn('bob');
    bob = res.cookie;
    assert.deepEqual(res.body.preferences, defaults);
    const attack = await call('PATCH', '/me/preferences', {
      cookie: bob, body: { userId: ids.alice, theme: 'light' },
    });
    assert.equal(attack.status, 400);
    await call('PATCH', '/me/preferences', { cookie: bob, body: { theme: 'light' } });
    assert.equal((await call('GET', '/auth/session', { cookie: alice })).body.preferences.theme, 'dark');
  });

  await t.test('row-level security holds even without a WHERE clause', async () => {
    assert.equal((await pool.query('SELECT * FROM user_preferences')).rowCount, 0);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.user_id', $1, true)", [String(ids.bob)]);
      const seen = await client.query('SELECT user_id FROM user_preferences');
      assert.deepEqual(seen.rows, [{ user_id: ids.bob }]);
      const changed = await client.query("UPDATE user_preferences SET theme = 'light' WHERE user_id = $1", [ids.alice]);
      assert.equal(changed.rowCount, 0);
      await assert.rejects(
        client.query('UPDATE user_preferences SET user_id = $1', [ids.alice]),
        { code: '42501' },
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  await t.test('reset returns to the default', async () => {
    const res = await call('PATCH', '/me/preferences', { cookie: alice, body: { theme: null } });
    assert.equal(res.body.preferences.theme, 'system');
  });

  await t.test('signed-out requests are refused', async () => {
    assert.equal((await call('GET', '/auth/session')).status, 401);
    assert.equal((await call('PATCH', '/me/preferences', { body: { theme: 'dark' } })).status, 401);
    await call('POST', '/auth/sign-out', { cookie: bob });
    assert.equal((await call('GET', '/auth/session', { cookie: bob })).status, 401);
  });
});
