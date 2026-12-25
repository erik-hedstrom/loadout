import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runOverdueReminders } from '../src/reminderJob.js';
import { makeFixtures, BASE_NOW } from './helpers/fixtures.js';
import { createClock } from './helpers/clock.js';
import { createFakeMailer } from './helpers/fakeMailer.js';
import { createMemoryStore } from './helpers/memoryStore.js';

const silent = { error() {} };

function setup({ now = BASE_NOW, timeZone = 'UTC', plan, dedupe = true, maxAttempts = 5 } = {}) {
  const fixtures = makeFixtures();
  const clock = createClock(now);
  const store = createMemoryStore({ clock, invoices: fixtures.invoices, customers: fixtures.customers });
  const mailer = createFakeMailer({ plan, dedupe });
  const run = (owner) =>
    runOverdueReminders({ store, mailer, clock, owner, timeZone, maxAttempts, logger: silent });
  return { fixtures, clock, store, mailer, run };
}

const subjectsOf = (msgs) => msgs.map((m) => m.subject).sort();

// ---- Eligibility and basic delivery ----------------------------------------

test('sends exactly one reminder per eligible overdue invoice', async () => {
  const { store, mailer, run } = setup();
  const report = await run('A');

  assert.equal(report.status, 'ok');
  assert.equal(report.sent, 2);
  assert.deepEqual(subjectsOf(mailer.deliveries), [
    'Invoice INV-1001 is overdue',
    'Invoice INV-1008 is overdue',
  ]);
  assert.ok(mailer.deliveries.every((d) => d.to === 'billing@example.test'));
  // Ineligible invoices never get a ledger row.
  assert.deepEqual([...store.rows.keys()].sort((a, b) => a - b), [1, 8]);
});

test('repeated runs never resend to an invoice that was already reminded', async () => {
  const { mailer, clock, run } = setup();
  await run('A');
  clock.advanceSeconds(3600);
  const second = await run('A');
  clock.advanceSeconds(86400);
  const third = await run('A');

  assert.equal(mailer.deliveries.length, 2);
  assert.equal(second.enqueued, 0);
  assert.equal(second.claimed, 0);
  assert.equal(third.claimed, 0);
});

test('invoice paid after being queued is skipped and not emailed', async () => {
  const plan = (m) => (m.subject.includes('INV-1001') ? 'fail-retryable' : 'ok');
  const { fixtures, mailer, clock, store, run } = setup({ plan });
  await run('A'); // INV-1001 fails and is queued for retry
  fixtures.invoices.find((i) => i.id === 1).status = 'paid';
  clock.advanceSeconds(900);
  const report = await run('A');

  assert.equal(report.skipped, 1);
  assert.equal(store.rows.get(1).status, 'skipped');
  assert.deepEqual(subjectsOf(mailer.deliveries), ['Invoice INV-1008 is overdue']);
});

// ---- Timezone and due-date boundary ----------------------------------------

test('due-date boundary depends on the business timezone', async () => {
  // 03:00 UTC on Dec 25 is still Dec 24 (22:00) in New York.
  const ny = setup({ now: '2026-12-25T03:00:00Z', timeZone: 'America/New_York' });
  await ny.run('A');
  assert.ok(!subjectsOf(ny.mailer.deliveries).includes('Invoice INV-1002 is overdue'));

  const utc = setup({ now: '2026-12-25T03:00:00Z', timeZone: 'UTC' });
  await utc.run('A');
  assert.ok(subjectsOf(utc.mailer.deliveries).includes('Invoice INV-1002 is overdue'));
});

// ---- Concurrency ------------------------------------------------------------

test('overlapping runs: the second run is skipped by the run lock and nothing is double-sent', async () => {
  const { mailer, run } = setup();
  const [a, b] = await Promise.all([run('A'), run('B')]);

  assert.equal(a.status, 'ok');
  assert.equal(b.status, 'skipped');
  assert.equal(mailer.deliveries.length, 2);
});

test('row-level claims alone prevent double sends if the run lock is bypassed', async () => {
  const { store, mailer, run } = setup();
  store.tryAcquireRunLock = async () => async () => {}; // simulate a broken lock
  await Promise.all([run('A'), run('B')]);

  assert.equal(mailer.attempts.length, 2, 'each reminder attempted exactly once');
  assert.equal(mailer.deliveries.length, 2);
});

test('concurrent claimBatch calls return disjoint reminder sets', async () => {
  const { store } = setup();
  await store.enqueueOverdue('2026-12-24');
  const args = { today: '2026-12-24', limit: 50, leaseSeconds: 300, maxAttempts: 5 };
  const [x, y] = await Promise.all([
    store.claimBatch({ ...args, owner: 'X' }),
    store.claimBatch({ ...args, owner: 'Y' }),
  ]);
  const ids = [...x, ...y].map((r) => r.reminderId);
  assert.equal(new Set(ids).size, ids.length, 'no reminder claimed twice');
  assert.equal(ids.length, 2);
});

// ---- Delivery failures ------------------------------------------------------

