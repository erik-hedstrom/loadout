'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { createUserStore } = require('../src/users');
const { createSessionStore } = require('../src/sessions');
const { sampleRows, SAMPLE_PASSWORD } = require('../src/sample-data');

async function start({ sessionOpts = {} } = {}) {
  const logs = [];
  const server = createApp({
    users: createUserStore(sampleRows()),
    sessions: createSessionStore(sessionOpts),
    log: (line) => logs.push(line),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    logs,
    close: () => new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(resolve);
    }),
  };
}

function login(base, email, password) {
  return fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}

// Returns "sid=<value>" for use in a Cookie header. Tests never log it.
function cookieFrom(res) {
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, 'expected a Set-Cookie header');
  return setCookie.split(';')[0];
}

test('repository maps the email_verified column onto emailVerified', () => {
  const store = createUserStore(sampleRows());
  assert.equal(store.findByEmail('alice@example.test').emailVerified, true);
  assert.equal(store.findByEmail('bob@example.test').emailVerified, false);
});

test('verified account with correct password logs in (200 + session cookie)', async () => {
  const app = await start();
  try {
    const res = await login(app.base, 'alice@example.test', SAMPLE_PASSWORD);
    assert.equal(res.status, 200, `server reasons: ${app.logs.join(', ')}`);
    assert.match(cookieFrom(res), /^sid=/);
  } finally {
    await app.close();
  }
});

test('session cookie from a successful login authenticates GET /me', async () => {
  const app = await start();
  try {
    const loginRes = await login(app.base, 'alice@example.test', SAMPLE_PASSWORD);
    assert.equal(loginRes.status, 200);
    const me = await fetch(`${app.base}/me`, { headers: { Cookie: cookieFrom(loginRes) } });
    assert.equal(me.status, 200, `server reasons: ${app.logs.join(', ')}`);
    assert.equal((await me.json()).email, 'alice@example.test');
  } finally {
    await app.close();
  }
});

test('unverified account with correct password is still refused by the gate', async () => {
  const app = await start();
  try {
    const res = await login(app.base, 'bob@example.test', SAMPLE_PASSWORD);
    assert.equal(res.status, 401);
    assert.ok(app.logs.includes('401 reason=email_not_verified'), app.logs.join(', '));
    assert.equal(res.headers.get('set-cookie'), null);
  } finally {
    await app.close();
  }
});

test('wrong password is refused with invalid_credentials and no cookie', async () => {
  const app = await start();
  try {
    const res = await login(app.base, 'alice@example.test', 'not the password');
    assert.equal(res.status, 401);
    assert.ok(app.logs.includes('401 reason=invalid_credentials'));
    assert.equal(res.headers.get('set-cookie'), null);
  } finally {
    await app.close();
  }
});

test('unknown email gets the same 401 body as a wrong password', async () => {
  const app = await start();
  try {
    const unknown = await login(app.base, 'nobody@example.test', SAMPLE_PASSWORD);
    const wrong = await login(app.base, 'alice@example.test', 'not the password');
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.deepEqual(await unknown.json(), await wrong.json());
  } finally {
    await app.close();
  }
});

test('GET /me without a cookie is 401 no_valid_session', async () => {
  const app = await start();
  try {
    const res = await fetch(`${app.base}/me`);
    assert.equal(res.status, 401);
    assert.ok(app.logs.includes('401 reason=no_valid_session'));
  } finally {
    await app.close();
  }
});

test('session expires after its TTL and GET /me then returns 401', async () => {
  let clock = 0;
  const app = await start({ sessionOpts: { ttlMs: 1000, now: () => clock } });
  try {
    const loginRes = await login(app.base, 'alice@example.test', SAMPLE_PASSWORD);
    assert.equal(loginRes.status, 200);
    const cookie = cookieFrom(loginRes);

    clock = 999;
    assert.equal((await fetch(`${app.base}/me`, { headers: { Cookie: cookie } })).status, 200);

    clock = 1000;
    assert.equal((await fetch(`${app.base}/me`, { headers: { Cookie: cookie } })).status, 401);
  } finally {
    await app.close();
  }
});
