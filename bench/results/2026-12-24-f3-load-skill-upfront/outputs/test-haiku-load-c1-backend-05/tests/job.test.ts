import { describe, expect, it } from 'vitest';
import { backoffMs, runOverdueReminders, type JobConfig, type JobDeps } from '../src/overdue/job.js';
import {
  Clock,
  FakeMailer,
  FakeStore,
  permanentError,
  sampleInvoice,
  silentLogger,
  transientError,
} from './fakes.js';

const MIN = 60_000;
// 05:00 UTC on 24 Dec = 00:00 on 24 Dec in New York. An invoice due 23 Dec is overdue from here on.
const START = '2026-12-24T05:00:00Z';
const EXPECTED_KEY = 'overdue-reminder:inv-1';

function setup(opts: { dedupe?: boolean; delayMs?: number; invoices?: ReturnType<typeof sampleInvoice>[] } = {}) {
  const clock = new Clock(START);
  const store = new FakeStore(opts.invoices ?? [sampleInvoice()], clock);
  const mailer = new FakeMailer({ dedupeByKey: opts.dedupe ?? false, delayMs: opts.delayMs });
  const log = silentLogger();
  let n = 0;
  const deps: JobDeps = {
    store,
    mailer,
    log,
    now: clock.now,
    newToken: () => `tok-${++n}`,
    sleep: async () => undefined,
  };
  const baseCfg: JobConfig = {
    batchSize: 50,
    leaseMs: 10 * MIN,
    maxAttempts: 5,
    markSentRetries: 3,
    dryRun: false,
  };
  const run = (over: Partial<JobConfig> = {}) => runOverdueReminders(deps, { ...baseCfg, ...over });
  return { clock, store, mailer, log, deps, run };
}

describe('single delivery', () => {
  it('sends one reminder with a stable idempotency key and the overdue content', async () => {
    const t = setup();
    const summary = await t.run();

    expect(summary).toMatchObject({ candidates: 1, claimed: 1, sent: 1, errors: 0 });
    expect(t.mailer.delivered).toHaveLength(1);
    const email = t.mailer.delivered[0];
    expect(email.to).toBe('ada.sample@example.com');
    expect(email.idempotencyKey).toBe(EXPECTED_KEY);
    expect(email.subject).toBe('Invoice INV-1001 is overdue');
    expect(email.text).toContain('$1,250.00');
    expect(email.text).toContain('2026-12-23');
  });

  it('sends nothing before the local day after the due date', async () => {
    const t = setup();
    t.clock.t = new Date('2026-12-24T04:59:00Z'); // 23:59 on 23 Dec in New York
    expect((await t.run()).candidates).toBe(0);
    expect(t.mailer.attempts).toHaveLength(0);

    t.clock.advance(2 * MIN); // 05:01Z, now 00:01 on 24 Dec in New York
    expect((await t.run()).sent).toBe(1);
  });
});

describe('repeated runs', () => {
  it('sends exactly one reminder across many runs over several days', async () => {
    const t = setup();
    for (let day = 0; day < 5; day++) {
      await t.run();
      await t.run(); // same-run repeat
      t.clock.advance(24 * 60 * MIN);
    }
    expect(t.mailer.attempts).toHaveLength(1);
    expect(t.mailer.delivered).toHaveLength(1);
    expect(t.store.rows.get('inv-1')?.status).toBe('sent');
  });

  it('does not email an invoice that is paid after its reminder was sent', async () => {
    const t = setup();
    await t.run();
    t.store.invoices[0].status = 'paid';
    t.clock.advance(MIN);
    await t.run();
    expect(t.mailer.delivered).toHaveLength(1);
  });
});

