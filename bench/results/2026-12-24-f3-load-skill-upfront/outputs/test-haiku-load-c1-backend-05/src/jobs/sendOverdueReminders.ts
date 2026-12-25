import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { ResendMailer, type Mailer } from '../email/mailer.js';
import { runOverdueReminders, type Logger } from '../overdue/job.js';
import { PostgresReminderStore } from '../overdue/postgresStore.js';

/**
 * One-shot CLI. Schedule it (cron, systemd timer, or the project's scheduler) every
 * 10-15 minutes. Flags:
 *   --dry-run    list what would be sent; no claims, no sends, no writes
 *   --baseline   mark currently-overdue invoices as 'skipped' and exit (run once before enabling)
 *
 * Exit codes: 0 ok (including "another run holds the lock"), 1 errors or failed recordings.
 */

const RUN_LOCK_NAME = 'overdue-reminders';

const consoleLogger: Logger = {
  info: (msg, meta) => console.log(JSON.stringify({ level: 'info', msg, ...meta })),
  warn: (msg, meta) => console.warn(JSON.stringify({ level: 'warn', msg, ...meta })),
  error: (msg, meta) => console.error(JSON.stringify({ level: 'error', msg, ...meta })),
};

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing required environment variable ${name}`);
  return v;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const baseline = args.has('--baseline');

  const pool = new Pool({ connectionString: requireEnv('DATABASE_URL'), max: 5 });
  // Session-level advisory lock on a dedicated connection. It is released automatically if the process dies.
  const lockClient = await pool.connect();
  try {
    const lock = await lockClient.query<{ ok: boolean }>(
      'SELECT pg_try_advisory_lock(hashtext($1)) AS ok',
      [RUN_LOCK_NAME],
    );
    if (!lock.rows[0].ok) {
      consoleLogger.info('another overdue-reminder run holds the lock; exiting');
      return;
    }

    const store = new PostgresReminderStore(pool);

    if (baseline) {
      const now = new Date();
      const n = await store.baseline({ asOf: now, now });
      consoleLogger.info('baseline complete: existing overdue invoices marked skipped (not emailed)', { count: n });
      return;
    }

    const mailer: Mailer = dryRun
      ? { send: async () => { throw new Error('dry-run must not send'); } }
      : new ResendMailer({ apiKey: requireEnv('RESEND_API_KEY'), from: requireEnv('MAIL_FROM') });

    const summary = await runOverdueReminders(
      {
        store,
        mailer,
        log: consoleLogger,
        now: () => new Date(),
        newToken: randomUUID,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      },
      {
        batchSize: 200,
        leaseMs: 10 * 60_000,
        maxAttempts: 5,
        markSentRetries: 3,
        dryRun,
      },
    );

    if (summary.errors > 0 || summary.recordingFailed > 0) process.exitCode = 1;
  } finally {
    await lockClient.query('SELECT pg_advisory_unlock(hashtext($1))', [RUN_LOCK_NAME]).catch(() => undefined);
    lockClient.release();
    await pool.end();
  }
}

main().catch((err: unknown) => {
  consoleLogger.error('overdue-reminder job failed', { error: err instanceof Error ? err.message : String(err) });
  process.exitCode = 1;
});
