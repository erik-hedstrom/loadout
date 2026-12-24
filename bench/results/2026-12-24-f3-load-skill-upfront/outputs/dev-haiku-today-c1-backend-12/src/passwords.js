// SAMPLE password module. Replace the policy and hashing with your existing implementation
// so reset and signup enforce identical rules. Keep the call signatures the reset service uses:
//   validatePassword(password, { email }) -> string[] (empty when valid)
//   hashPassword(password) -> Promise<string>
//   verifyPassword(password, stored) -> Promise<boolean>
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

export const PASSWORD_POLICY = Object.freeze({ minLength: 12, maxLength: 128 });

const SCRYPT = Object.freeze({ N: 2 ** 15, r: 8, p: 1, keylen: 64 });
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

export function validatePassword(password, { email } = {}) {
  if (typeof password !== 'string') return ['Password is required.'];
  const problems = [];
  if (password.length < PASSWORD_POLICY.minLength) {
    problems.push(`Password must be at least ${PASSWORD_POLICY.minLength} characters.`);
  }
  if (password.length > PASSWORD_POLICY.maxLength) {
    problems.push(`Password must be at most ${PASSWORD_POLICY.maxLength} characters.`);
  }
  if (email && password.trim().toLowerCase() === String(email).toLowerCase()) {
    problems.push('Password must not match your email address.');
  }
  return problems;
}

// Format: scrypt$N$r$p$saltBase64$hashBase64
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: SCRYPT_MAXMEM,
  });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT_MAXMEM,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
