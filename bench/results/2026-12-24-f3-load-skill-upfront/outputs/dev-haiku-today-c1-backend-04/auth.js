'use strict';

const crypto = require('node:crypto');

const COOKIE_NAME = 'session';

// ---------- passwords (scrypt, built into Node) ----------

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'base64');
  const expected = Buffer.from(parts[2], 'base64');
  const actual = crypto.scryptSync(String(password), salt, expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// ---------- tokens (HMAC-SHA256, compact JWT-like form) ----------

function signToken(claims, secret) {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function parseToken(token, secret) {
  const dot = token.indexOf('.');
  if (dot < 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

// ---------- cookies ----------

function readCookie(header, name) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

// ---------- session auth ----------

function createAuth({ secret, now = () => Date.now(), ttlSeconds = 3600 }) {
  if (!secret) throw new Error('secret is required');

  function issueToken(userId) {
    const iat = Math.floor(now() / 1000);
    return signToken({ sub: userId, iat, exp: iat + ttlSeconds }, secret);
  }

  // Returns { ok: true, claims } or { ok: false, reason }.
  // reason is one of: 'bad_token' | 'expired'. Never includes the token itself.
  function verifyToken(token) {
    const claims = parseToken(token, secret);
    if (!claims || typeof claims.exp !== 'number') return { ok: false, reason: 'bad_token' };
    // exp is in seconds (see issueToken), so compare against the clock in seconds.
    const nowSeconds = Math.floor(now() / 1000);
    if (claims.exp <= nowSeconds) return { ok: false, reason: 'expired' };
    return { ok: true, claims };
  }

  function sessionCookie(token) {
    return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttlSeconds}`;
  }

  function authenticateRequest(req) {
    const token = readCookie(req.headers.cookie, COOKIE_NAME);
    if (!token) return { ok: false, reason: 'no_cookie' };
    return verifyToken(token);
  }

  return { issueToken, verifyToken, sessionCookie, authenticateRequest };
}

module.exports = { createAuth, hashPassword, verifyPassword, readCookie, COOKIE_NAME };
