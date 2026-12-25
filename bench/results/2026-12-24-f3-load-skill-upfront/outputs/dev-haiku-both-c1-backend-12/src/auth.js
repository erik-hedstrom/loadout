// STAND-IN for the application's existing account and session code.
import { randomBytes } from 'node:crypto';
import { hashPassword, verifyPassword } from './password.js';

export function normalizeEmail(input) {
  if (typeof input !== 'string') return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export async function createUser(db, email, password) {
  const normalized = normalizeEmail(email);
  if (!normalized) throw new Error('invalid email');
  const hash = await hashPassword(password);
  const result = db
    .prepare('INSERT INTO users (email, password_hash, password_changed_at) VALUES (?, ?, ?)')
    .run(normalized, hash, Date.now());
  return Number(result.lastInsertRowid);
}

let dummyHashPromise;
// Verify against a dummy hash for unknown accounts so timing does not reveal existence.
function getDummyHash() {
  dummyHashPromise ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyHashPromise;
}

/** Returns the user id when the credentials match, otherwise null. */
export async function authenticate(db, email, password) {
  const normalized = normalizeEmail(email);
  const row = normalized
    ? db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(normalized)
    : undefined;
  const stored = row ? row.password_hash : await getDummyHash();
  const ok = await verifyPassword(password, stored);
  return row && ok ? row.id : null;
}

export function createSession(db, userId, now = Date.now()) {
  const id = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, now);
  return id;
}

export function isSessionActive(db, sessionId) {
  const row = db.prepare('SELECT revoked_at FROM sessions WHERE id = ?').get(sessionId);
  return row !== undefined && row.revoked_at === null;
}
