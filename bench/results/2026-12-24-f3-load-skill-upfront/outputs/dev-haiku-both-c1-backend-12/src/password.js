// STAND-IN for the application's existing password module. Replace with the
// real policy and hashing code if it exists; keep the exported names.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);

// N=2^14 uses ~16 MiB, within Node's default scrypt memory limit.
const COST = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 64;
const MAX_MEM = 64 * 1024 * 1024;

const COMMON_PASSWORDS = new Set([
  'password1234',
  'letmein12345',
  'qwertyuiop12',
  'iloveyou1234',
  'changeme1234',
]);

/** Returns a list of problem codes. An empty list means the password is acceptable. */
export function checkPasswordPolicy(password, { email } = {}) {
  if (typeof password !== 'string') return ['invalid_type'];
  const problems = [];
  const length = [...password].length; // code points, not UTF-16 units
  if (length < 12) problems.push('too_short');
  if (length > 128) problems.push('too_long'); // also caps scrypt input size
  if (COMMON_PASSWORDS.has(password.toLowerCase())) problems.push('too_common');
  if (email && password.toLowerCase().includes(email.toLowerCase())) problems.push('contains_email');
  return problems;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH, { ...COST, maxmem: MAX_MEM });
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAX_MEM,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
