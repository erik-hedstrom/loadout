// Regression tests for the sample auth app.
// Tests marked [baseline] should pass today. Tests marked [regression] assert
// the secure behaviour and are expected to FAIL until the matching finding is fixed.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const db = require('../src/db');
const { SECRET } = require('../src/middleware/auth');

let server;
let base;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => db.reset());

function call(method, path, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function makeAlice() {
  return db.createUser({ username: 'alice', email: 'alice@example.test', password: 'correct-horse-1' });
}

function makeBob() {
  return db.createUser({ username: 'bob', email: 'bob@example.test', password: 'bob-password-1' });
}

async function login(username, password) {
  const res = await call('POST', '/auth/login', { body: { username, password } });
  assert.equal(res.status, 200, 'login helper expected 200');
  return (await res.json()).token;
}

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

// ---- [baseline] ----

test('[baseline] valid credentials return a token', async () => {
  makeAlice();
  const token = await login('alice', 'correct-horse-1');
  assert.ok(jwt.verify(token, SECRET));
});

test('[baseline] wrong password is rejected with 401', async () => {
  makeAlice();
  const res = await call('POST', '/auth/login', { body: { username: 'alice', password: 'nope' } });
  assert.equal(res.status, 401);
});

test('[baseline] reset token works once', async () => {
  const alice = makeAlice();
  alice.resetToken = 'reset-tok-1';
  const first = await call('POST', '/auth/password/reset', {
    body: { username: 'alice', token: 'reset-tok-1', password: 'new-password-2' },
  });
  assert.equal(first.status, 200);
  const second = await call('POST', '/auth/password/reset', {
    body: { username: 'alice', token: 'reset-tok-1', password: 'new-password-3' },
  });
  assert.equal(second.status, 400);
});

// ---- [regression] token validation (finding F1) ----

test('[regression] token signed with a different secret is rejected', async () => {
  const alice = makeAlice();
  const forged = jwt.sign({ sub: alice.id, role: 'admin' }, 'not-the-server-secret');
  const res = await call('GET', `/users/${alice.id}`, { token: forged });
  assert.equal(res.status, 401);
});

test('[regression] unsigned alg=none token is rejected', async () => {
  const alice = makeAlice();
  const forged = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: alice.id, role: 'admin' })}.`;
  const res = await call('GET', `/users/${alice.id}`, { token: forged });
  assert.equal(res.status, 401);
});

// ---- [regression] registration (finding F5) ----

test('[regression] registration ignores a client-supplied role', async () => {
  const res = await call('POST', '/auth/register', {
    body: { username: 'mallory', password: 'mallory-pass-1', role: 'admin' },
  });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).role, 'user');
});

// ---- [regression] password reset (finding F2, F7) ----

test('[regression] password reset request does not return the reset token', async () => {
  makeAlice();
  const res = await call('POST', '/auth/password/request', { body: { username: 'alice' } });
  const body = await res.json();
  assert.equal(body.resetToken, undefined);
});

test('[regression] password reset invalidates previously issued tokens', async () => {
  const alice = makeAlice();
  const oldToken = await login('alice', 'correct-horse-1');
  alice.resetToken = 'reset-tok-2';
  const reset = await call('POST', '/auth/password/reset', {
    body: { username: 'alice', token: 'reset-tok-2', password: 'new-password-4' },
  });
  assert.equal(reset.status, 200);
  const res = await call('GET', `/users/${alice.id}`, { token: oldToken });
  assert.equal(res.status, 401);
});

// ---- [regression] logout (finding F7) ----

test('[regression] logout revokes the token server-side', async () => {
  const alice = makeAlice();
  const token = await login('alice', 'correct-horse-1');
  await call('POST', '/auth/logout', { token });
  const res = await call('GET', `/users/${alice.id}`, { token });
  assert.equal(res.status, 401);
});

// ---- [regression] profile exposure and ownership (findings F3, F4) ----

test('[regression] profile responses never include password hash or reset token', async () => {
  const alice = makeAlice();
  alice.resetToken = 'some-reset-token';
  const token = await login('alice', 'correct-horse-1');
  const res = await call('GET', `/users/${alice.id}`, { token });
  const body = await res.json();
  assert.equal(body.passwordHash, undefined);
  assert.equal(body.resetToken, undefined);
});

test('[regression] user cannot read another user profile', async () => {
  makeAlice();
  const bob = makeBob();
  const token = await login('alice', 'correct-horse-1');
  const res = await call('GET', `/users/${bob.id}`, { token });
  assert.ok([403, 404].includes(res.status), `got ${res.status}`);
});

test('[regression] email change cannot target another user by spoofing body id', async () => {
  const alice = makeAlice();
  const bob = makeBob();
  const token = await login('alice', 'correct-horse-1');
  const res = await call('PATCH', `/users/${bob.id}/email`, {
    token,
    body: { id: alice.id, email: 'pwned@example.test' },
  });
  assert.equal(res.status, 403);
  assert.equal(bob.email, 'bob@example.test');
});
