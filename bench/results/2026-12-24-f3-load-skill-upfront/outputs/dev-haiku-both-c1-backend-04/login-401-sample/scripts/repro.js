'use strict';

// Minimal reproduction. Prints status and reason codes only.
// Never prints the password, the session token, or the signing secret.

const auth = require('../src/auth');
const { createApp } = require('../src/app');

const SECRET = 'repro-secret';
const EMAIL = 'alice@example.com';
const PASSWORD = 'correct horse battery';

async function main() {
  const users = new Map([[EMAIL, { id: 'u1', email: EMAIL, passwordHash: auth.hashPassword(PASSWORD) }]]);
  const server = createApp({ secret: SECRET, users });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // Step 1: the password check itself passes.
    console.log('password check (direct):', auth.verifyPassword(PASSWORD, users.get(EMAIL).passwordHash));

    // Step 2: the login request.
    const res = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    const body = await res.json();
    console.log('POST /login ->', res.status, JSON.stringify(body), 'set-cookie:', res.headers.has('set-cookie'));

    // Step 3: a subsequent request using a token minted by the same code path.
    const token = auth.createSessionToken('u1', SECRET);
    console.log('token length:', token.length, '(value not printed)');
    const me = await fetch(`${base}/me`, { headers: { cookie: `${auth.COOKIE_NAME}=${token}` } });
    console.log('GET /me (valid-looking cookie) ->', me.status, JSON.stringify(await me.json()));

    // Step 4: the same token, checked in isolation with an explicit clock.
    console.log('verify at issue time:', auth.verifySessionToken(token, SECRET));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error('repro failed:', err.message);
  process.exitCode = 1;
});
