import { createHash, randomBytes } from 'node:crypto';

/** Reset links are valid for 30 minutes from issuance (server clock). */
export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

// 32 random bytes encoded as base64url is always 43 characters.
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

/** 256 bits from the OS CSPRNG. This is the only copy; it is never stored. */
export function generateResetToken() {
  return randomBytes(32).toString('base64url');
}

/**
 * Only this digest is persisted. A 256-bit random token does not need a
 * slow hash, so SHA-256 is enough; a DB leak alone cannot reproduce a token.
 */
export function hashToken(value) {
  return createHash('sha256').update(String(value), 'utf8').digest('hex');
}

export function isWellFormedToken(value) {
  return typeof value === 'string' && TOKEN_FORMAT.test(value);
}
