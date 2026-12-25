// SAMPLE "existing" sign-in and session code.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
export const SESSION_SECONDS = 60 * 60 * 24 * 7;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex'));
}

// Used for unknown emails so both failure paths cost about the same.
const dummyHash = hashPassword('not-a-real-password');

// Allowlist of user fields that may leave the server.
const publicUser = (row) => ({ id: row.id, email: row.email, displayName: row.display_name });

export async function signIn(pool, email, password) {
  const { rows } = await pool.query(
    'SELECT id, email, display_name, password_hash FROM users WHERE email = $1',
    [email.toLowerCase()],
  );
  const row = rows[0];
  const valid = await verifyPassword(password, row?.password_hash ?? (await dummyHash));
  if (!row || !valid) return null;

  const token = randomBytes(32).toString('hex');
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [sha256(token), row.id, SESSION_SECONDS],
  );
  return { token, user: publicUser(row) };
}

export async function loadSession(pool, token) {
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT u.id, u.email, u.display_name
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function signOut(pool, token) {
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}