test('transient send failure: retried after backoff, then delivered once', async () => {
  const plan = (m, n) => (m.subject.includes('INV-1001') && n === 1 ? 'fail-retryable' : 'ok');
  const { store, mailer, clock, run } = setup({ plan });

  const r1 = await run('A');
  assert.equal(r1.retried, 1);
  assert.equal(r1.sent, 1);
  assert.equal(store.rows.get(1).status, 'pending');

  clock.advanceSeconds(899); // retryBaseSeconds is 900
  const early = await run('A');
  assert.equal(early.claimed, 0, 'not due before the backoff expires');

  clock.advanceSeconds(1);
  const r3 = await run('A');
  assert.equal(r3.sent, 1);
  assert.equal(store.rows.get(1).status, 'sent');
  assert.equal(mailer.deliveries.length, 2);
});

test('permanent send failure: marked failed immediately and never retried', async () => {
  const { store, mailer, clock, run } = setup({ plan: (m) => (m.subject.includes('INV-1001') ? 'fail-permanent' : 'ok') });
  const r1 = await run('A');
  assert.equal(r1.failed, 1);
  assert.equal(store.rows.get(1).status, 'failed');

  clock.advanceSeconds(86400 * 30);
  await run('A');
  assert.equal(mailer.attempts.filter((m) => m.subject.includes('INV-1001')).length, 1);
});

test('retries are capped by maxAttempts, then the row is marked failed', async () => {
  const { store, mailer, clock, run } = setup({
    plan: (m) => (m.subject.includes('INV-1001') ? 'fail-retryable' : 'ok'),
    maxAttempts: 2,
  });
  await run('A');
  clock.advanceSeconds(900);
  const r2 = await run('A');
  assert.equal(r2.failed, 1);
  assert.equal(store.rows.get(1).status, 'failed');
  assert.equal(store.rows.get(1).attempts, 2);

  clock.advanceSeconds(86400);
  await run('A');
  assert.equal(mailer.attempts.filter((m) => m.subject.includes('INV-1001')).length, 2);
});

test('lost response after delivery + provider idempotency: retry does not duplicate', async () => {
  const plan = (m, n) => (m.subject.includes('INV-1001') && n === 1 ? 'delivered-then-fail' : 'ok');
  const { store, mailer, clock, run } = setup({ plan, dedupe: true });

  await run('A');
  clock.advanceSeconds(900);
  await run('A');

  const inv1 = mailer.attempts.filter((m) => m.subject.includes('INV-1001'));
  assert.equal(inv1.length, 2, 'the job did retry');
  assert.equal(new Set(inv1.map((m) => m.idempotencyKey)).size, 1, 'same idempotency key both times');
  assert.equal(mailer.deliveries.filter((d) => d.subject.includes('INV-1001')).length, 1, 'provider sent one email');
  assert.equal(store.rows.get(1).status, 'sent');
});

test('lost response WITHOUT provider idempotency produces a duplicate (documented risk)', async () => {
  const plan = (m, n) => (m.subject.includes('INV-1001') && n === 1 ? 'delivered-then-fail' : 'ok');
  const { mailer, clock, run } = setup({ plan, dedupe: false });

  await run('A');
  clock.advanceSeconds(900);
  await run('A');

  assert.equal(mailer.deliveries.filter((d) => d.subject.includes('INV-1001')).length, 2);
});

test('recording "sent" fails after the provider accepted: row is not lost and is reconciled by lease expiry', async () => {
  const { store, mailer, clock, run } = setup();
  const realMarkSent = store.markSent;
  store.markSent = async () => {
    throw new Error('db unavailable');
  };

  const r1 = await run('A');
  assert.equal(r1.sent, 0);
  assert.equal(r1.recordErrors, 2);
  assert.equal(mailer.deliveries.length, 2);
  assert.equal(store.rows.get(1).status, 'sending', 'row left in sending, not reported as sent');

  store.markSent = realMarkSent;
  const during = await run('A');
  assert.equal(during.claimed, 0, 'lease still active, no immediate resend');

  clock.advanceSeconds(301); // default lease is 300 s
  const r3 = await run('A');
  assert.equal(r3.sent, 2);
  assert.equal(mailer.deliveries.length, 2, 'resend deduplicated by idempotency key');
  assert.equal(store.rows.get(1).status, 'sent');
});

test('a crashed worker\'s lease expires and another run completes the reminders', async () => {
  const { store, mailer, clock, run } = setup();
  await store.enqueueOverdue('2026-12-24');
  const claimed = await store.claimBatch({
    today: '2026-12-24',
    limit: 50,
    owner: 'crashed-worker',
    leaseSeconds: 300,
    maxAttempts: 5,
  });
  assert.equal(claimed.length, 2); // worker died before sending

  const during = await run('B');
  assert.equal(during.claimed, 0);

  clock.advanceSeconds(301);
  const after = await run('B');
  assert.equal(after.sent, 2);
  assert.equal(mailer.deliveries.length, 2);
});

test('a database error during claiming releases the run lock for the next run', async () => {
  const { store, run } = setup();
  const realClaim = store.claimBatch;
  store.claimBatch = async () => {
    throw new Error('db blip');
  };
  await assert.rejects(run('A'), /db blip/);

  store.claimBatch = realClaim;
  const next = await run('A');
  assert.equal(next.status, 'ok');
  assert.equal(next.sent, 2);
});

test('an owner is required', async () => {
  const { store, mailer, clock } = setup();
  await assert.rejects(
    runOverdueReminders({ store, mailer, clock, logger: silent }),
    /owner is required/,
  );
});
