'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../src/auth');
const { createApp } = require('../src/app');

// Test-only fixtures. These are not real credentials.
const SECRET = 'test-secret';
const EMAIL = 'alice@example.com';
const PASSWORD = 'correct horse battery';

function makeUsers() {
  return new Map([
    [EMAIL, { id: 'u1', email: EMAIL, passwordHash: auth.hashPassword(PASSWORD) }],
  ]);
}

async function withServer(fn) {
  const server = createApp({ secret: SECRET, users: makeUsers() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

function login(base, password) {
  return fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password }),
  });
}

// ---- Regression: the login request must succeed after a correct password ----

test('correct password returns 200 and a session cookie (regression: was 401)', async () => {
  await withServer(async (base) => {
    const res = await login(base, PASSWORD);
    assert.equal(res.status, 200, 'login should succeed after a correct password');
    const setCookie = res.headers.get('set-cookie');
    assert.ok(setCookie && setCookie.startsWith(`${auth.COOKIE_NAME}=`), 'cookie should be set');
  });
});

test('session cookie from login is accepted by a protected route (regression)', async () => {
  await withServer(async (base) => {
    const res = await login(base, PASSWORD);
    const cookie = res.headers.get('set-cookie').split(';')[0];
    const me = await fetch(`${base}/me`, { headers: { cookie } });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).userId, 'u1');
  });
});

test('a freshly issued token verifies immediately (regression: exp unit mismatch)', () => {
  const token = auth.createSessionToken('u1', SECRET);
  const check = auth.verifySessionToken(token, SECRET);
  assert.deepEqual(check, { ok: true, userId: 'u1' });
});

// ---- Guards: these must keep passing, so the fix does not over-correct ----

test('wrong password still returns 401 invalid_credentials', async () => {
  await withServer(async (base) => {
    const res = await login(base, 'wrong password');
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, 'invalid_credentials');
  });
});

test('token is rejected once exp has passed', () => {
  const now = 1_800_000_000; // seconds
  const token = auth.createSessionToken('u1', SECRET, now);
  const exp = now + auth.SESSION_TTL_SECONDS;
  assert.deepEqual(auth.verifySessionToken(token, SECRET, (exp - 1) * 1000), { ok: true, userId: 'u1' });
  assert.deepEqual(auth.verifySessionToken(token, SECRET, exp * 1000), { ok: false, reason: 'expired' });
  assert.deepEqual(auth.verifySessionToken(token, SECRET, (exp + 60) * 1000), { ok: false, reason: 'expired' });
});

test('token with a tampered payload is rejected as bad_signature', () => {
  const token = auth.createSessionToken('u1', SECRET);
  const [, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'admin', iat: 0, exp: 9999999999 })).toString('base64url');
  assert.deepEqual(auth.verifySessionToken(`${forged}.${sig}`, SECRET), { ok: false, reason: 'bad_signature' });
});

test('missing cookie on a protected route returns 401 missing', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/me`);
    assert.equal(res.status, 401);
    assert.equal((await res.json()).reason, 'missing');
  });
});
