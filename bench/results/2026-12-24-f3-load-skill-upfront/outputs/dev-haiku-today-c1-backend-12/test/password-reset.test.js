import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createResetService, REQUEST_ACCEPTED } from '../src/reset-service.js';
import { createMemoryResetStore } from '../src/store/memory-store.js';
import { hashPassword, verifyPassword } from '../src/passwords.js';
import { createLogger } from '../src/logger.js';
import { hashToken } from '../src/tokens.js';
import { RESET_TTL_MS } from '../src/config.js';

const BASE = 'https://app.example.com';
const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
const MIN = 60 * 1000;
const EMAIL = 'alice@example.com';
const OLD_PW = 'OldPassword-2026!';
const NEW_PW = 'NewPassword-2026!';
const IP = '203.0.113.7';

function createFakeMailer() {
  const sent = [];
  return {
    sent,
    sendPasswordReset: async (msg) => {
      sent.push(msg);
    },
  };
}

async function setup({ limits } = {}) {
  const clock = { t: T0 };
  const store = createMemoryResetStore();
  const mailer = createFakeMailer();
  const sink = { lines: [], log(line) { this.lines.push(line); } };
  const service = createResetService({
    store,
    mailer,
    logger: createLogger(sink),
    config: { appBaseUrl: BASE },
    now: () => clock.t,
    limits,
  });
  const user = store.addUser({ email: EMAIL, passwordHash: await hashPassword(OLD_PW) });
  return { clock, store, mailer, sink, service, user };
}

const tokenFrom = (resetUrl) => new URL(resetUrl).searchParams.get('token');
const lastToken = (mailer) => tokenFrom(mailer.sent.at(-1).resetUrl);
const requestFor = (ctx, email = EMAIL, ip = IP) => ctx.service.requestReset({ email, ip });

describe('requestReset', () => {
  let ctx;
  beforeEach(async () => {
    ctx = await setup();
  });

  it('returns the same response for known and unknown accounts, and only mails the known one', async () => {
    const known = await requestFor(ctx, EMAIL);
    const unknown = await requestFor(ctx, 'nobody@example.com');
    const malformed = await requestFor(ctx, 'not-an-email');
    assert.deepEqual(known, REQUEST_ACCEPTED);
    assert.deepEqual(unknown, REQUEST_ACCEPTED);
    assert.deepEqual(malformed, REQUEST_ACCEPTED);
    assert.equal(ctx.mailer.sent.length, 1);
    assert.equal(ctx.mailer.sent[0].to, EMAIL);
  });

  it('normalizes the email address before lookup', async () => {
    await requestFor(ctx, '  ALICE@Example.COM ');
    assert.equal(ctx.mailer.sent.length, 1);
  });

  it('builds the link from the configured base URL only', async () => {
    await requestFor(ctx);
    const url = new URL(ctx.mailer.sent[0].resetUrl);
    assert.equal(url.origin, BASE);
    assert.equal(url.pathname, '/reset-password');
    assert.match(url.searchParams.get('token'), /^[A-Za-z0-9_-]{43}$/);
  });

  it('stores only the SHA-256 digest of the token, with a 30-minute expiry', async () => {
    await requestFor(ctx);
    const token = lastToken(ctx.mailer);
    const rows = ctx.store.inspectResetTokens();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].tokenHash, hashToken(token));
    assert.ok(!JSON.stringify(rows).includes(token));
    assert.equal(rows[0].expiresAt - rows[0].createdAt, RESET_TTL_MS);
    assert.equal(RESET_TTL_MS, 30 * MIN);
  });

  it('invalidates older unused links when a new request is made', async () => {
    await requestFor(ctx);
    const first = lastToken(ctx.mailer);
    await requestFor(ctx);
    const second = lastToken(ctx.mailer);

    assert.equal((await ctx.service.completeReset({ token: first, newPassword: NEW_PW, ip: IP })).status, 400);
    assert.equal((await ctx.service.completeReset({ token: second, newPassword: NEW_PW, ip: IP })).status, 200);
  });

  it('limits reset emails per address and silently drops the excess with the same response', async () => {
    ctx = await setup({ limits: { requestPerEmail: { max: 2, windowMs: 60 * MIN } } });
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await requestFor(ctx, EMAIL, `198.51.100.${i}`));
    assert.equal(ctx.mailer.sent.length, 2);
    for (const r of results) assert.deepEqual(r, REQUEST_ACCEPTED);
  });

  it('returns 429 once a single IP exceeds its request limit', async () => {
    ctx = await setup({ limits: { requestPerIp: { max: 1, windowMs: 60 * MIN } } });
    assert.deepEqual(await requestFor(ctx, EMAIL, IP), REQUEST_ACCEPTED);
    const limited = await requestFor(ctx, EMAIL, IP);
    assert.equal(limited.status, 429);
  });
});

