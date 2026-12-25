import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { authenticate, createSession, createUser, isSessionActive } from '../src/auth.js';
import { parseAppBaseUrl } from '../src/config.js';
import { pruneExpiredResetTokens, INVALID_TOKEN_RESPONSE, LIMITS } from '../src/resetService.js';
import { hashToken } from '../src/tokens.js';
import { IP, MINUTE, NEW_PW, OLD_PW, setup, tokenFrom } from './helpers.js';

const RACER = new URL('./reset-race-worker.js', import.meta.url);

async function requestFor(h, email, ip = IP) {
  const res = await h.service.requestPasswordReset({ email, ip });
  await h.service.flush();
  return res;
}

// ---- valid ----------------------------------------------------------------

test('valid token: changes password, consumes token, revokes sessions', async () => {
  const h = setup();
  try {
    const userId = await createUser(h.db, 'Ada@Example.test', OLD_PW);
    const sessionId = createSession(h.db, userId, h.clock.t);

    const req = await requestFor(h, 'ada@example.test');
    assert.equal(req.status, 202);
    const token = tokenFrom(h.sender);

    const res = await h.service.completePasswordReset({ token, newPassword: NEW_PW, ip: IP });
    assert.equal(res.status, 200);
    assert.equal(await authenticate(h.db, 'ada@example.test', NEW_PW), userId);
    assert.equal(await authenticate(h.db, 'ada@example.test', OLD_PW), null);
    assert.equal(isSessionActive(h.db, sessionId), false);
  } finally {
    h.close();
  }
});

test('only the SHA-256 hash of the token is persisted', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    const token = tokenFrom(h.sender);
    const rows = h.db.prepare('SELECT token_hash FROM password_reset_tokens').all();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].token_hash, hashToken(token));
    assert.notEqual(rows[0].token_hash, token);
    const dbDump = JSON.stringify(h.db.prepare('SELECT * FROM password_reset_tokens').all());
    assert.ok(!dbDump.includes(token));
  } finally {
    h.close();
  }
});

// ---- expired --------------------------------------------------------------

test('expired: a token is rejected at exactly 30 minutes and the password is unchanged', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    const token = tokenFrom(h.sender);

    h.clock.t += 30 * MINUTE;
    const res = await h.service.completePasswordReset({ token, newPassword: NEW_PW, ip: IP });
    assert.deepEqual(res, INVALID_TOKEN_RESPONSE);
    assert.notEqual(await authenticate(h.db, 'ada@example.test', OLD_PW), null);
  } finally {
    h.close();
  }
});

test('valid just before expiry: one second before 30 minutes still works', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    const token = tokenFrom(h.sender);

    h.clock.t += 30 * MINUTE - 1000;
    const res = await h.service.completePasswordReset({ token, newPassword: NEW_PW, ip: IP });
    assert.equal(res.status, 200);
  } finally {
    h.close();
  }
});

test('pruning removes only reset rows that expired over a day ago', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    h.clock.t += 2 * 24 * 60 * MINUTE;
    assert.equal(pruneExpiredResetTokens(h.db, h.clock.t), 1);
  } finally {
    h.close();
  }
});

// ---- invalid --------------------------------------------------------------

test('invalid tokens all get the same generic response and consume nothing', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    const realToken = tokenFrom(h.sender);

    const bad = [
      '',
      'short',
      `${'x'.repeat(42)}!`,         // right length, illegal character
      'A'.repeat(43),               // well-formed, not issued
      `${realToken}extra`,          // real token with a suffix
      123,
      null,
      undefined,
    ];
    for (const token of bad) {
      const res = await h.service.completePasswordReset({ token, newPassword: NEW_PW, ip: IP });
      assert.deepEqual(res, INVALID_TOKEN_RESPONSE, `token ${JSON.stringify(token)}`);
    }

    // The real token survived all the invalid attempts.
    const res = await h.service.completePasswordReset({ token: realToken, newPassword: NEW_PW, ip: IP });
    assert.equal(res.status, 200);
  } finally {
    h.close();
  }
});

// ---- reused ---------------------------------------------------------------