describe('delivery failures', () => {
  it('retries a transient failure after backoff and not before, then succeeds', async () => {
    const t = setup();
    t.mailer.queuedErrors = [transientError()];

    const first = await t.run();
    expect(first).toMatchObject({ retryScheduled: 1, sent: 0 });
    expect(t.store.rows.get('inv-1')?.status).toBe('failed');

    t.clock.advance(backoffMs(1) - MIN);
    expect((await t.run()).candidates).toBe(0); // too early, no attempt

    t.clock.advance(2 * MIN);
    const second = await t.run();
    expect(second).toMatchObject({ claimed: 1, sent: 1 });
    expect(t.mailer.attempts).toHaveLength(2);
    expect(t.mailer.attempts.every((e) => e.idempotencyKey === EXPECTED_KEY)).toBe(true);
    expect(t.mailer.delivered).toHaveLength(1);
  });

  it('gives up immediately on a permanent failure and never retries', async () => {
    const t = setup();
    t.mailer.queuedErrors = [permanentError()];

    expect(await t.run()).toMatchObject({ gaveUp: 1 });
    t.clock.advance(30 * 24 * 60 * MIN);
    await t.run();
    expect(t.mailer.attempts).toHaveLength(1);
    expect(t.store.rows.get('inv-1')?.status).toBe('gave_up');
  });

  it('gives up after maxAttempts transient failures', async () => {
    const t = setup();
    t.mailer.queuedErrors = [transientError(), transientError()];

    await t.run({ maxAttempts: 2 });
    t.clock.advance(backoffMs(1) + MIN);
    const second = await t.run({ maxAttempts: 2 });

    expect(second).toMatchObject({ gaveUp: 1 });
    expect(t.mailer.attempts).toHaveLength(2);
    t.clock.advance(365 * 24 * 60 * MIN);
    await t.run({ maxAttempts: 2 });
    expect(t.mailer.attempts).toHaveLength(2);
  });

  it('a non-MailerError thrown by the provider is treated as transient', async () => {
    const t = setup();
    t.mailer.queuedErrors = [new Error('socket reset')];
    expect(await t.run()).toMatchObject({ retryScheduled: 1 });
  });

  it('an invoice paid between candidate selection and claim is not emailed', async () => {
    const t = setup();
    const original = t.store.findCandidates.bind(t.store);
    t.store.findCandidates = async (q) => {
      const found = await original(q);
      t.store.invoices[0].status = 'paid'; // payment lands after listing, before claim
      return found;
    };

    const summary = await t.run();
    expect(summary).toMatchObject({ candidates: 1, claimed: 0, sent: 0 });
    expect(t.mailer.attempts).toHaveLength(0);
  });
});

describe('concurrent execution', () => {
  it('three overlapping runs send one email', async () => {
    const t = setup({ delayMs: 20 }); // send is slow, so claims overlap with other runs
    const results = await Promise.all([t.run(), t.run(), t.run()]);

    expect(t.mailer.attempts).toHaveLength(1);
    expect(t.mailer.delivered).toHaveLength(1);
    expect(results.reduce((sum, r) => sum + r.claimed, 0)).toBe(1);
  });

  it('a run that starts while a send is in flight does not resend', async () => {
    const t = setup({ delayMs: 50 });
    const inFlight = t.run();
    await new Promise((r) => setTimeout(r, 5));
    const overlapping = await t.run();
    await inFlight;

    expect(overlapping.claimed).toBe(0);
    expect(t.mailer.attempts).toHaveLength(1);
  });

  it('a stale worker cannot overwrite the state after its lease was taken over', async () => {
    const t = setup();
    const stale = await t.store.claim({
      invoiceId: 'inv-1',
      token: 'stale',
      asOf: t.clock.now(),
      now: t.clock.now(),
      leaseUntil: new Date(t.clock.now().getTime() + 10 * MIN),
      maxAttempts: 5,
    });
    expect(stale?.attempt).toBe(1);

    t.clock.advance(11 * MIN); // stale worker's lease expires (e.g. process paused)
    const takeover = await t.store.claim({
      invoiceId: 'inv-1',
      token: 'fresh',
      asOf: t.clock.now(),
      now: t.clock.now(),
      leaseUntil: new Date(t.clock.now().getTime() + 10 * MIN),
      maxAttempts: 5,
    });
    expect(takeover).toMatchObject({ attempt: 2 });

    const staleSent = await t.store.markSent({ invoiceId: 'inv-1', token: 'stale', providerMessageId: 'x', now: t.clock.now() });
    const staleFailed = await t.store.markFailed({ invoiceId: 'inv-1', token: 'stale', error: 'x', now: t.clock.now(), retryAt: null });
    expect(staleSent).toBe(false);
    expect(staleFailed).toBe(false);
    expect(t.store.rows.get('inv-1')).toMatchObject({ status: 'sending', token: 'fresh' });
  });
});