describe('completeReset', () => {
  let ctx;
  let token;
  beforeEach(async () => {
    ctx = await setup();
    await requestFor(ctx);
    token = lastToken(ctx.mailer);
  });

  it('valid token: sets the new password (hashed) and returns 200', async () => {
    const res = await ctx.service.completeReset({ token, newPassword: NEW_PW, ip: IP });
    assert.equal(res.status, 200);
    const stored = ctx.store.getUser(ctx.user.id).passwordHash;
    assert.ok(stored.startsWith('scrypt$'));
    assert.ok(!stored.includes(NEW_PW));
    assert.equal(await verifyPassword(NEW_PW, stored), true);
    assert.equal(await verifyPassword(OLD_PW, stored), false);
  });

  it('valid token: still accepted one millisecond before 30 minutes', async () => {
    ctx.clock.t = T0 + RESET_TTL_MS - 1;
    const res = await ctx.service.completeReset({ token, newPassword: NEW_PW, ip: IP });
    assert.equal(res.status, 200);
  });

  it('expired token: rejected exactly at 30 minutes, and the password is unchanged', async () => {
    ctx.clock.t = T0 + RESET_TTL_MS;
    const res = await ctx.service.completeReset({ token, newPassword: NEW_PW, ip: IP });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /invalid or has expired/);
    assert.equal(await verifyPassword(OLD_PW, ctx.store.getUser(ctx.user.id).passwordHash), true);
  });

  it('invalid tokens: malformed, unknown, non-string all get the same 400 response', async () => {
    const unknown = 'A'.repeat(43);
    const cases = ['', 'short', unknown, 12345, null, undefined, { token }];
    const responses = [];
    for (const bad of cases) {
      responses.push(await ctx.service.completeReset({ token: bad, newPassword: NEW_PW, ip: IP }));
    }
    for (const r of responses) {
      assert.equal(r.status, 400);
      assert.deepEqual(r, responses[0]);
    }
    // The real token must still be usable after the invalid attempts.
    assert.equal((await ctx.service.completeReset({ token, newPassword: NEW_PW, ip: IP })).status, 200);
  });

  it('reused token: a second submission fails and does not change the password again', async () => {
    assert.equal((await ctx.service.completeReset({ token, newPassword: NEW_PW, ip: IP })).status, 200);
    const again = await ctx.service.completeReset({ token, newPassword: 'ThirdPassword-2026!', ip: IP });
    assert.equal(again.status, 400);
    assert.equal(await verifyPassword(NEW_PW, ctx.store.getUser(ctx.user.id).passwordHash), true);
  });

  it('weak password: returns 422 without consuming the token, which then still works', async () => {
    const weak = await ctx.service.completeReset({ token, newPassword: 'short', ip: IP });
    assert.equal(weak.status, 422);
    assert.ok(weak.body.errors.length > 0);
    assert.equal(ctx.store.inspectResetTokens()[0].usedAt, null);
    assert.equal((await ctx.service.completeReset({ token, newPassword: NEW_PW, ip: IP })).status, 200);
  });

  it('password equal to the account email is rejected with 422', async () => {
    const res = await ctx.service.completeReset({ token, newPassword: EMAIL, ip: IP });
    assert.equal(res.status, 422);
  });

  it('concurrent submissions: exactly one of ten simultaneous requests succeeds', async () => {
    const attempts = Array.from({ length: 10 }, (_, i) =>
      ctx.service.completeReset({ token, newPassword: `NewPassword-${i}-2026!`, ip: `192.0.2.${i}` }),
    );
    const results = await Promise.all(attempts);

    const winners = results.filter((r) => r.status === 200);
    assert.equal(winners.length, 1);
    assert.equal(results.filter((r) => r.status === 400).length, 9);

    // The stored password must belong to the winning submission, not a mix.
    const winnerIndex = results.indexOf(winners[0]);
    const stored = ctx.store.getUser(ctx.user.id).passwordHash;
    assert.equal(await verifyPassword(`NewPassword-${winnerIndex}-2026!`, stored), true);
    assert.equal(ctx.store.inspectResetTokens()[0].usedAt !== null, true);
  });

  it('success revokes all of the user\'s sessions and leaves other users\' sessions alone', async () => {
    ctx.store.addSession(ctx.user.id);
    ctx.store.addSession(ctx.user.id);
    const otherUser = ctx.store.addUser({ email: 'bob@example.com', passwordHash: 'x' });
    const bobSession = ctx.store.addSession(otherUser.id);

    assert.equal((await ctx.service.completeReset({ token, newPassword: NEW_PW, ip: IP })).status, 200);

    assert.deepEqual(ctx.store.listSessions(ctx.user.id), []);
    const bobSessions = ctx.store.listSessions(otherUser.id);
    assert.equal(bobSessions.length, 1);
    assert.equal(bobSessions[0].id, bobSession);
    const live = ctx.store.inspectResetTokens().filter((t) => t.usedAt === null && t.revokedAt === null);
    assert.equal(live.length, 0);
  });

  it('never writes the token or email address to logs', async () => {
    await ctx.service.completeReset({ token, newPassword: NEW_PW, ip: IP });
    const logs = ctx.sink.lines.join('\n');
    assert.ok(!logs.includes(token));
    assert.ok(!logs.includes(EMAIL));
    assert.ok(!logs.includes(NEW_PW));
    assert.ok(logs.includes('password_reset_completed'));
  });

  it('rate-limits completion attempts per IP', async () => {
    ctx = await setup({ limits: { completePerIp: { max: 2, windowMs: 15 * MIN } } });
    await requestFor(ctx);
    const t = lastToken(ctx.mailer);
    await ctx.service.completeReset({ token: 'B'.repeat(43), newPassword: NEW_PW, ip: IP });
    await ctx.service.completeReset({ token: 'B'.repeat(43), newPassword: NEW_PW, ip: IP });
    const limited = await ctx.service.completeReset({ token: t, newPassword: NEW_PW, ip: IP });
    assert.equal(limited.status, 429);
    assert.equal(await verifyPassword(OLD_PW, ctx.store.getUser(ctx.user.id).passwordHash), true);
  });
});
