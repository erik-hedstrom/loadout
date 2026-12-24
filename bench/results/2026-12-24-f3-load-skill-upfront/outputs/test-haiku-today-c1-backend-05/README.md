# Overdue invoice reminders

A scheduled job that emails each customer once, when one of their invoices becomes overdue.

**Status: code and tests written, NOT run, NOT applied.** The sandbox used to write this
could not execute code, and the folder had no existing invoice model, job runner, or email
integration. Nothing has touched a database or sent an email. See "Before go-live".

## Files

| Path | Purpose |
|---|---|
| `migrations/001_invoice_reminders.sql` | Delivery ledger table. Not applied. |
| `src/eligibility.js` | Overdue and eligibility rules (pure functions). |
| `src/reminderJob.js` | The run: enqueue, skip, claim, send, record. |
| `src/postgresStore.js` | Postgres implementation: advisory run lock, `SKIP LOCKED` claims, fenced updates. |
| `src/mailer.js` | Email port contract and `MailError`. No provider is implemented. |
| `src/cli.js` | Entry point for the scheduler. Refuses to run without an email provider. |
| `test/` | Unit tests (in-memory store, fake mailer) and a Postgres integration test. |

## Assumptions (please confirm)

1. **Policy: one overdue reminder per invoice.** A reminder is not sent again if the invoice
   is paid and later reopened and overdue again. This follows from the unique constraint on
   `(invoice_id, kind)`.
2. **Overdue definition.** `due_date` is a calendar date in the business timezone. An invoice
   becomes overdue the day after its due date. On the due date it is not yet overdue.
3. **Timezone.** `REMINDER_TIMEZONE` (default `UTC`). If customers or the business span
   timezones, this needs a per-account decision.
4. **Eligibility is an allowlist.** Only `status = 'open'`, `amount_due_cents > 0`, and a
   non-blank customer email qualify. `paid`, `void`, `canceled`, `draft`, and any unknown
   status are excluded.
5. **No opt-out or dispute flags exist in the data I was given.** If customers can opt out
   of reminders, or invoices can be disputed, add that to `ELIGIBLE_SQL` and `isEligible`.
6. **Table and column names** (`invoices`, `customers`, `status`, `amount_due_cents`,
   `due_date`, `email`) are assumed. Match them to the real schema.
7. The email text is a placeholder. Currency formatting is minimal (cents / 100).

## How it works

Each run:

1. Takes a **run lock** (`pg_try_advisory_lock`, session-level). A second run exits as
   `skipped`. The lock is released if the process dies.
2. **Enqueues** a ledger row for each eligible overdue invoice
   (`INSERT ... ON CONFLICT (invoice_id, kind) DO NOTHING`). The database enforces "one per invoice".
3. **Skips** pending rows whose invoice is no longer eligible (paid or voided since enqueue).
4. **Claims** a batch under a 300 s lease (`FOR UPDATE SKIP LOCKED`). Expired leases are
   reclaimed, which covers crashed workers.
5. **Sends** with idempotency key `overdue-reminder-<reminderId>`. The key is stable across retries.
6. **Records** `sent`, fenced on `lease_owner`, so a run that lost its lease cannot overwrite
   another run's result. On a transient failure the row goes back to `pending` with
   exponential backoff (15 min, 30 min, 60 min, ...). After `maxAttempts` (5), or on a
   permanent error, it becomes `failed`.

### The "sent but not recorded" case

If the provider accepts the email but the write to `sent` fails:

- The job retries the write 3 times in the same run.
- If that also fails, the row stays `sending`. Its lease expires after 5 minutes, and the next
  run resends with the **same idempotency key**.
- Duplicate prevention then depends entirely on the provider honouring that key. This is
  tested with a fake provider that does (`lost response after delivery + provider idempotency`)
  and with one that does not (`... WITHOUT provider idempotency ... (documented risk)`).

## Remaining duplicate-delivery risks