test('reused: a second submission of the same token fails and changes nothing', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    const token = tokenFrom(h.sender);
    const THIRD = 'a different third passphrase';

    assert.equal((await h.service.completePasswordReset({ token, newPassword: NEW_PW, ip: IP })).status, 200);
    const second = await h.service.completePasswordReset({ token, newPassword: THIRD, ip: IP });
    assert.deepEqual(second, INVALID_TOKEN_RESPONSE);
    assert.notEqual(await authenticate(h.db, 'ada@example.test', NEW_PW), null);
    assert.equal(await authenticate(h.db, 'ada@example.test', THIRD), null);
  } finally {
    h.close();
  }
});

test('older links are invalidated when a newer one is requested', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    const first = tokenFrom(h.sender);
    h.clock.t += MINUTE;
    await requestFor(h, 'ada@example.test', '203.0.113.8');
    const second = tokenFrom(h.sender);

    assert.deepEqual(await h.service.completePasswordReset({ token: first, newPassword: NEW_PW, ip: IP }), INVALID_TOKEN_RESPONSE);
    assert.equal((await h.service.completePasswordReset({ token: second, newPassword: NEW_PW, ip: IP })).status, 200);
  } finally {
    h.close();
  }
});

test('completing a reset invalidates other outstanding links for the user', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    // Two outstanding links for one user (one was issued before the other).
    const a = await h.service.requestPasswordReset({ email: 'ada@example.test', ip: IP });
    assert.equal(a.status, 202);
    const older = tokenFrom(h.sender);
    // Insert a second active row directly to simulate a parallel link.
    const userId = h.db.prepare('SELECT id FROM users').get().id;
    const parallel = 'B'.repeat(43);
    h.db.prepare('INSERT INTO password_reset_tokens (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(hashToken(parallel), userId, h.clock.t, h.clock.t + 30 * MINUTE);

    assert.equal((await h.service.completePasswordReset({ token: older, newPassword: NEW_PW, ip: IP })).status, 200);
    assert.deepEqual(await h.service.completePasswordReset({ token: parallel, newPassword: 'third passphrase here', ip: IP }), INVALID_TOKEN_RESPONSE);
  } finally {
    h.close();
  }
});

// ---- policy -----------------------------------------------------------------

test('a weak new password is rejected with 422 and does not consume the link', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    const token = tokenFrom(h.sender);

    const weak = await h.service.completePasswordReset({ token, newPassword: 'short', ip: IP });
    assert.equal(weak.status, 422);
    assert.ok(weak.body.problems.includes('too_short'));

    assert.equal((await h.service.completePasswordReset({ token, newPassword: NEW_PW, ip: IP })).status, 200);
  } finally {
    h.close();
  }
});

// ---- concurrency --------------------------------------------------------------

test('concurrent submissions with one token: exactly one succeeds', { timeout: 60_000 }, async () => {
  const h = setup();
  const workers = [];
  try {
    const userId = await createUser(h.db, 'grace@example.test', OLD_PW);
    await requestFor(h, 'grace@example.test');
    const token = tokenFrom(h.sender);

    const passwords = Array.from({ length: 8 }, (_, i) => `racing passphrase number ${i}`);
    const gate = new Int32Array(new SharedArrayBuffer(8));
    const outcomes = passwords.map(
      (password) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(RACER, {
            workerData: { dbPath: h.dbPath, token, password, ip: IP, now: h.clock.t, gate: gate.buffer },
          });
          workers.push(worker);
          worker.once('message', resolve);
          worker.once('error', reject);
        }),
    );

    const deadline = Date.now() + 20_000;
    while (Atomics.load(gate, 0) < passwords.length) {
      if (Date.now() > deadline) throw new Error('racing workers did not start');
      await new Promise((r) => setTimeout(r, 5));
    }
    Atomics.store(gate, 1, 1);
    Atomics.notify(gate, 1);

    const results = await Promise.all(outcomes);
    const statuses = results.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 200).length, 1, `statuses: ${statuses.join(',')}`);
    assert.equal(statuses.filter((s) => s === 400).length, passwords.length - 1, `statuses: ${statuses.join(',')}`);

    const winner = statuses.indexOf(200);
    assert.equal(await authenticate(h.db, 'grace@example.test', passwords[winner]), userId);
    for (const [i, password] of passwords.entries()) {
      if (i !== winner) assert.equal(await authenticate(h.db, 'grace@example.test', password), null);
    }
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
    h.close();
  }
});

