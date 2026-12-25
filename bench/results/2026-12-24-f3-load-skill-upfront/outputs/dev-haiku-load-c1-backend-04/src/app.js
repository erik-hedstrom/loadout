'use strict';

const http = require('node:http');
const { verifyPassword } = require('./password');

const SESSION_COOKIE = 'sid';
const MAX_BODY_BYTES = 16 * 1024;

// Every 401 body is identical so clients cannot tell why they were refused.
// The server-side log line carries the reason code instead (never secrets).
function createApp({ users, sessions, log = () => {} }) {
  function send(res, status, body, headers = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  }

  function unauthorized(res, reason) {
    log(`401 reason=${reason}`);
    send(res, 401, { error: 'unauthorized' });
  }

  function readJson(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          reject(Object.assign(new Error('body too large'), { status: 413 }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
        } catch {
          reject(Object.assign(new Error('invalid json'), { status: 400 }));
        }
      });
      req.on('error', reject);
    });
  }

  function parseCookies(header) {
    const out = {};
    for (const part of String(header || '').split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
    return out;
  }

  // Middleware-style helper: returns the live session or null.
  function currentSession(req) {
    const sid = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    return sessions.get(sid);
  }

  async function handleLogin(req, res) {
    const body = (await readJson(req)) || {};
    const user = users.findByEmail(body.email);

    // Step 1: credentials. Unknown email and wrong password look the same.
    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      return unauthorized(res, 'invalid_credentials');
    }

    // Step 2: account gate, applied only after the password check passes.
    if (!user.emailVerified) {
      return unauthorized(res, 'email_not_verified');
    }

    // Step 3: issue a session and set the cookie.
    const sid = sessions.create(user.id);
    send(res, 200, { ok: true }, {
      'Set-Cookie': `${SESSION_COOKIE}=${sid}; HttpOnly; SameSite=Lax; Path=/`,
    });
  }

  function handleMe(req, res) {
    const session = currentSession(req);
    if (!session) return unauthorized(res, 'no_valid_session');
    const user = users.findById(session.userId);
    if (!user) return unauthorized(res, 'session_user_missing');
    send(res, 200, { id: user.id, email: user.email });
  }

  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'POST' && req.url === '/login') {
        return await handleLogin(req, res);
      }
      if (req.method === 'GET' && req.url === '/me') {
        return handleMe(req, res);
      }
      return send(res, 404, { error: 'not_found' });
    } catch (err) {
      // Log the error class only; messages and request bodies may hold secrets.
      log(`error name=${err.name} status=${err.status || 500}`);
      if (res.headersSent) return;
      return send(res, err.status || 500, {
        error: err.status === 400 || err.status === 413 ? 'bad_request' : 'internal',
      });
    }
  });
}

module.exports = { createApp, SESSION_COOKIE };
