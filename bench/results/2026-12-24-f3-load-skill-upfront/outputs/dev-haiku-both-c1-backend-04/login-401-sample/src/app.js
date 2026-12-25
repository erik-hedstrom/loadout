'use strict';

const http = require('node:http');
const auth = require('./auth');

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

// users: Map<normalizedEmail, { id, email, passwordHash }>
function createApp({ secret, users }) {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'POST' && req.url === '/login') {
        const body = (await readJson(req).catch(() => ({}))) || {};
        const { email, password } = body;
        const user = typeof email === 'string' ? users.get(email.trim().toLowerCase()) : undefined;

        // 401 path 1 (login request): unknown user or wrong password.
        if (!user || typeof password !== 'string' || !auth.verifyPassword(password, user.passwordHash)) {
          return send(res, 401, { error: 'invalid_credentials' });
        }

        const token = auth.createSessionToken(user.id, secret);

        // Sanity check that the session we just issued is usable before handing it out.
        // 401 path 2 (login request, AFTER the password check passed).
        const check = auth.verifySessionToken(token, secret);
        if (!check.ok) {
          console.error(`login: issued session failed verification (reason=${check.reason})`);
          return send(res, 401, { error: 'session_not_established', reason: check.reason });
        }

        return send(res, 200, { ok: true, userId: user.id }, { 'Set-Cookie': auth.sessionCookie(token) });
      }

      if (req.method === 'GET' && req.url === '/me') {
        const cookies = auth.parseCookies(req.headers.cookie);
        const check = auth.verifySessionToken(cookies[auth.COOKIE_NAME], secret);
        // 401 path 3 (subsequent request): missing | malformed | bad_signature | expired.
        if (!check.ok) {
          return send(res, 401, { error: 'unauthenticated', reason: check.reason });
        }
        return send(res, 200, { userId: check.userId });
      }

      return send(res, 404, { error: 'not_found' });
    } catch (err) {
      console.error('unhandled error in request handler:', err.message);
      return send(res, 500, { error: 'internal' });
    }
  });
}

module.exports = { createApp };
