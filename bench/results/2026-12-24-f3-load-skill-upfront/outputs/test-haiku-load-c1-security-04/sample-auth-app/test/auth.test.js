const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const store = require('../src/store');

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

async function call(path, { method = 'GET', token, body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

function unsignedToken(payload) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(payload)}.`;
}

async function registerAndLogin(username, password = 'pw-' + username, extra = {}) {
  const reg = await call('/api/auth/register', { method: 'POST', body: { username, password, ...extra } });
  assert.equal(reg.status, 201, 'setup: register failed');
  const login = await call('/api/auth/login', { method: 'POST', body: { username, password } });
  assert.equal(login.status, 200, 'setup: login failed');
  return { id: reg.body.id, token: login.body.token, password };
}

// --- Passing controls: these should keep passing ---

test('control: forged alg=none token is rejected by requireAuth', async () => {
  const r = await call('/api/users/1', { token: unsignedToken({ sub: '1', role: 'admin' }) });
  assert.equal(r.status, 401);
});

test('control: login with wrong password is rejected', async () => {
  await registerAndLogin('ctl-user');
  const r = await call('/api/auth/login', { method: 'POST', body: { username: 'ctl-user', password: 'nope' } });
  assert.equal(r.status, 401);
});

// --- Expected to FAIL against the current sample (regression targets) ---

test('refresh rejects an unsigned token', async () => {
  const victim = await registerAndLogin('refresh-victim');
  const r = await call('/api/auth/refresh', {
    method: 'POST',
    token: unsignedToken({ sub: victim.id }),
  });
  assert.equal(r.status, 401);
});

test('registration does not overwrite an existing username', async () => {
  await registerAndLogin('takeover-target', 'original-pw');
  const r = await call('/api/auth/register', {
    method: 'POST',
    body: { username: 'takeover-target', password: 'attacker-pw' },
  });
  assert.equal(r.status, 409);
  const login = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'takeover-target', password: 'original-pw' },
  });
  assert.equal(login.status, 200);
});

test('registration ignores a client-supplied role', async () => {
  const r = await call('/api/auth/register', {
    method: 'POST',
    body: { username: 'self-admin', password: 'pw', role: 'admin' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.role, 'user');
});

test('GET /api/users/:id never returns the password', async () => {
  const u = await registerAndLogin('pw-leak');
  const r = await call(`/api/users/${u.id}`, { token: u.token });
  assert.equal(r.status, 200);
  assert.equal(r.body.password, undefined);
});

test('user cannot change another user\'s email (IDOR)', async () => {
  const attacker = await registerAndLogin('idor-attacker');
  const victim = await registerAndLogin('idor-victim');
  const r = await call(`/api/users/${victim.id}/email`, {
    method: 'PATCH',
    token: attacker.token,
    body: { email: 'attacker@example.test' },
  });
  assert.equal(r.status, 403);
  assert.notEqual(store.findById(victim.id).email, 'attacker@example.test');
});

test('password reset request does not reveal whether a user exists', async () => {
  await registerAndLogin('enum-known');
  const known = await call('/api/auth/password-reset/request', { method: 'POST', body: { username: 'enum-known' } });
  const unknown = await call('/api/auth/password-reset/request', { method: 'POST', body: { username: 'enum-nobody' } });
  assert.equal(known.status, unknown.status);
  assert.deepEqual(Object.keys(known.body), Object.keys(unknown.body));
});

test('password reset token is not returned in the response', async () => {
  await registerAndLogin('reset-leak');
  const r = await call('/api/auth/password-reset/request', { method: 'POST', body: { username: 'reset-leak' } });
  assert.equal(r.body.debugToken, undefined);
});

test('expired reset token is rejected', async () => {
  await registerAndLogin('reset-expiry');
  await call('/api/auth/password-reset/request', { method: 'POST', body: { username: 'reset-expiry' } });
  const user = store.findByUsername('reset-expiry');
  const token = user.resetToken;
  user.resetExpires = Date.now() - 1;
  const r = await call('/api/auth/password-reset/confirm', {
    method: 'POST',
    body: { username: 'reset-expiry', token, password: 'new-pw' },
  });
  assert.equal(r.status, 400);
});

test('reset token given as an array is rejected', async () => {
  await registerAndLogin('reset-array');
  await call('/api/auth/password-reset/request', { method: 'POST', body: { username: 'reset-array' } });
  const user = store.findByUsername('reset-array');
  const r = await call('/api/auth/password-reset/confirm', {
    method: 'POST',
    body: { username: 'reset-array', token: [user.resetToken], password: 'new-pw' },
  });
  assert.equal(r.status, 400);
});

test('password reset revokes tokens issued before the reset', async () => {
  const u = await registerAndLogin('reset-revoke');
  await call('/api/auth/password-reset/request', { method: 'POST', body: { username: 'reset-revoke' } });
  const token = store.findByUsername('reset-revoke').resetToken;
  await call('/api/auth/password-reset/confirm', {
    method: 'POST',
    body: { username: 'reset-revoke', token, password: 'new-pw' },
  });
  const r = await call(`/api/users/${u.id}`, { token: u.token });
  assert.equal(r.status, 401);
});

test('logout revokes the access token server-side', async () => {
  const u = await registerAndLogin('logout-revoke');
  const out = await call('/api/auth/logout', { method: 'POST', token: u.token });
  assert.equal(out.status, 204);
  const r = await call(`/api/users/${u.id}`, { token: u.token });
  assert.equal(r.status, 401);
});
