'use strict';

const http = require('node:http');
const { createAuth, hashPassword, verifyPassword } = require('./auth');

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
    });
  });
}

function createApp({ auth, users, log = () => {} }) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'POST' && url.pathname === '/login') {
      const body = await readJson(req);
      const user = users.get(String(body.username ?? ''));
      // Never log the username-password pair or the token; log event names only.
      if (!user || !verifyPassword(body.password ?? '', user.passwordHash)) {
        log({ event: 'login_failed' });
        return send(res, 401, { error: 'invalid_credentials' });
      }

      // Password check passed. Mint the session and sanity-check it before responding.
      const token = auth.issueToken(user.id);
      const check = auth.verifyToken(token);
      if (!check.ok) {
        log({ event: 'login_session_invalid', reason: check.reason });
        return send(res, 401, { error: 'session_invalid' });
      }
      log({ event: 'login_ok' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': auth.sessionCookie(token) });
    }

    if (req.method === 'GET' && url.pathname === '/api/me') {
      const result = auth.authenticateRequest(req);
      if (!result.ok) {
        log({ event: 'auth_failed', reason: result.reason });
        return send(res, 401, { error: 'unauthorized' });
      }
      return send(res, 200, { sub: result.claims.sub });
    }

    send(res, 404, { error: 'not_found' });
  });
}

function seedUsers() {
  return new Map([
    ['alice', { id: 'u_1', passwordHash: hashPassword('sample-password-change-me') }],
  ]);
}

module.exports = { createApp, seedUsers };

if (require.main === module) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    console.error('SESSION_SECRET is not set');
    process.exit(1);
  }
  const auth = createAuth({ secret });
  const port = Number(process.env.PORT || 3000);
  createApp({ auth, users: seedUsers(), log: (e) => console.log(JSON.stringify(e)) })
    .listen(port, () => console.log(`listening on ${port}`));
}
