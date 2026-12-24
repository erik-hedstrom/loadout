import { normalizeEmail } from './auth.js';
import { withImmediateTransaction } from './db.js';
import { buildPasswordResetEmail } from './email.js';
import { log as defaultLog } from './logger.js';
import { consumeRateLimit } from './rateLimit.js';
import { checkPasswordPolicy, hashPassword } from './password.js';
import { generateResetToken, hashToken, isWellFormedToken, RESET_TOKEN_TTL_MS } from './tokens.js';

const MINUTE = 60_000;
const RESET_PATH = '/reset-password';

export const LIMITS = Object.freeze({
  requestPerIp: { limit: 10, windowMs: 15 * MINUTE },
  requestPerEmail: { limit: 3, windowMs: 60 * MINUTE },
  completePerIp: { limit: 20, windowMs: 15 * MINUTE },
});

// Same bytes for known, unknown, malformed, and rate-limited-by-email requests.
export const REQUEST_ACCEPTED_RESPONSE = Object.freeze({
  status: 202,
  body: Object.freeze({
    message: 'If an account exists for that email address, a password reset link has been sent.',
  }),
});

// One response for missing, malformed, expired, used, and superseded tokens.
export const INVALID_TOKEN_RESPONSE = Object.freeze({
  status: 400,
  body: Object.freeze({
    error: 'invalid_or_expired_token',
    message: 'This reset link is invalid, has expired, or has already been used. Request a new one.',
  }),
});

function rateLimitedResponse(retryAfterMs) {
  return {
    status: 429,
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    body: { error: 'rate_limited' },
  };
}

/**
 * @param {object} deps
 * @param {import('node:sqlite').DatabaseSync} deps.db
 * @param {{send(message: object): Promise<void>}} deps.sender
 * @param {string} deps.appBaseUrl  trusted origin, e.g. https://app.example.com
 * @param {string} deps.emailFrom
 * @param {() => number} [deps.now]  epoch ms; injectable for tests
 * @param {(event: string, fields?: object) => void} [deps.log]
 */
export function createResetService({ db, sender, appBaseUrl, emailFrom, now = Date.now, log = defaultLog }) {
  const inFlight = new Set();
  const clientKey = (ip) => hashToken(ip || 'unknown');

  function dispatch(message, userId) {
    // Sending runs in the background so response timing does not depend on
    // whether the account exists.
    const p = Promise.resolve()
      .then(() => sender.send(message))
      .then(() => log('reset_email_sent', { userId }))
      .catch(() => log('reset_email_failed', { userId })) // no error text: it may contain the address
      .finally(() => inFlight.delete(p));
    inFlight.add(p);
  }

  async function requestPasswordReset({ email, ip }) {
    const ipCheck = consumeRateLimit(db, `reset-request-ip:${clientKey(ip)}`, {
      ...LIMITS.requestPerIp,
      now: now(),
    });
    if (!ipCheck.allowed) {
      log('reset_request_rate_limited', { scope: 'ip' });
      return rateLimitedResponse(ipCheck.retryAfterMs);
    }

    const normalized = normalizeEmail(email);
    if (!normalized) return REQUEST_ACCEPTED_RESPONSE;

    // Counted whether or not the account exists, so this limit cannot reveal existence.
    const emailCheck = consumeRateLimit(db, `reset-request-email:${hashToken(normalized)}`, {
      ...LIMITS.requestPerEmail,
      now: now(),
    });
    if (!emailCheck.allowed) {
      log('reset_request_rate_limited', { scope: 'email' });
      return REQUEST_ACCEPTED_RESPONSE;
    }

    const user = db.prepare('SELECT id, email FROM users WHERE email = ?').get(normalized);
    if (!user) {
      log('reset_request_unknown_account');
      return REQUEST_ACCEPTED_RESPONSE;
    }

    const token = generateResetToken();
    const issuedAt = now();
    withImmediateTransaction(db, () => {
      // Newest link wins: older unused links for this user stop working.
      db.prepare('UPDATE password_reset_tokens SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL')
        .run(issuedAt, user.id);
      db.prepare(
        'INSERT INTO password_reset_tokens (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      ).run(hashToken(token), user.id, issuedAt, issuedAt + RESET_TOKEN_TTL_MS);
    });

    // Built from the configured origin only, never from request headers.
    const resetUrl = new URL(RESET_PATH, appBaseUrl);
    resetUrl.searchParams.set('token', token);
    dispatch(buildPasswordResetEmail({ from: emailFrom, to: user.email, resetUrl: resetUrl.href }), user.id);

    return REQUEST_ACCEPTED_RESPONSE;
  }

  async function completePasswordReset({ token, newPassword, ip }) {
    const ipCheck = consumeRateLimit(db, `reset-complete-ip:${clientKey(ip)}`, {
      ...LIMITS.completePerIp,
      now: now(),
    });
    if (!ipCheck.allowed) return rateLimitedResponse(ipCheck.retryAfterMs);

    if (!isWellFormedToken(token)) return INVALID_TOKEN_RESPONSE;

    const tokenHash = hashToken(token);
    // Read-only pre-check. The atomic claim below is what enforces single use.
    const row = db
      .prepare(`
        SELECT t.user_id, t.expires_at, t.consumed_at, u.email
        FROM password_reset_tokens t JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = ?`)
      .get(tokenHash);
    if (!row || row.consumed_at != null || row.expires_at <= now()) return INVALID_TOKEN_RESPONSE;

    // Checked before the token is claimed, so a weak password does not burn the link.
    const problems = checkPasswordPolicy(newPassword, { email: row.email });
    if (problems.length > 0) return { status: 422, body: { error: 'weak_password', problems } };

    const passwordHash = await hashPassword(newPassword);

    // Atomic section: the token claim, password update, link invalidation and
    // session revocation commit together or not at all. Two concurrent
    // submissions cannot both pass the claim, because the conditional UPDATE
    // matches the row only while it is unconsumed.
    const claimed = withImmediateTransaction(db, () => {
      const t = now();
      const claim = db
        .prepare(`UPDATE password_reset_tokens SET consumed_at = ?
                  WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > ?`)
        .run(t, tokenHash, t);
      if (claim.changes !== 1) return false;

      db.prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?')
        .run(passwordHash, t, row.user_id);
      // Completing a reset invalidates every other outstanding link for the user.
      db.prepare('UPDATE password_reset_tokens SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL')
        .run(t, row.user_id);
      // A password change signs out every existing session.
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
        .run(t, row.user_id);
      return true;
    });
    if (!claimed) return INVALID_TOKEN_RESPONSE;

    log('password_reset_completed', { userId: row.user_id });
    return { status: 200, body: { message: 'Your password has been reset. Sign in with your new password.' } };
  }

  return {
    requestPasswordReset,
    completePasswordReset,
    /** Waits for background email sends. Tests use this; the server does not need it. */
    flush: () => Promise.allSettled([...inFlight]),
  };
}

/** Deletes reset rows that expired more than a day ago. Run from a scheduled job. */
export function pruneExpiredResetTokens(db, nowMs) {
  return db
    .prepare('DELETE FROM password_reset_tokens WHERE expires_at < ?')
    .run(nowMs - 24 * 60 * MINUTE).changes;
}
