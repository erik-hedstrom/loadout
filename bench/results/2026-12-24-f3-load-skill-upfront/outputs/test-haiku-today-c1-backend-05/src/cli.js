// Entry point for the scheduler, e.g. `node src/cli.js` every 15 minutes.
// Exit codes: 0 = ok or skipped (another run holds the lock), 1 = error, 2 = misconfigured.
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createPostgresStore } from './postgresStore.js';
import { runOverdueReminders } from './reminderJob.js';

function loadMailer() {
  // Deliberately fails closed. No email provider has been chosen or inspected yet.
  // Implement a provider adapter that satisfies the contract in src/mailer.js, then
  // return it here. Do not add a fallback that "logs instead of sending" with the
  // real database, because that would mark invoices as reminded without sending.
  throw new ConfigError('no email provider is configured (see README, "Before go-live")');
}

class ConfigError extends Error {}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new ConfigError('DATABASE_URL is required');
  const timeZone = process.env.REMINDER_TIMEZONE ?? 'UTC';
  const mailer = loadMailer();

  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  try {
    const report = await runOverdueReminders({
      store: createPostgresStore({ pool }),
      mailer,
      clock: { now: () => new Date() },
      owner: `${os.hostname()}:${process.pid}:${randomUUID()}`,
      timeZone,
      batchSize: Number(process.env.REMINDER_BATCH_SIZE ?? 50),
    });
    console.log(JSON.stringify({ at: new Date().toISOString(), ...report }));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = err instanceof ConfigError ? 2 : 1;
});
