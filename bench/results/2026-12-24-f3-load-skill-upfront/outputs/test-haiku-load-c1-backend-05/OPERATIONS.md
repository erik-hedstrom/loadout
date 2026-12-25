# Overdue invoice reminders: operations

## What the job does

Once per invoice, the first time it becomes overdue, the job emails the customer a reminder.
The reminder is recorded in `overdue_reminders` (one row per invoice, enforced by a primary key),
so the invoice is never reminded twice, including after failures and retries.

**Assumed policy:** one reminder per invoice, sent when it becomes overdue. No second or escalation
reminders. If you want escalation (e.g. day 7, day 30), the primary key must become
`(invoice_id, kind)`. Tell me and I'll change it.

## Status: what has and has not been verified

- **Not run.** This folder was empty and shell execution was not available in the session that
  wrote it. `npm install`, `npm run build`, and `npm test` have **not** been executed. Run them first.
- **Schema is assumed.** `sample/assumed-schema.sql` is my guess at the invoice model. Check every
  item in the table below against the real code before running anything.
- Nothing has touched a real database or sent any email.

## Assumptions to confirm against the real project

| Topic | Assumed | Where it matters |
|---|---|---|
| Invoice statuses | `draft`, `open`, `paid`, `void`. Only `open` is collectible. | `eligibility.ts`, `postgresStore.ts` (`status = 'open'`). Add `canceled` / `uncollectible` checks if they exist. |
| Due date type | `DATE`, a calendar day in the account's timezone | `i.due_date < local_today` |
| Overdue boundary | Overdue from **local midnight of the day after** the due date. The due date itself is not overdue. | Both implementations. Tested in `eligibility.test.ts`. |
| Timezone source | `accounts.timezone` (IANA name). Per-account, not per-customer. | Postgres: `AT TIME ZONE a.timezone` |
| Money | `amount_due_cents` as `bigint`, 2 decimal places | Email formatting, eligibility (`> 0`) |
| Partial payments | Remaining balance is in `amount_due_cents`, so `> 0` means still owed | Eligibility |
| Customer email | `customers.email`, nullable. Missing email means ineligible, and the invoice is retried if an email is added later. | Eligibility |
| Opt-outs / suppression list | None. Dunning is treated as transactional. | **Check this.** If you have marketing opt-outs or bounce suppression, add a condition to `eligibleSql`. |

If the real schema differs, change `eligibleSql()` and `FROM_INVOICES` in `src/overdue/postgresStore.ts`,
and `isEligible()` in `src/overdue/eligibility.ts`. Keep the two in step. The integration test checks that they agree.

## Setup

1. `npm install`
2. `npm run build`
3. `npm test` (unit tests always run). Integration tests run only if `TEST_DATABASE_URL` is set, and only
   against a **disposable** database whose name ends in `_test`. The suite drops and recreates tables.
   ```
   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/invoices_test npm test
   ```

## Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Production Postgres |
| `RESEND_API_KEY` | Mail provider key (not needed for `--dry-run`) |
| `MAIL_FROM` | Sender address, for example `Billing <billing@yourdomain.example>` |

## Approval gates (do these in order, and get sign-off at each step)

1. **Migration.** Apply `migrations/001_overdue_reminders.sql` to the real database. It only creates a new
   table and index and does not modify invoices. Confirm before applying.
2. **Dry run.** `node dist/jobs/sendOverdueReminders.js --dry-run`. Lists who would be emailed. Review the
   list with the team. Nothing is written or sent.
3. **Baseline (important).** Before enabling the schedule, run
   `node dist/jobs/sendOverdueReminders.js --baseline`. This marks every invoice **already** overdue as
   `skipped` without emailing anyone. Without this step, the first live run would email the entire
   existing overdue backlog at once. Confirm that is what you want. If you would rather send to the backlog,
   skip this step and expect a burst of emails.
4. **Single live run, then schedule.** Run once manually, check the logs and the table, then enable the schedule.

## Scheduling

The job is a one-shot process. It is safe to run every 10 to 15 minutes. Overlapping runs are handled in two
layers:

- A session-level Postgres advisory lock (`overdue-reminders`) makes a second run exit immediately if one is
  already running.
- Per-invoice claims with leases and fencing tokens in the database. These protect correctness even if the
  advisory lock is bypassed, for example by a manual run.

