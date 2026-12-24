import { localDate } from './eligibility.js';
import { MailError } from './mailer.js';

export function idempotencyKeyFor(reminderId) {
  return `overdue-reminder-${reminderId}`;
}

export function buildReminder(r) {
  return {
    to: r.email,
    subject: `Invoice ${r.number} is overdue`,
    text:
      `Hello,\n\nInvoice ${r.number} (amount due ${(r.amountDueCents / 100).toFixed(2)}) ` +
      `was due on ${r.dueDate} and is still unpaid. ` +
      `Please arrange payment at your earliest convenience.\n`,
  };
}

/**
 * One scheduled run. Safe to start while another run is active (it exits as
 * 'skipped') and safe to repeat (already-sent invoices are never selected again).
 *
 * Flow:
 *  1. Take a run-level lock (advisory lock in Postgres).
 *  2. Create a reminder row for each eligible overdue invoice (ON CONFLICT DO NOTHING).
 *  3. Mark pending rows whose invoice is no longer eligible as 'skipped'.
 *  4. Claim a batch of rows under a lease (FOR UPDATE SKIP LOCKED in Postgres).
 *  5. Send each email with an idempotency key derived from the reminder row id.
 *  6. Record 'sent', or record the failure and schedule a retry.
 */
export async function runOverdueReminders(opts) {
  const {
    store,
    mailer,
    clock,
    owner,
    timeZone = 'UTC',
    batchSize = 50,
    leaseSeconds = 300,
    maxAttempts = 5,
    retryBaseSeconds = 900,
    recordAttempts = 3,
    logger = console,
  } = opts;
  if (!owner) throw new Error('owner is required');

  const release = await store.tryAcquireRunLock();
  if (!release) return { status: 'skipped', reason: 'another run holds the lock' };

  const report = {
    status: 'ok',
    enqueued: 0,
    skipped: 0,
    claimed: 0,
    sent: 0,
    retried: 0,
    failed: 0,
    recordErrors: 0,
  };

  const deliver = async (r) => {
    let accepted;
    try {
      accepted = await mailer.send({
        idempotencyKey: idempotencyKeyFor(r.reminderId),
        ...buildReminder(r),
      });
    } catch (err) {
      const retryable = err instanceof MailError ? err.retryable : true;
      const giveUp = !retryable || r.attempts >= maxAttempts;
      const delayMs = retryBaseSeconds * 1000 * 2 ** (r.attempts - 1);
      await store.markFailed(r.reminderId, owner, {
        error: err.message,
        giveUp,
        retryAt: new Date(clock.now().getTime() + delayMs),
      });
      if (giveUp) report.failed++;
      else report.retried++;
      return;
    }

    // The provider accepted the email. Record that, retrying the write briefly.
    // If every write fails, the row stays 'sending' until its lease expires, and
    // the next run resends with the same idempotency key (see README risk notes).
    let recorded = false;
    let lastError;
    for (let i = 0; i < recordAttempts; i++) {
      try {
        recorded = await store.markSent(r.reminderId, owner, accepted.messageId);
        break;
      } catch (err) {
        lastError = err;
      }
    }
    if (recorded) {
      report.sent++;
    } else {
      report.recordErrors++;
      logger.error(
        `reminder ${r.reminderId}: provider accepted (messageId ${accepted.messageId}) ` +
          `but it was not recorded: ${lastError?.message ?? 'lease lost to another run'}`,
      );
    }
  };

  try {
    const today = localDate(clock.now(), timeZone);
    report.enqueued = await store.enqueueOverdue(today);
    report.skipped = await store.skipIneligible(today);
    const batch = await store.claimBatch({ today, limit: batchSize, owner, leaseSeconds, maxAttempts });
    report.claimed = batch.length;

    for (const r of batch) {
      try {
        await deliver(r);
      } catch (err) {
        // Database failure while recording an outcome. The lease will expire
        // and the row will be reclaimed. Keep going with the rest of the batch.
        report.recordErrors++;
        logger.error(`reminder ${r.reminderId}: could not record outcome: ${err.message}`);
      }
    }
  } finally {
    await release();
  }
  return report;
}