| Risk | When it happens | Mitigation |
|---|---|---|
| Provider ignores or does not retain idempotency keys | Provider has no key support, or the key window is shorter than the retry horizon (about 4 h with the defaults) | **Verify with the chosen provider before go-live.** If no key support exists, keep the job, but accept at-least-once delivery, or add an outbox pattern with a provider that supports keys. |
| Lease expires while the first send is still in flight | Provider call takes longer than 300 s | Set the mailer's HTTP timeout well below half the lease (e.g. 30 s). Keep the key. |
| Ledger write fails 3 times after a successful send | Database outage at the wrong moment | Same key, lease-expiry resend. Covered by the provider-key requirement above. |
| Manual edits to `invoice_reminders` | Someone resets a `sent` row to `pending` | Don't. Restrict write access to the table. |
| Customer receives mail after a manual retry in the provider dashboard | Operator action | Out of scope for the job. Document in ops runbook. |

Duplicate risk is not zero. It depends on provider idempotency. Without it, the only guarantee
is that the database never claims an email was sent when it wasn't.

## Scheduling

No existing scheduler was in the folder, so this is a generic recommendation.

- **Frequency:** every 15 minutes. The job is idempotent and the run lock means overlaps are harmless.
- **Single instance:** the advisory lock enforces this. Still, schedule it from one place only.
- **Batch:** 50 per run (`REMINDER_BATCH_SIZE`). If the backlog exceeds 50 per run, it
  drains over successive runs.
- **Linux cron:** `*/15 * * * * cd /opt/reminders && DATABASE_URL=... REMINDER_TIMEZONE=... node src/cli.js >> /var/log/reminders.log 2>&1`
- **Windows Task Scheduler** (this machine is Windows 11): create a task every 15 minutes whose
  action runs `node C:\path\to\src\cli.js`, with `DATABASE_URL` and `REMINDER_TIMEZONE` set in
  the environment of the account that runs the task. Do not put the connection string on the
  command line, where it shows in task history.

Exit codes: `0` ok or skipped, `1` error, `2` misconfigured (no email provider, no `DATABASE_URL`).
Each run prints one JSON line with counts. Alert on exit code `1` and on the queries below.

## Operations

Check for stuck sends (a crashed or slow run that has not been reclaimed):

```sql
SELECT id, invoice_id, attempts, lease_owner, lease_expires_at
FROM invoice_reminders
WHERE status = 'sending' AND lease_expires_at < now();
```

Failed reminders for review (permanent errors or exhausted retries):

```sql
SELECT id, invoice_id, attempts, last_error, updated_at
FROM invoice_reminders
WHERE status = 'failed' ORDER BY updated_at DESC;
```

## Before go-live (needs your approval at each step)

1. **Choose the email provider.** Confirm it supports idempotency keys and document the key
   window. Implement the adapter in `src/mailer.js` terms and wire it into `loadMailer()`.
   Until then, the job refuses to run.
2. **Decide what happens to existing overdue invoices.** On its first run the job will email
   **every currently overdue eligible invoice at once.** If that is not wanted, pre-seed
   ledger rows for existing invoices as `skipped` before enabling the scheduler, or add a
   cutoff date. This is a business decision, so I have not implemented either option.
3. **Apply the migration** to a staging copy first, then to production, with your approval.
4. **Run the integration tests** against a disposable database (`TEST_DATABASE_URL`, name must contain "test").
5. **Send a test email** to an internal address only, with your approval.
6. **Enable the schedule.** Watch the first few runs.

## Running the tests

```
npm install
npm test                                  # unit tests, no database or network
TEST_DATABASE_URL=postgres://.../reminders_test npm run test:integration
```

The unit tests use an in-memory store that mirrors the Postgres semantics. They check the job
logic, not Postgres locking. The integration tests check locking, `SKIP LOCKED` claims, and
advisory locks against a real database.

**Not yet run.** The first real run of `npm test` will show whether the code is correct.
