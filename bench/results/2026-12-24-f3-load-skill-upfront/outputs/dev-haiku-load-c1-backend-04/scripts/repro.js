'use strict';

// Smallest reproduction: one login per sample account, then a follow-up /me.
// Prints status codes and server-side reason codes only. It never prints the
// password, the session cookie value, or any password hash.
//
// Run with: node scripts/repro.js

const { createApp } = require('../src/app');
const { createUserStore } = require('../src/users');
const { createSessionStore } = require('../src/sessions');
const { sampleRows, SAMPLE_PASSWORD } = require('../src/sample-data');

const CASES = [
  { name: 'verified account, correct password', email: 'alice@example.test', password: SAMPLE_PASSWORD },
  { name: 'unverified account, correct password', email: 'bob@example.test', password: SAMPLE_PASSWORD },
  { name: 'verified account, wrong password', email: 'alice@example.test', password: 'not the password' },
];

async function main() {
  const logs = [];
  const server = createApp({
    users: createUserStore(sampleRows()),
    sessions: createSessionStore(),
    log: (line) => logs.push(line),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    for (const c of CASES) {
      logs.length = 0;
      const login = await fetch(`${base}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: c.email, password: c.password }),
      });
      const setCookie = login.headers.get('set-cookie');
      let meStatus = null;
      if (setCookie) {
        // Forward the cookie to the follow-up request; do not print it.
        const me = await fetch(`${base}/me`, { headers: { Cookie: setCookie.split(';')[0] } });
        meStatus = me.status;
      }
      console.log(JSON.stringify({
        case: c.name,
        login_status: login.status,
        server_reasons: [...logs],
        set_cookie_name: setCookie ? setCookie.split('=')[0] : null,
        me_status_with_cookie: meStatus,
      }));
    }

    const anon = await fetch(`${base}/me`);
    console.log(JSON.stringify({ case: 'GET /me with no cookie', me_status: anon.status }));
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
}

main().catch((err) => {
  console.error(`repro failed: ${err.name}`);
  process.exitCode = 1;
});
