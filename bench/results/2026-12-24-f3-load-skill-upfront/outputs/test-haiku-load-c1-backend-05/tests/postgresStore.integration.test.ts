import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgresReminderStore } from '../src/overdue/postgresStore.js';
import { runOverdueReminders, type JobConfig, type JobDeps } from '../src/overdue/job.js';
import { FakeMailer, Clock, silentLogger } from './fakes.js';

/**
 * Runs the real SQL against Postgres. Requires TEST_DATABASE_URL pointing at a
 * DISPOSABLE database whose name ends in "_test". The suite drops and recreates
 * tables. It never runs unless that variable is set.
 */
const url = process.env.TEST_DATABASE_URL;

const MIG = readFileSync(new URL('../migrations/001_overdue_reminders.sql', import.meta.url), 'utf8');
const SCHEMA = readFileSync(new URL('../sample/assumed-schema.sql', import.meta.url), 'utf8');

const START = new Date('2026-12-24T05:00:00Z'); // 00:00 24 Dec in New York
const MIN = 60_000;
const INV_NY = '10000000-0000-4000-8000-000000000001'; // INV-1001: open, due 20 Dec, NY, has email
const INV_HNL = '10000000-0000-4000-8000-000000000006'; // INV-2001: open, due 23 Dec, Honolulu

describe.skipIf(!url)('PostgresReminderStore (integration)', () => {
  let pool: Pool;

  beforeAll(() => {
    const dbName = new URL(url as string).pathname.replace(/^\//, '');
    if (!dbName.endsWith('_test')) {
      throw new Error(`refusing to run: database "${dbName}" does not end in _test`);
    }
    pool = new Pool({ connectionString: url, max: 12 });
  });

  afterAll(async () => {
    await pool?.end();
  });

  beforeEach(async () => {
    await pool.query('DROP TABLE IF EXISTS overdue_reminders, invoices, customers, accounts CASCADE');
    await pool.query(SCHEMA);
    await pool.query(MIG);
    // Zero-balance invoice that would otherwise be overdue: must be excluded.
    await pool.query(`INSERT INTO invoices (id, account_id, customer_id, number, status, due_date, amount_due_cents, currency)
      VALUES ('10000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001',
              'c0000000-0000-4000-8000-000000000001', 'INV-1006', 'open', '2026-12-01', 0, 'USD')`);
  });

  it('selects exactly the eligible invoices, with timezone-aware overdue status', async () => {
    const store = new PostgresReminderStore(pool);
    const found = await store.findCandidates({ asOf: START, now: START, limit: 50, maxAttempts: 5 });
    // INV-1001 only. INV-1002 paid, 1003 void, 1004 not yet due, 1005 no email, 1006 zero balance,
    // 2001 is not overdue yet in Honolulu at this instant.
    expect(found.map((c) => c.invoiceNumber)).toEqual(['INV-1001']);
    expect(found[0]).toMatchObject({ amountDueCents: 125000, currency: 'USD', dueDate: '2026-12-20', timezone: 'America/New_York' });
  });

  it('the same instant makes the Honolulu invoice overdue once its local date passes its due date', async () => {
    const store = new PostgresReminderStore(pool);
    // 10:00 UTC on 24 Dec is 00:00 on 24 Dec in Honolulu.
    const later = new Date('2026-12-24T10:00:00Z');
    const found = await store.findCandidates({ asOf: later, now: later, limit: 50, maxAttempts: 5 });
    expect(found.map((c) => c.invoiceId)).toContain(INV_HNL);
  });

  it('concurrent claims on the same invoice: exactly one wins', async () => {
    const store = new PostgresReminderStore(pool);
    const leaseUntil = new Date(START.getTime() + 10 * MIN);
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        store.claim({ invoiceId: INV_NY, token: randomUUID(), asOf: START, now: START, leaseUntil, maxAttempts: 5 }),
      ),
    );
    expect(results.filter((r) => r !== null)).toHaveLength(1);

    const rows = await pool.query('SELECT status, attempts FROM overdue_reminders WHERE invoice_id = $1', [INV_NY]);
    expect(rows.rows).toEqual([{ status: 'sending', attempts: 1 }]);
  });

  it('a claim on an ineligible invoice returns null and writes nothing', async () => {
    const store = new PostgresReminderStore(pool);
    const leaseUntil = new Date(START.getTime() + 10 * MIN);
    const claim = await store.claim({
      invoiceId: '10000000-0000-4000-8000-000000000002', // paid
      token: randomUUID(),
      asOf: START,
      now: START,
      leaseUntil,
      maxAttempts: 5,
    });
    expect(claim).toBeNull();
    const rows = await pool.query('SELECT count(*)::int AS n FROM overdue_reminders');
    expect(rows.rows[0].n).toBe(0);
  });

  it('two overlapping job runs against Postgres send exactly one email', async () => {
    const store = new PostgresReminderStore(pool);
    const clock = new Clock(START.toISOString());
    const mailer = new FakeMailer({ dedupeByKey: false, delayMs: 50 });
    const deps: JobDeps = {
      store,
      mailer,
      log: silentLogger(),
      now: clock.now,
      newToken: randomUUID,
      sleep: async () => undefined,
    };
    const cfg: JobConfig = { batchSize: 50, leaseMs: 10 * MIN, maxAttempts: 5, markSentRetries: 3, dryRun: false };

    const [a, b] = await Promise.all([runOverdueReminders(deps, cfg), runOverdueReminders(deps, cfg)]);
    expect(mailer.attempts).toHaveLength(1);
    expect(mailer.delivered).toHaveLength(1);
    expect(a.claimed + b.claimed).toBe(1);

    const after = await runOverdueReminders(deps, cfg);
    expect(after.candidates).toBe(0);
    expect(mailer.attempts).toHaveLength(1);
  });

  it('a failed reminder is claimable again only after next_attempt_at, and only while under max attempts', async () => {
    const store = new PostgresReminderStore(pool);
    const token = randomUUID();
    const retryAt = new Date(START.getTime() + 15 * MIN);
    await store.claim({ invoiceId: INV_NY, token, asOf: START, now: START, leaseUntil: retryAt, maxAttempts: 2 });
    expect(await store.markFailed({ invoiceId: INV_NY, token, error: '503', now: START, retryAt })).toBe(true);

    const tooEarly = await store.findCandidates({ asOf: START, now: new Date(START.getTime() + 5 * MIN), limit: 50, maxAttempts: 2 });
    expect(tooEarly).toHaveLength(0);

    const later = new Date(START.getTime() + 16 * MIN);
    const due = await store.findCandidates({ asOf: later, now: later, limit: 50, maxAttempts: 2 });
    expect(due.map((c) => c.invoiceId)).toEqual([INV_NY]);

    const second = await store.claim({ invoiceId: INV_NY, token: randomUUID(), asOf: later, now: later, leaseUntil: later, maxAttempts: 2 });
    expect(second?.attempt).toBe(2);
  });

  it('baseline marks existing overdue invoices as skipped so they are never emailed', async () => {
    const store = new PostgresReminderStore(pool);
    const marked = await store.baseline({ asOf: START, now: START });
    expect(marked).toBe(1); // only INV-1001 is overdue at START
    const found = await store.findCandidates({ asOf: START, now: START, limit: 50, maxAttempts: 5 });
    expect(found).toHaveLength(0);
    const row = await pool.query("SELECT status FROM overdue_reminders WHERE invoice_id = $1", [INV_NY]);
    expect(row.rows[0].status).toBe('skipped');
  });
});
