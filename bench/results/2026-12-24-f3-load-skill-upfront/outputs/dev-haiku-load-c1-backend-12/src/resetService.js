import { generateToken, hashToken, isWellFormedToken, keyedDigest } from './tokens.js';
import { validatePassword, hashPassword } from './passwords.js';
import { RESET_TOKEN_TTL_MS } from './config.js';

// Same text, same status, whether or not the account exists.
export const REQUEST_ACCEPTED_MESSAGE =
  'If an account exists for that email address, a password reset link has been sent.';
export const RESET_SUCCESS_MESSAGE = 'Your password has been reset. Please sign in with your new password.';

// A new request within this window does not issue another link. It is still reported as accepted.
export const REQUEST_COOLDOWN_MS = 60 * 1000;

// Policy decisions (explicit here and in the README):
//  - Only the most recently issued link is valid: a new request invalidates older unused links.
//  - A successful reset invalidates every other outstanding link for that user.
//  - A successful reset revokes all of the user's sessions.
//  - Every rejected token gets the same public error. The internal reason is for logs only.

export function normalizeEmail(input) {
  if (typeof input !== 'string') return null;
  const email = input.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function createResetService({
  store,
  mailer,
  config,
  logger,
  limiters = {},
  now = () => new Date(),
  makeToken = generateToken,
}) {
  const secret = config.resetTokenSecret;
  const ttlMs = config.resetTokenTtlMs ?? RESET_TOKEN_TTL_MS;
  const inFlight = new Set();

  // Built only from the configured origin. The Host header and request input are never used.
  function buildResetLink(token) {
    const url = new URL('/reset-password', config.appOrigin);
    url.searchParams.set('token', token);
    return url.toString();
  }

  // Email is sent in the background. Awaiting SMTP would make known accounts respond more
  // slowly than unknown ones, which discloses whether the account exists.
  function deliverInBackground(userId, send) {
    const p = send()
      .catch((err) => {
        logger.error('password_reset.email_failed', { userId, errorName: err.name });
      })
      .finally(() => inFlight.delete(p));
    inFlight.add(p);
  }

  async function requestPasswordReset({ email, ip }) {
    if (limiters.requestByIp && !limiters.requestByIp.take(ip ?? 'unknown')) {
      logger.warn('password_reset.request_rate_limited', { scope: 'ip' });
      return { accepted: false, reason: 'rate_limited' };
    }

    const normalized = normalizeEmail(email);
    if (!normalized) return { accepted: true };

    if (limiters.requestByAccount && !limiters.requestByAccount.take(keyedDigest(secret, 'reset-account', normalized))) {
      logger.warn('password_reset.request_rate_limited', { scope: 'account' });
      return { accepted: true };
    }

    try {
      const user = await store.findUserByEmail(normalized);
      if (user && !user.disabled) {
        const issued = await store.transaction(async (tx) => {
          const t = now();
          const latest = await tx.latestResetTokenCreatedAt(user.id);
          if (latest && t - latest < REQUEST_COOLDOWN_MS) {
            return null;
          }
          await tx.invalidateUnusedResetTokens(user.id, t);
          const token = makeToken();
          await tx.insertResetToken({
            userId: user.id,
            tokenHash: hashToken(token, secret),
            createdAt: t,
            expiresAt: new Date(t.getTime() + ttlMs),
          });
          return token;
        });

        if (issued) {
          const link = buildResetLink(issued);
          const expiresMinutes = Math.round(ttlMs / 60000);
          deliverInBackground(user.id, () =>
            mailer.sendPasswordReset({ to: normalized, link, expiresMinutes }),
          );
          logger.info('password_reset.link_issued', { userId: user.id });
        }
      }
    } catch (err) {
      logger.error('password_reset.request_failed', { errorName: err.name });
    }

    return { accepted: true };
  }

  async function completePasswordReset({ token, newPassword, ip }) {
    if (limiters.completeByIp && !limiters.completeByIp.take(ip ?? 'unknown')) {
      logger.warn('password_reset.complete_rate_limited', { scope: 'ip' });
      return { ok: false, reason: 'rate_limited' };
    }

    if (!isWellFormedToken(token)) {
      logger.warn('password_reset.token_rejected', { reason: 'malformed' });
      return { ok: false, reason: 'invalid' };
    }

    // Password rules run before the token is consumed, so a weak password does not burn the link.
    const check = validatePassword(newPassword);
    if (!check.ok) {
      return { ok: false, reason: 'weak_password', errors: check.errors };
    }

    // Hash outside the transaction so the database lock is not held during scrypt.
    const passwordHash = await hashPassword(newPassword);
    const tokenHash = hashToken(token, secret);
    const t = now();

    const outcome = await store.transaction(async (tx) => {
      // Claim (check and mark used) in one atomic statement.
      const userId = await tx.consumeResetToken(tokenHash, t);
      if (!userId) {
        const existing = await tx.findResetToken(tokenHash);
        return { ok: false, reason: classifyRejection(existing, t) };
      }
      // Same transaction: if any step fails, the claim is rolled back and the link still works.
      await tx.setPasswordHash(userId, passwordHash, t);
      await tx.revokeAllSessions(userId, t);
      await tx.invalidateUnusedResetTokens(userId, t);
      return { ok: true, userId };
    });

    if (outcome.ok) {
      logger.info('password_reset.completed', { userId: outcome.userId });
      return { ok: true };
    }
    logger.warn('password_reset.token_rejected', { reason: outcome.reason });
    return { ok: false, reason: outcome.reason };
  }

  async function drain() {
    await Promise.all([...inFlight]);
  }

  return { requestPasswordReset, completePasswordReset, drain };
}

function classifyRejection(record, t) {
  if (!record) return 'invalid';
  if (record.consumedAt) return 'reused';
  if (record.invalidatedAt) return 'superseded';
  if (record.expiresAt <= t) return 'expired';
  return 'invalid';
}
