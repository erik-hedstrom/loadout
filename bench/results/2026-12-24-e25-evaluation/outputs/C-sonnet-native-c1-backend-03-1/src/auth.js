// SAMPLE: existing sign-in and session logic. Unchanged by this feature.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
export const SESSION_SECONDS = 7 * 24 * 60 * 60;

export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const key = await scryptAsync(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [salt] = stored.split(':');
  const actual = Buffer.from(await hashPassword(password, salt));
  const expected = Buffer.from(stored);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

// Verified against when the email is unknown, so both paths cost the same.
const dummyHash = hashPassword('not-a-real-password');

export const publicUser = (row) => ({
  id: String(row.id),
  email: row.email,
  displayName: row.display_name,
});

export async function signIn(db, email, password) {
  const { rows } = await db.query(
    'SELECT id, email, display_name, password_hash FROM users WHERE email = $1',
    [email],
  );
  const user = rows[0];
  const ok = await verifyPassword(password, user?.password_hash ?? (await dummyHash));
  if (!user || !ok) return null;

  const token = randomBytes(32).toString('hex');
  await db.query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [hashToken(token), user.id, new Date(Date.now() + SESSION_SECONDS * 1000)],
  );
  return { token, user: publicUser(user) };
}

export async function loadSession(db, token) {
  if (!token) return null;
  const { rows } = await db.query(
    `SELECT u.id, u.email, u.display_name
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function signOut(db, token) {
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}