// ---- abuse controls and response consistency ----------------------------------

test('known and unknown addresses get identical responses; only known ones get email', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    const known = await h.service.requestPasswordReset({ email: 'ada@example.test', ip: IP });
    const unknown = await h.service.requestPasswordReset({ email: 'nobody@example.test', ip: IP });
    const malformed = await h.service.requestPasswordReset({ email: 'not-an-email', ip: IP });
    await h.service.flush();

    assert.deepEqual(known, unknown);
    assert.deepEqual(malformed, unknown);
    assert.equal(known.status, 202);
    assert.equal(h.sender.sent.length, 1);
    assert.equal(h.sender.sent[0].to, 'ada@example.test');
  } finally {
    h.close();
  }
});

test('reset links are built from the configured origin only', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    assert.ok(h.sender.sent[0].text.includes('https://app.example.test/reset-password?token='));
  } finally {
    h.close();
  }
});

test('per-address limit: extra requests send no email and get the same response', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    const responses = [];
    for (let i = 0; i < LIMITS.requestPerEmail.limit + 2; i++) {
      responses.push(await h.service.requestPasswordReset({ email: 'ada@example.test', ip: IP }));
    }
    await h.service.flush();
    assert.ok(responses.every((r) => r.status === 202));
    assert.equal(h.sender.sent.length, LIMITS.requestPerEmail.limit);
  } finally {
    h.close();
  }
});

test('per-IP limit returns 429 with Retry-After and sends nothing', async () => {
  const h = setup();
  try {
    const limit = LIMITS.requestPerIp.limit;
    for (let i = 0; i < limit; i++) {
      assert.equal((await h.service.requestPasswordReset({ email: `user${i}@example.test`, ip: IP })).status, 202);
    }
    const blocked = await h.service.requestPasswordReset({ email: 'user-x@example.test', ip: IP });
    assert.equal(blocked.status, 429);
    assert.ok(blocked.retryAfterSeconds > 0);
  } finally {
    h.close();
  }
});

// ---- logging ------------------------------------------------------------------

test('logs never contain the token, passwords, or the email address', async () => {
  const h = setup();
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);
    await requestFor(h, 'ada@example.test');
    const token = tokenFrom(h.sender);
    await h.service.completePasswordReset({ token, newPassword: NEW_PW, ip: IP });
    await h.service.completePasswordReset({ token, newPassword: 'another passphrase 9', ip: IP });

    const dump = JSON.stringify(h.logs);
    assert.ok(h.logs.some((l) => l.event === 'password_reset_completed'));
    for (const secret of [token, NEW_PW, OLD_PW, 'ada@example.test']) {
      assert.ok(!dump.includes(secret));
    }
  } finally {
    h.close();
  }
});

// ---- configuration ------------------------------------------------------------

test('APP_BASE_URL must be a clean https origin (http only for local dev)', () => {
  assert.equal(parseAppBaseUrl('https://app.example.com/', { production: true }), 'https://app.example.com');
  assert.equal(parseAppBaseUrl('http://localhost:3000', { production: false }), 'http://localhost:3000');
  assert.throws(() => parseAppBaseUrl(undefined, { production: true }), /required/);
  assert.throws(() => parseAppBaseUrl('http://app.example.com', { production: true }), /https/);
  assert.throws(() => parseAppBaseUrl('http://localhost:3000', { production: true }), /https/);
  assert.throws(() => parseAppBaseUrl('https://app.example.com/?x=1', { production: true }), /query/);
  assert.throws(() => parseAppBaseUrl('https://user:pw@app.example.com', { production: true }), /credentials/);
  assert.throws(() => parseAppBaseUrl('https://app.example.com/base', { production: true }), /origin/);
});
