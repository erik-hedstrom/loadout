import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createResetService, normalizeEmail, REQUEST_COOLDOWN_MS } from '../src/resetService.js';
import { createResetMailer } from '../src/mailer.js';
import { createLogger } from '../src/logger.js';
import { createMemoryStore } from '../src/store/memory.js';
import { createFixedWindowLimiter } from '../src/rateLimit.js';
import { generateToken, hashToken, isWellFormedToken } from '../src/tokens.js';
import { verifyPassword } from '../src/passwords.js';
import { loadConfig } from '../src/config.js';
import { setup, requestToken, SECRET, OLD_PW, NEW_PW, TTL_MS, IP } from './helpers.js';

const MIN = 60 * 1000;

test('known and unknown emails get identical responses; only the known account is emailed', async () => {
  const ctx = await setup();
  const known = await ctx.service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  const unknown = await ctx.service.requestPasswordReset({ email: 'nobody@example.com', ip: IP });
  const malformed = await ctx.service.requestPasswordReset({ email: 'not-an-email', ip: IP });
  await ctx.service.drain();

  assert.deepEqual(known, { accepted: true });
  assert.deepEqual(unknown, known);
  assert.deepEqual(malformed, known);
  assert.equal(ctx.transport.sent.length, 1);
  assert.equal(ctx.transport.sent[0].to, 'alice@example.com');
});

test('email normalisation trims and lowercases input before lookup', () => {
  assert.equal(normalizeEmail('  Alice@Example.COM '), 'alice@example.com');
  assert.equal(normalizeEmail('no spaces@example.com'), null);
  assert.equal(normalizeEmail(42), null);
});

test('links are built from the configured origin only', async () => {
  const ctx = await setup();
  await ctx.service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  await ctx.service.drain();
  const link = ctx.transport.sent[0].text.match(/https?:\/\/\S+/)[0];
  assert.ok(link.startsWith('https://app.example.com/reset-password?token='), link);
});

test('a request inside the cooldown issues no second link and still reports accepted', async () => {
  const ctx = await setup();
  await requestToken(ctx);
  ctx.advance(REQUEST_COOLDOWN_MS - 1000);
  const res = await ctx.service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  await ctx.service.drain();
  assert.deepEqual(res, { accepted: true });
  assert.equal(ctx.transport.sent.length, 1);
});

test('a newer link invalidates older unused links', async () => {
  const ctx = await setup();
  const first = await requestToken(ctx);
  ctx.advance(REQUEST_COOLDOWN_MS + 1000);
  const second = await requestToken(ctx);

  assert.deepEqual(await ctx.service.completePasswordReset({ token: first, newPassword: NEW_PW }), {
    ok: false,
    reason: 'superseded',
  });
  assert.deepEqual(await ctx.service.completePasswordReset({ token: second, newPassword: NEW_PW }), { ok: true });
});

test('valid link: password changes, new password verifies, old one does not', async () => {
  const ctx = await setup();
  const token = await requestToken(ctx);
  const result = await ctx.service.completePasswordReset({ token, newPassword: NEW_PW, ip: IP });
  assert.deepEqual(result, { ok: true });

  const stored = (await ctx.store.getUser(ctx.user.id)).passwordHash;
  assert.equal(await verifyPassword(NEW_PW, stored), true);
  assert.equal(await verifyPassword(OLD_PW, stored), false);
});

test('link is valid at 29:59 and expired at exactly 30:00', async () => {
  const early = await setup();
  const tokenEarly = await requestToken(early);
  early.advance(TTL_MS - 1000);
  assert.deepEqual(await early.service.completePasswordReset({ token: tokenEarly, newPassword: NEW_PW }), { ok: true });

  const late = await setup();
  const tokenLate = await requestToken(late);
  late.advance(TTL_MS);
  assert.deepEqual(await late.service.completePasswordReset({ token: tokenLate, newPassword: NEW_PW }), {
    ok: false,
    reason: 'expired',
  });
  const stored = (await late.store.getUser(late.user.id)).passwordHash;
  assert.equal(await verifyPassword(OLD_PW, stored), true, 'expired attempt must not change the password');
});

test('a link cannot be used twice; the second use is rejected as reused', async () => {
  const ctx = await setup();
  const token = await requestToken(ctx);
  assert.deepEqual(await ctx.service.completePasswordReset({ token, newPassword: NEW_PW }), { ok: true });
  assert.deepEqual(await ctx.service.completePasswordReset({ token, newPassword: 'another-passphrase-2027' }), {
    ok: false,
    reason: 'reused',
  });
  const stored = (await ctx.store.getUser(ctx.user.id)).passwordHash;
  assert.equal(await verifyPassword(NEW_PW, stored), true, 'the reused attempt must not overwrite the password');
});

