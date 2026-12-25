'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAuth, hashPassword, verifyPassword } = require('./auth');
const { createApp, seedUsers } = require('./server');

const T0 = 1_800_000_000_000; // fixed clock, milliseconds

test('password hash round-trips and rejects a wrong password', () => {
  const stored = hashPassword('pw-under-test');
  assert.equal(verifyPassword('pw-under-test', stored), true);
  assert.equal(verifyPassword('wrong', stored), false);
});

test('token issued at login verifies immediately (regression: exp units)', () => {
  let t = T0;
  const auth = createAuth({ secret: 's3cret', now: () => t, ttlSeconds: 3600 });
  const token = auth.issueToken('u_1');
  const result = auth.verifyToken(token);
  assert.equal(result.ok, true, `expected ok, got ${JSON.stringify(result)}`);
  assert.equal(result.claims.sub, 'u_1');
});

test('token stays valid until exp and expires at exp', () => {
  let t = T0;
  const auth = createAuth({ secret: 's3cret', now: () => t, ttlSeconds: 3600 });
  const token = auth.issueToken('u_1');

  t = T0 + 3599 * 1000;
  assert.equal(auth.verifyToken(token).ok, true, 'one second before exp should still be valid');

  t = T0 + 3600 * 1000;
  assert.deepEqual(auth.verifyToken(token), { ok: false, reason: 'expired' });
});

test('tampered token is rejected as bad_token', () => {
  const auth = createAuth({ secret: 's3cret', now: () => T0 });
  const token = auth.issueToken('u_1');
  const last = token.slice(-1);
  const tampered = token.slice(0, -1) + (last === 'A' ? 'B' : 'A');
  const result = auth.verifyToken(tampered);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'bad_token');
});

async function withServer(fn) {
  const auth = createAuth({ secret: 'e2e-secret' });
  const server = createApp({ auth, users: seedUsers() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('login with correct password returns 200 and a cookie that unlocks /api/me', async () => {
  await withServer(async (base) => {
    const login = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'sample-password-change-me' }),
    });
    assert.equal(login.status, 200, 'login must not return 401 after a correct password');

    const setCookie = login.headers.get('set-cookie');
    assert.ok(setCookie && setCookie.startsWith('session='), 'login must set the session cookie');
    const cookie = setCookie.split(';')[0];

    const me = await fetch(`${base}/api/me`, { headers: { Cookie: cookie } });
    assert.equal(me.status, 200, 'follow-up authenticated request must succeed');
    assert.deepEqual(await me.json(), { sub: 'u_1' });
  });
});

test('login with wrong password returns 401 invalid_credentials', async () => {
  await withServer(async (base) => {
    const login = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'nope' }),
    });
    assert.equal(login.status, 401);
    assert.deepEqual(await login.json(), { error: 'invalid_credentials' });
    assert.equal(login.headers.get('set-cookie'), null);
  });
});

test('/api/me without a cookie returns 401 no_cookie path', async () => {
  await withServer(async (base) => {
    const me = await fetch(`${base}/api/me`);
    assert.equal(me.status, 401);
  });
});