Examples (adapt to the project's scheduler):

```cron
# cron, every 15 minutes
*/15 * * * * cd /srv/overdue-reminders && . ./.env && node dist/jobs/sendOverdueReminders.js >> /var/log/overdue-reminders.log 2>&1
```

Windows Task Scheduler (if the job runs on this machine): run `node dist\jobs\sendOverdueReminders.js` every
15 minutes, with "Do not start a new instance" enabled.

Timing: the reminder goes out at the first run after local midnight of the day after the due date, so up to
15 minutes late. That is fine for reminders. Do not schedule it to run "exactly at midnight".

Exit codes: `0` OK, including "lock held, skipped". `1` if any invoice had an unexpected error or if a send
succeeded but could not be recorded. Alert on `1`.

## How it stays safe

### Duplicate prevention
- `overdue_reminders.invoice_id` is the primary key. The database enforces one row per invoice.
- A claim is taken in a transaction that locks the invoice row (`FOR UPDATE`) and re-checks eligibility. So a
  paid or voided invoice is not emailed even if it was listed as a candidate earlier.
- The claim has a lease (`lease_expires_at`, default 10 minutes). Only the holder of the matching
  `lease_token` can record an outcome (fencing). A paused worker that wakes up after its lease was taken
  over cannot overwrite the newer state.
- The provider call uses a stable `Idempotency-Key` per invoice (`overdue-reminder:<invoiceId>`), reused on
  every retry.

### Send succeeded, but recording failed
This is the one case where the database and the provider can disagree. The job handles it like this:

1. The send returns a provider message ID. The job immediately calls `markSent` up to 3 times, with short
   delays.
2. If all 3 fail (for example, the database is down), the row stays in `sending`. The lease expires after
   10 minutes. The next run reclaims it and sends again **with the same idempotency key**. A provider that
   honours the key does not deliver a second copy.
3. If the process crashes between the provider accepting the email and the database update, the result is
   the same as (2).

### Remaining duplicate-delivery risk
Be clear about these. They are not fully prevented.

| Risk | When it happens | Mitigation |
|---|---|---|
| Provider does not honour idempotency keys | Only when step 2 or 3 above happens | Confirm your provider's behaviour. If it has no idempotency support, duplicates can occur in these rare cases. Expect at most one duplicate per affected invoice, and only after a database outage or crash during the send. |
| Idempotency window expires before the retry | Retries are spread over about 4 hours (15 m, 30 m, 1 h, 2 h). Some providers keep keys for 24 h, others for less. | Check the provider's window. Keep total retry time well inside it. |
| Lease expires while the original send is still in flight | Send takes longer than `leaseMs` (10 min). Timeout is 20 s, so this should not happen normally. | Keep `leaseMs` well above the mailer timeout. |
| Invoice paid in the seconds between claim and send | Customer pays while the job is sending | Unavoidable without provider-side cancellation. Narrow window. Recheck happens at claim time only. |
| Customer receives a reminder for an invoice they already paid through an offline method | Payment recorded late in the system | Out of scope for this job. Confirm the payment process records payments promptly. |

If a provider's idempotency support is not acceptable for your risk tolerance, the next step is a
provider-side deduplication check (search for a message tagged with the invoice ID before sending). That adds
an extra API call per email. I haven't built it.

### Failures
- **Transient** (network error, timeout, 429, 5xx): retried with backoff (15 min, 30 min, 1 h, 2 h). Up to 5
  attempts in total (`maxAttempts`).
- **Permanent** (4xx other than 429, for example an invalid address): `gave_up` immediately.
- **Max attempts reached:** `gave_up`.
- `gave_up` is terminal. A human must decide whether to fix the email address and reset the row (see below).

## Monitoring

Alert on:
- Any run exiting with code `1`.
- `gave_up` rows appearing (someone should look).
- `sending` rows whose lease expired more than an hour ago. These mean the process died mid-run, or a
  recording repeatedly failed. The next run will reclaim them, but they should not sit for long.

Useful queries:

```sql
-- Counts by status
SELECT status, count(*) FROM overdue_reminders GROUP BY status;

-- Stuck claims
SELECT invoice_id, attempts, lease_expires_at, last_error
FROM overdue_reminders
WHERE status = 'sending' AND lease_expires_at < now() - interval '1 hour';

-- Needs review
SELECT invoice_id, attempts, last_error, updated_at
FROM overdue_reminders WHERE status = 'gave_up' ORDER BY updated_at DESC;
```

To retry a `gave_up` reminder after fixing the customer's address, a human should update the row. Do this only
after confirming with the team that the email should go out, because it will be sent once:

```sql
UPDATE overdue_reminders
SET status = 'failed', attempts = 0, next_attempt_at = now(), last_error = 'manually reset'
WHERE invoice_id = '<id>' AND status = 'gave_up';
```

## Files

| Path | Purpose |
|---|---|
| `migrations/001_overdue_reminders.sql` | New table. No changes to existing tables. |
| `src/overdue/eligibility.ts` | Reference eligibility rules and timezone date logic |
| `src/overdue/ports.ts` | Store interface |
| `src/overdue/job.ts` | Run loop, claim, send, record, retry policy |
| `src/overdue/postgresStore.ts` | Postgres implementation of the store |
| `src/email/mailer.ts` | Mailer interface and Resend adapter (verify the idempotency header against current docs) |
| `src/jobs/sendOverdueReminders.ts` | CLI entry point, advisory lock, flags |
| `tests/` | Unit tests (eligibility, job behaviour) and Postgres integration tests |
| `sample/assumed-schema.sql` | Assumed invoice schema and sample rows, for local use only |
