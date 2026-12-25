import { createHash, randomBytes } from 'node:crypto';

// 32 random bytes = 256 bits from the OS CSPRNG, encoded as 43 URL-safe characters.
export const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateToken() {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

// Only this digest is persisted. A 256-bit random token cannot be recovered from SHA-256,
// so a plain digest is sufficient; no pepper is needed.
export function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function isWellFormedToken(value) {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}
