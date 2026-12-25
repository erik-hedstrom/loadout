// Runs against a real Postgres. Skipped unless TEST_DATABASE_URL is set.
// The database must be disposable: this file DROPS and recreates tables.
// The name guard below refuses any database whose name lacks "test".
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createPostgresStore } from '../src/postgresStore.js';
import { runOverdueReminders } from '../src/reminderJob.js';
import { makeFixtures, BASE_NOW } from './helpers/fixtures.js';
import { createClock } from './helpers/clock.js';
import { createFakeMailer } from './helpers/fakeMailer.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'set TEST_DATABASE_URL to a disposable Postgres database';
const here = path.dirname(fileURLToPath(import.meta.url));
const silent = { error() {} };

const pool = url ? new pg.Pool({ connectionString: url, max: 5 }) : null;
if (url) {
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!/test/i.test(dbName)) {
    throw new Error(`refusing to run: database "${dbName}" does not look disposable (name must contain "test")`);
  }
}

async function reset() {
  await pool.query('DROP TABLE IF EXISTS invoice_reminders, invoices, customers');
  // Minimal stand-ins for the real tables. Replace with the real schema if the
  // test DB is a copy of production.
  await pool.query(`
    CREATE TABLE customers (id bigint PRIMARY KEY, email text);
    CREATE TABLE invoices (
      id bigint PRIMARY KEY, customer_id bigint REFERENCES customers (id),
      number text, status text, amount_due_cents bigint, due_date date
    );
  `);
  await pool.query(await readFile(path.join(here, '..', 'migrations', '001_invoice_reminders.sql'), 'utf8'));
  const { invoices, customers } = makeFixtures();
  for (const c of customers) {
    await pool.query('INSERT INTO customers (id, email) VALUES ($1, $2)', [c.id, c.email]);
  }
  for (const i of invoices) {
    await pool.query(
      'INSERT INTO invoices (id, customer_id, number, status, amount_due_cents, due_date) VALUES ($1,$2,$3,$4,$5,$6)',
      [i.id, i.customerId, i.number, i.status, i.amountDueCents, i.dueDate],
    );
  }
}

after(async () => {
  if (pool) await pool.end();
});

const claimArgs = { today: '2026-12-24', limit: 50, leaseSeconds: 300, maxAttempts: 5 };

test('postgres: concurrent claims never hand out the same reminder', { skip }, async () => {
  await reset();
  const store = createPostgresStore({ pool });
  await store.enqueueOverdue('2026-12-24');
  const [x, y] = await Promise.all([
    store.claimBatch({ ...claimArgs, owner: 'X' }),
    store.claimBatch({ ...claimArgs, owner: 'Y' }),
  ]);
  const ids = [...x, ...y].map((r) => r.reminderId);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 2);
});

test('postgres: enqueue is idempotent under the unique constraint', { skip }, async () => {
  await reset();
  const store = createPostgresStore({ pool });
  assert.equal(await store.enqueueOverdue('2026-12-24'), 2);
  assert.equal(await store.enqueueOverdue('2026-12-24'), 0);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM invoice_reminders');
  assert.equal(rows[0].n, 2);
});

test('postgres: run lock is exclusive and reusable after release', { skip }, async () => {
  await reset();
  const a = createPostgresStore({ pool });
  const b = createPostgresStore({ pool });
  const release = await a.tryAcquireRunLock();
  assert.ok(release, 'first lock acquired');
  assert.equal(await b.tryAcquireRunLock(), null, 'second lock refused');
  await release();
  const again = await b.tryAcquireRunLock();
  assert.ok(again, 'lock available after release');
  await again();
});

test('postgres: end-to-end run sends once per invoice and repeated runs send nothing', { skip }, async () => {
  await reset();
  const store = createPostgresStore({ pool });
  const mailer = createFakeMailer();
  const clock = createClock(BASE_NOW);
  const run = () => runOverdueReminders({ store, mailer, clock, owner: 'e2e', logger: silent });

  const first = await run();
  const second = await run();
  assert.equal(first.sent, 2);
  assert.equal(second.claimed, 0);
  assert.equal(mailer.deliveries.length, 2);

  const { rows } = await pool.query("SELECT status, count(*)::int AS n FROM invoice_reminders GROUP BY status");
  assert.deepEqual(rows, [{ status: 'sent', n: 2 }]);
});

test('postgres: overlapping full runs: one is skipped by the advisory lock', { skip }, async () => {
  await reset();
  const mailer = createFakeMailer();
  const clock = createClock(BASE_NOW);
  const mk = () => createPostgresStore({ pool });
  const [a, b] = await Promise.all([
    runOverdueReminders({ store: mk(), mailer, clock, owner: 'A', logger: silent }),
    runOverdueReminders({ store: mk(), mailer, clock, owner: 'B', logger: silent }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), ['ok', 'skipped']);
  assert.equal(mailer.deliveries.length, 2);
});