describe('email sent but recording failed', () => {
  it('retries recording in-process and sends once', async () => {
    const t = setup();
    t.store.failMarkSent = 1;
    const summary = await t.run();
    expect(summary).toMatchObject({ sent: 1, recordingFailed: 0 });
    expect(t.store.rows.get('inv-1')?.status).toBe('sent');
  });

  it('with an idempotent provider, a later retry after lease expiry does not deliver twice', async () => {
    const t = setup({ dedupe: true });
    t.store.failMarkSent = 3; // all in-process recording attempts fail

    const first = await t.run();
    expect(first).toMatchObject({ sent: 0, recordingFailed: 1 });
    expect(t.mailer.delivered).toHaveLength(1);
    expect(t.store.rows.get('inv-1')?.status).toBe('sending');

    t.clock.advance(MIN);
    expect((await t.run()).claimed).toBe(0); // lease still live

    t.clock.advance(10 * MIN);
    const retry = await t.run();
    expect(retry).toMatchObject({ claimed: 1, sent: 1 });
    expect(t.mailer.attempts.map((e) => e.idempotencyKey)).toEqual([EXPECTED_KEY, EXPECTED_KEY]);
    expect(t.mailer.delivered).toHaveLength(1); // provider deduplicated the resend
    expect(t.store.rows.get('inv-1')?.status).toBe('sent');
  });

  it('documents the residual risk: without provider idempotency the same case duplicates', async () => {
    const t = setup({ dedupe: false });
    t.store.failMarkSent = 3;
    await t.run();
    t.clock.advance(11 * MIN);
    await t.run();
    expect(t.mailer.delivered).toHaveLength(2); // this is why idempotency support matters
  });
});

describe('dry run and baseline', () => {
  it('dry run reads candidates but claims and sends nothing', async () => {
    const t = setup();
    const summary = await t.run({ dryRun: true });
    expect(summary).toMatchObject({ candidates: 1, claimed: 0, sent: 0 });
    expect(t.mailer.attempts).toHaveLength(0);
    expect(t.store.rows.size).toBe(0);
  });

  it('baseline marks existing overdue invoices so they are never emailed, but later ones are', async () => {
    const clock = new Clock(START);
    const backlog = sampleInvoice({ id: 'inv-old', number: 'INV-0900', dueDate: '2026-11-30' });
    const fresh = sampleInvoice({ id: 'inv-new', number: 'INV-1100', dueDate: '2026-12-30' });
    const store = new FakeStore([backlog, fresh], clock);
    const mailer = new FakeMailer({ dedupeByKey: false });
    const log = silentLogger();
    let n = 0;
    const deps: JobDeps = { store, mailer, log, now: clock.now, newToken: () => `t${++n}`, sleep: async () => undefined };
    const cfg: JobConfig = { batchSize: 50, leaseMs: 10 * MIN, maxAttempts: 5, markSentRetries: 3, dryRun: false };

    expect(await store.baseline({ asOf: clock.now(), now: clock.now() })).toBe(1);
    expect(store.rows.get('inv-old')?.status).toBe('skipped');

    await runOverdueReminders(deps, cfg);
    expect(mailer.delivered).toHaveLength(0); // 30 Dec not yet overdue, backlog skipped

    clock.t = new Date('2027-01-01T05:00:00Z'); // local date is 1 Jan in New York, so the 30 Dec due date is overdue
    await runOverdueReminders(deps, cfg);
    await runOverdueReminders(deps, cfg);
    expect(mailer.delivered.map((e) => e.idempotencyKey)).toEqual(['overdue-reminder:inv-new']);
  });
});
