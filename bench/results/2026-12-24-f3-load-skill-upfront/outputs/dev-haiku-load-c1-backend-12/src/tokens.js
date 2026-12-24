import { createHmac, randomBytes } from 'node:crypto';

// 32 random bytes = 256 bits, base64url without padding = 43 characters.
const TOKEN_BYTES = 32;
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

export function generateToken() {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

// Cheap format check run before any database work.
export function isWellFormedToken(value) {
  return typeof value === 'string' && TOKEN_FORMAT.test(value);
}

// Keyed hash (HMAC-SHA256). Only this digest is stored. Without RESET_TOKEN_SECRET,
// a database leak does not let an attacker turn stored digests into usable links.
export function keyedDigest(secret, purpose, value) {
  return createHmac('sha256', secret).update(`${purpose}\0${value}`, 'utf8').digest('hex');
}

export function hashToken(token, secret) {
  return keyedDigest(secret, 'password-reset-token', token);
}