test('invalid tokens are rejected: malformed, unknown, and issued under another secret', async () => {
  const ctx = await setup();

  assert.deepEqual(await ctx.service.completePasswordReset({ token: 'abc', newPassword: NEW_PW }), {
    ok: false,
    reason: 'invalid',
  });
  assert.deepEqual(await ctx.service.completePasswordReset({ token: undefined, newPassword: NEW_PW }), {
    ok: false,
    reason: 'invalid',
  });
  assert.deepEqual(await ctx.service.completePasswordReset({ token: generateToken(), newPassword: NEW_PW }), {
    ok: false,
    reason: 'invalid',
  });

  // A well-formed token whose hash was made with a different secret must not work.
  const foreign = generateToken();
  await ctx.store.transaction((tx) =>
    tx.insertResetToken({
      userId: ctx.user.id,
      tokenHash: hashToken(foreign, 'a-different-secret-that-is-also-long-enough'),
      createdAt: ctx.clock.t,
      expiresAt: new Date(ctx.clock.t.getTime() + TTL_MS),
    }),
  );
  assert.deepEqual(await ctx.service.completePasswordReset({ token: foreign, newPassword: NEW_PW }), {
    ok: false,
    reason: 'invalid',
  });
});

test('a weak password is rejected without consuming the link', async () => {
  const ctx = await setup();
  const token = await requestToken(ctx);
  const weak = await ctx.service.completePasswordReset({ token, newPassword: 'short' });
  assert.equal(weak.ok, false);
  assert.equal(weak.reason, 'weak_password');
  assert.ok(weak.errors.length > 0);

  assert.deepEqual(await ctx.service.completePasswordReset({ token, newPassword: NEW_PW }), { ok: true });
});

test('a non-string password is treated as weak and does not consume the link', async () => {
  const ctx = await setup();
  const token = await requestToken(ctx);
  const res = await ctx.service.completePasswordReset({ token, newPassword: 12345678901234 });
  assert.equal(res.reason, 'weak_password');
  assert.deepEqual(await ctx.service.completePasswordReset({ token, newPassword: NEW_PW }), { ok: true });
});

test('concurrent submissions with one token: exactly one succeeds', async () => {
  const ctx = await setup();
  const token = await requestToken(ctx);
  const passwords = [1, 2, 3, 4, 5].map((i) => `concurrent-passphrase-number-${i}`);

  const results = await Promise.all(
    passwords.map((newPassword) => ctx.service.completePasswordReset({ token, newPassword })),
  );

  const winners = results.filter((r) => r.ok);
  assert.equal(winners.length, 1, `expected exactly one success, got ${JSON.stringify(results)}`);
  assert.deepEqual(
    results.filter((r) => !r.ok).map((r) => r.reason),
    ['reused', 'reused', 'reused', 'reused'],
  );

  const winnerIndex = results.findIndex((r) => r.ok);
  const stored = (await ctx.store.getUser(ctx.user.id)).passwordHash;
  assert.equal(await verifyPassword(passwords[winnerIndex], stored), true);
});

test('a failed password update rolls back the token claim, so the link still works', async () => {
  const ctx = await setup();
  const token = await requestToken(ctx);

  // Wrap the store so the password write throws inside the same transaction.
  const failingStore = {
    ...ctx.store,
    transaction: (fn) =>
      ctx.store.transaction((tx) =>
        fn({
          ...tx,
          setPasswordHash: async () => {
            throw new Error('simulated database failure');
          },
        }),
      ),
  };
  const failingService = createResetService({
    store: failingStore,
    mailer: createResetMailer({ transport: ctx.transport, from: 'no-reply@example.com' }),
    config: ctx.config,
    logger: createLogger(() => {}),
    now: () => new Date(ctx.clock.t),
  });
  await assert.rejects(failingService.completePasswordReset({ token, newPassword: NEW_PW }), /simulated/);

  assert.deepEqual(await ctx.service.completePasswordReset({ token, newPassword: NEW_PW }), { ok: true });
});

test('a successful reset revokes all existing sessions', async () => {
  const ctx = await setup();
  await ctx.store.addSession(ctx.user.id);
  await ctx.store.addSession(ctx.user.id);
  assert.equal((await ctx.store.listActiveSessions(ctx.user.id)).length, 2);

  const token = await requestToken(ctx);
  await ctx.service.completePasswordReset({ token, newPassword: NEW_PW });
  assert.equal((await ctx.store.listActiveSessions(ctx.user.id)).length, 0);
});

