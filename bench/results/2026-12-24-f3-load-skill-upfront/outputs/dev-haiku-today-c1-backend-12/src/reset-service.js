import { generateToken, hashToken, isWellFormedToken } from './tokens.js';
import { hashPassword, validatePassword } from './passwords.js';
import { createRateLimiter } from './rate-limit.js';
import { buildResetUrl, RESET_TTL_MS } from './config.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const DEFAULT_LIMITS = {
  requestPerEmail: { max: 5, windowMs: HOUR },
  requestPerIp: { max: 20, windowMs: HOUR },
  completePerIp: { max: 10, windowMs: 15 * MINUTE },
};

// Identical for every well-formed request, whether or not the account exists or the email is limited.
export const REQUEST_ACCEPTED = Object.freeze({
  status: 202,
  body: Object.freeze({
    message: 'If an account exists for that email, a password reset link has been sent.',
  }),
});

const RATE_LIMITED = Object.freeze({
  status: 429,
  body: Object.freeze({ error: 'Too many requests. Please try again later.' }),
});

// One message for unknown, malformed, expired, used, and superseded tokens, so the response
// does not reveal which case applied.
const LINK_INVALID = Object.freeze({
  status: 400,
  body: Object.freeze({ error: 'This reset link is invalid or has expired. Request a new one.' }),
});

export function normalizeEmail(input) {
  if (typeof input !== 'string') return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function createResetService({
  store,
  mailer,
  logger,
  config,
  now = () => Date.now(),
  generateTokenFn = generateToken,
  limits = {},
}) {
  const cfg = { ...DEFAULT_LIMITS, ...limits };
  const requestPerEmail = createRateLimiter({ ...cfg.requestPerEmail, now });
  const requestPerIp = createRateLimiter({ ...cfg.requestPerIp, now });
  const completePerIp = createRateLimiter({ ...cfg.completePerIp, now });
  const ipKey = (ip) => String(ip ?? 'unknown');

  // POST /password-reset/request
  async function requestReset({ email, ip }) {
    if (!requestPerIp.consume(ipKey(ip))) return RATE_LIMITED;

    const normalized = normalizeEmail(email);
    if (!normalized) return REQUEST_ACCEPTED;

    // Key by digest so plaintext addresses are not held in limiter state.
    if (!requestPerEmail.consume(hashToken(normalized))) return REQUEST_ACCEPTED;

    const user = await store.findUserByEmail(normalized);
    if (!user) {
      logger.info('password_reset_requested', { accountFound: false });
      return REQUEST_ACCEPTED;
    }

    const token = generateTokenFn();
    const createdAt = now();
    await store.replaceResetToken({
      userId: user.id,
      tokenHash: hashToken(token),
      createdAt,
      expiresAt: createdAt + RESET_TTL_MS,
    });

    const resetUrl = buildResetUrl(config.appBaseUrl, token);
    // Not awaited, so mail latency does not change response timing and send errors cannot change the response.
    (async () => {
      await mailer.sendPasswordReset({ to: user.email, resetUrl });
    })().catch((err) => {
      logger.error('password_reset_email_failed', { userId: user.id, errorName: err?.name ?? 'Error' });
    });

    logger.info('password_reset_requested', { accountFound: true, userId: user.id });
    return REQUEST_ACCEPTED;
  }

  // POST /password-reset/complete
  async function completeReset({ token, newPassword, ip }) {
    if (!completePerIp.consume(ipKey(ip))) return RATE_LIMITED;
    if (!isWellFormedToken(token)) return LINK_INVALID;

    const tokenHash = hashToken(token);

    // Read-only check. It lets us apply the password policy, which may depend on the account email,
    // without consuming the link when the password is rejected.
    const pending = await store.peekResetToken({ tokenHash, at: now() });
    if (!pending) return LINK_INVALID;

    const problems = validatePassword(newPassword, { email: pending.email });
    if (problems.length > 0) return { status: 422, body: { errors: problems } };

    const passwordHash = await hashPassword(newPassword);

    // Authoritative: consume + password update + session revocation in one atomic step.
    const done = await store.completeReset({ tokenHash, passwordHash, at: now() });
    if (!done) return LINK_INVALID; // used, expired, or lost a race to a concurrent submission

    logger.info('password_reset_completed', { userId: done.userId });
    return { status: 200, body: { message: 'Your password has been updated. Please sign in again.' } };
  }

  return { requestReset, completeReset };
}
