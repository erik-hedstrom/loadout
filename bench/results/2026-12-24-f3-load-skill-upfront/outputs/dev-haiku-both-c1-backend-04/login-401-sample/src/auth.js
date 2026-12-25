'use strict';

// Password hashing, session tokens, and cookie helpers.
// Built-ins only (node:crypto) so the sample runs without npm install.

const crypto = require('node:crypto');

const COOKIE_NAME = 'sid';
const SESSION_TTL_SECONDS = 3600;

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const [scheme, salt, hash] = String(stored).split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

function sign(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

// Token format: base64url(JSON claims) + '.' + base64url(HMAC-SHA256(claims)).
// Claim times (iat/exp) are in SECONDS since the epoch, as in JWT.
function createSessionToken(userId, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  const claims = { sub: userId, iat: nowSeconds, exp: nowSeconds + SESSION_TTL_SECONDS };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

// Returns { ok: true, userId } or { ok: false, reason } where reason is one of:
// missing | malformed | bad_signature | expired
function verifySessionToken(token, secret, nowMs = Date.now()) {
  if (typeof token !== 'string' || token === '') return { ok: false, reason: 'missing' };

  const dot = token.lastIndexOf('.');
  if (dot < 0) return { ok: false, reason: 'malformed' };
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);

  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return { ok: false, reason: 'bad_signature' };
  }

  let claims;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (!claims || typeof claims.exp !== 'number') return { ok: false, reason: 'malformed' };

  // exp is in seconds, so convert the clock to seconds before comparing.
  const nowSeconds = Math.floor(nowMs / 1000);
  if (nowSeconds >= claims.exp) return { ok: false, reason: 'expired' };

  return { ok: true, userId: claims.sub };
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function sessionCookie(token) {
  return `${COOKIE_NAME}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

module.exports = {
  COOKIE_NAME,
  SESSION_TTL_SECONDS,
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  parseCookies,
  sessionCookie,
};