test('tokens are stored only as keyed hashes, never in plaintext', async () => {
  const ctx = await setup();
  const token = await requestToken(ctx);
  const snapshot = JSON.stringify(ctx.store.snapshot());

  assert.equal(snapshot.includes(token), false, 'plaintext token found in stored state');
  assert.ok(snapshot.includes(hashToken(token, SECRET)), 'expected the keyed hash to be stored');
});

test('tokens, passwords, and email addresses never appear in logs', async () => {
  const ctx = await setup();
  const token = await requestToken(ctx);
  await ctx.service.completePasswordReset({ token, newPassword: NEW_PW });
  await ctx.service.completePasswordReset({ token, newPassword: NEW_PW }); // reused attempt

  const logs = ctx.logLines.join('\n');
  assert.ok(logs.includes('password_reset.completed'), 'expected success to be logged');
  assert.ok(logs.includes('password_reset.token_rejected'), 'expected rejection to be logged');
  assert.equal(logs.includes(token), false, 'token leaked into logs');
  assert.equal(logs.includes(NEW_PW), false, 'password leaked into logs');
  assert.equal(logs.includes(OLD_PW), false, 'password leaked into logs');
  assert.equal(logs.includes('alice@example.com'), false, 'email leaked into logs');
  assert.equal(logs.includes('https://'), false, 'link leaked into logs');
});

test('generated tokens are 256-bit base64url and unique', () => {
  const a = generateToken();
  const b = generateToken();
  assert.equal(a.length, 43);
  assert.ok(isWellFormedToken(a));
  assert.notEqual(a, b);
});

test('IP rate limit on requests returns 429-style result and sends nothing', async () => {
  const ctx = await setup({ limiters: { requestByIp: createFixedWindowLimiter({ windowMs: 15 * MIN, max: 2 }) } });
  const r1 = await ctx.service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  ctx.advance(REQUEST_COOLDOWN_MS + 1000);
  const r2 = await ctx.service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  ctx.advance(REQUEST_COOLDOWN_MS + 1000);
  const r3 = await ctx.service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  await ctx.service.drain();

  assert.deepEqual(r1, { accepted: true });
  assert.deepEqual(r2, { accepted: true });
  assert.deepEqual(r3, { accepted: false, reason: 'rate_limited' });
  assert.equal(ctx.transport.sent.length, 2);
});

test('per-account rate limit silently drops extra requests with the same response', async () => {
  const ctx = await setup({
    limiters: { requestByAccount: createFixedWindowLimiter({ windowMs: 15 * MIN, max: 1 }) },
  });
  const r1 = await ctx.service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  ctx.advance(REQUEST_COOLDOWN_MS + 1000);
  const r2 = await ctx.service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  await ctx.service.drain();

  assert.deepEqual(r1, r2);
  assert.equal(ctx.transport.sent.length, 1);
});

test('a failing mail transport is logged without the token and does not change the response', async () => {
  const ctx = await setup();
  const brokenMailer = { sendPasswordReset: async () => { throw Object.assign(new Error('smtp down'), { name: 'SMTPError' }); } };
  const service = createResetService({
    store: ctx.store,
    mailer: brokenMailer,
    config: ctx.config,
    logger: createLogger((line) => ctx.logLines.push(line)),
    now: () => new Date(ctx.clock.t),
  });
  const res = await service.requestPasswordReset({ email: 'alice@example.com', ip: IP });
  await service.drain();
  assert.deepEqual(res, { accepted: true });
  assert.ok(ctx.logLines.some((l) => l.includes('password_reset.email_failed') && l.includes('SMTPError')));
});

test('loadConfig rejects insecure or incomplete settings and normalises the origin', () => {
  const good = {
    APP_BASE_URL: 'https://app.example.com/some/path?x=1',
    RESET_TOKEN_SECRET: SECRET,
    MAIL_FROM: 'no-reply@example.com',
  };
  assert.equal(loadConfig(good).appOrigin, 'https://app.example.com');
  assert.equal(loadConfig(good).resetTokenTtlMs, 30 * MIN);
  assert.equal(loadConfig({ ...good, APP_BASE_URL: 'http://localhost:3000' }).appOrigin, 'http://localhost:3000');

  assert.throws(() => loadConfig({ ...good, APP_BASE_URL: 'http://app.example.com' }), /https/);
  assert.throws(() => loadConfig({ ...good, APP_BASE_URL: 'not a url' }), /absolute URL/);
  assert.throws(() => loadConfig({ ...good, APP_BASE_URL: 'https://user:pw@app.example.com' }), /credentials/);
  assert.throws(() => loadConfig({ ...good, RESET_TOKEN_SECRET: 'short' }), /32 bytes/);
  assert.throws(() => loadConfig({ ...good, APP_BASE_URL: undefined }), /APP_BASE_URL is required/);
});
