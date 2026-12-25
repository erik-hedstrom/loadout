// Unit and HTTP tests against an in-memory stand-in for the database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { ValidationError, validatePatch, withDefaults } from '../src/preferences.js';

const DEFAULTS = { theme: 'system', locale: 'en-US', emailNotifications: true, itemsPerPage: 25 };

function fakeDb() {
  const users = [];
  const sessions = new Map();
  const prefs = new Map();
  return {
    users,
    prefs,
    failPreferences: false,
    async query(sql, p) {
      if (sql.includes('user_preferences')) {
        if (this.failPreferences) throw Object.assign(new Error('down'), { code: '42P01' });
        const id = String(p[0]);
        if (sql.startsWith('INSERT')) {
          const columns = /\(user_id, ([^)]+)\)/.exec(sql)[1].split(', ');
          const row = { ...prefs.get(id) };
          columns.forEach((c, i) => (row[c] = p[i + 1]));
          prefs.set(id, row);
        }
        return { rows: prefs.has(id) ? [prefs.get(id)] : [] };
      }
      if (sql.includes('FROM users WHERE email')) {
        return { rows: users.filter((u) => u.email === p[0]) };
      }
      if (sql.startsWith('INSERT INTO sessions')) {
        sessions.set(p[0], { userId: p[1], expires: p[2] });
        return { rows: [] };
      }
      if (sql.includes('FROM sessions s JOIN users')) {
        const s = sessions.get(p[0]);
        return { rows: s && s.expires > new Date() ? users.filter((u) => u.id === s.userId) : [] };
      }
      if (sql.startsWith('DELETE FROM sessions')) {
        sessions.delete(p[0]);
        return { rows: [] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
}

const db = fakeDb();
let server;
let base;

before(async () => {
  for (const [id, name] of [['1', 'alice'], ['2', 'bob']]) {
    db.users.push({
      id,
      email: `${name}@example.test`,
      display_name: name,
      password_hash: await hashPassword('pw-' + name),
    });
  }
  server = createServer(createApp({ db, log: { error() {} } }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function call(method, path, { cookie, body, type = 'application/json' } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(cookie && { cookie }), ...(body !== undefined && { 'content-type': type }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text ? JSON.parse(text) : null,
    cookie: res.headers.get('set-cookie')?.split(';')[0],
  };
}

const login = (name) =>
  call('POST', '/api/login', { body: { email: `${name}@example.test`, password: `pw-${name}` } });

test('defaults apply to a missing row and to NULL columns, but false is kept', () => {
  assert.deepEqual(withDefaults(), DEFAULTS);
  assert.deepEqual(withDefaults({ theme: null, email_notifications: false }), {
    ...DEFAULTS,
    emailNotifications: false,
  });
});

test('invalid patches are rejected', () => {
  const bad = [
    null,
    [],
    {},
    { userId: '2' },
    { user_id: '2' },
    JSON.parse('{"__proto__": 1}'),
    { theme: 'purple' },
    { locale: 'xx-XX' },
    { emailNotifications: 'false' },
    { itemsPerPage: 9 },
    { itemsPerPage: 101 },
    { itemsPerPage: 20.5 },
  ];
  for (const patch of bad) {
    assert.throws(() => validatePatch(patch), ValidationError, JSON.stringify(patch));
  }
});

test('new user gets defaults and no row; returning user gets saved values', async () => {
  const first = await login('alice');
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.preferences, DEFAULTS);
  assert.equal(db.prefs.has('1'), false);

  await call('PATCH', '/api/me/preferences', { cookie: first.cookie, body: { theme: 'dark' } });
  await call('PATCH', '/api/me/preferences', { cookie: first.cookie, body: { itemsPerPage: 50 } });
  await call('POST', '/api/logout', { cookie: first.cookie });

  const again = await login('alice');
  const expected = { ...DEFAULTS, theme: 'dark', itemsPerPage: 50 };
  assert.deepEqual(again.body.preferences, expected);
  const session = await call('GET', '/api/session', { cookie: again.cookie });
  assert.deepEqual(session.body.preferences, expected);

  const reset = await call('PATCH', '/api/me/preferences', {
    cookie: again.cookie,
    body: { theme: null },
  });
  assert.equal(reset.body.preferences.theme, 'system');
});

test('one user cannot read or change another user settings', async () => {
  const alice = await login('alice');
  const bob = await login('bob');
  await call('PATCH', '/api/me/preferences', { cookie: alice.cookie, body: { locale: 'sv-SE' } });

  const read = await call('GET', '/api/me/preferences?userId=1', { cookie: bob.cookie });
  assert.equal(read.body.preferences.locale, 'en-US');

  const write = await call('PATCH', '/api/me/preferences', {
    cookie: bob.cookie,
    body: { userId: '1', locale: 'en-GB' },
  });
  assert.equal(write.status, 400);
  assert.equal(db.prefs.get('1').locale, 'sv-SE');

  const byPath = await call('GET', '/api/users/1/preferences', { cookie: bob.cookie });
  assert.equal(byPath.status, 404);
});

test('anonymous, forged and signed-out sessions are refused', async () => {
  const { cookie } = await login('alice');
  await call('POST', '/api/logout', { cookie });
  for (const c of [undefined, `sid=${'0'.repeat(64)}`, cookie]) {
    assert.equal((await call('GET', '/api/me/preferences', { cookie: c })).status, 401);
    const patch = await call('PATCH', '/api/me/preferences', { cookie: c, body: { theme: 'dark' } });
    assert.equal(patch.status, 401);
  }
});

test('non-JSON writes are refused', async () => {
  const { cookie } = await login('bob');
  const res = await call('PATCH', '/api/me/preferences', {
    cookie,
    body: { theme: 'dark' },
    type: 'text/plain',
  });
  assert.equal(res.status, 415);
});

test('responses carry no sensitive fields', async () => {
  const { body } = await login('alice');
  assert.deepEqual(Object.keys(body.user).sort(), ['displayName', 'email', 'id']);
  assert.deepEqual(Object.keys(body.preferences).sort(), Object.keys(DEFAULTS).sort());
});

test('sign-in still works if preferences cannot be read', async () => {
  db.failPreferences = true;
  try {
    const res = await login('alice');
    assert.equal(res.status, 200);
    assert.equal(res.body.preferencesAvailable, false);
    assert.deepEqual(res.body.preferences, DEFAULTS);
  } finally {
    db.failPreferences = false;
  }
});
