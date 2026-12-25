import { MailerError, type Mailer, type OutgoingEmail } from '../email/mailer.js';
import type { Candidate, ReminderStore } from './ports.js';

export interface Logger {
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

export interface JobConfig {
  /** Max invoices processed per run. */
  batchSize: number;
  /**
   * How long a claim is held. Must be greater than the mailer timeout plus the
   * time needed to record the outcome, so a live worker is not overtaken.
   */
  leaseMs: number;
  /** Total delivery attempts per invoice before 'gave_up'. */
  maxAttempts: number;
  /** In-process retries when recording 'sent' fails after a successful send. */
  markSentRetries: number;
  /** If true: read candidates and log them. No claims, no sends, no writes. */
  dryRun: boolean;
}

export interface JobDeps {
  store: ReminderStore;
  mailer: Mailer;
  log: Logger;
  now: () => Date;
  newToken: () => string;
  sleep: (ms: number) => Promise<void>;
}

export interface RunSummary {
  candidates: number;
  claimed: number;
  sent: number;
  retryScheduled: number;
  gaveUp: number;
  /** Email was accepted by the provider but the 'sent' state could not be recorded. */
  recordingFailed: number;
  /** Invoice-level unexpected errors. The run continues past them. */
  errors: number;
}

const FIFTEEN_MINUTES = 15 * 60_000;
const SIX_HOURS = 6 * 3_600_000;

/** Retry delay after failed attempt number `attempt` (1-based): 15m, 30m, 1h, 2h, ... capped at 6h. */
export function backoffMs(attempt: number): number {
  return Math.min(FIFTEEN_MINUTES * 2 ** (attempt - 1), SIX_HOURS);
}

export function buildOverdueEmail(c: Candidate, idempotencyKey: string): OutgoingEmail {
  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: c.currency,
  }).format(c.amountDueCents / 100);

  return {
    to: c.customerEmail,
    subject: `Invoice ${c.invoiceNumber} is overdue`,
    text: [
      `Hello${c.customerName ? ` ${c.customerName}` : ''},`,
      '',
      `Invoice ${c.invoiceNumber} for ${amount} was due on ${c.dueDate} and is still unpaid.`,
      '',
      "If you've already paid, please ignore this message.",
    ].join('\n'),
    idempotencyKey,
  };
}

export async function runOverdueReminders(deps: JobDeps, cfg: JobConfig): Promise<RunSummary> {
  const { store, log } = deps;
  const runAt = deps.now();
  const summary: RunSummary = {
    candidates: 0,
    claimed: 0,
    sent: 0,
    retryScheduled: 0,
    gaveUp: 0,
    recordingFailed: 0,
    errors: 0,
  };

  const candidates = await store.findCandidates({
    asOf: runAt,
    now: runAt,
    limit: cfg.batchSize,
    maxAttempts: cfg.maxAttempts,
  });
  summary.candidates = candidates.length;

  if (cfg.dryRun) {
    for (const c of candidates) {
      log.info('dry-run: would send overdue reminder', { invoiceId: c.invoiceId, invoiceNumber: c.invoiceNumber });
    }
    log.info('dry-run complete', { ...summary });
    return summary;
  }

  for (const c of candidates) {
    try {
      await processCandidate(c, deps, cfg, summary);
    } catch (err) {
      summary.errors++;
      log.error('unexpected error processing overdue reminder', { invoiceId: c.invoiceId, error: describe(err) });
    }
  }

  log.info('overdue reminder run complete', { ...summary });
  return summary;
}

async function processCandidate(
  c: Candidate,
  deps: JobDeps,
  cfg: JobConfig,
  summary: RunSummary,
): Promise<void> {
  const { store, mailer, log } = deps;

  // 1. Claim. This re-checks eligibility and takes a lease, so two overlapping runs cannot both send.
  const claimAt = deps.now();
  const claim = await store.claim({
    invoiceId: c.invoiceId,
    token: deps.newToken(),
    asOf: claimAt,
    now: claimAt,
    leaseUntil: new Date(claimAt.getTime() + cfg.leaseMs),
    maxAttempts: cfg.maxAttempts,
  });
  if (!claim) {
    log.info('skipped: no longer eligible or claimed elsewhere', { invoiceId: c.invoiceId });
    return;
  }
  summary.claimed++;

  // 2. Send. The idempotency key is the same on every attempt for this invoice.
  const idempotencyKey = `overdue-reminder:${c.invoiceId}`;
  let sent: { messageId: string };
  try {
    sent = await mailer.send(buildOverdueEmail(c, idempotencyKey));
  } catch (err) {
    const retryable = err instanceof MailerError ? err.retryable : true;
    const retryAt =
      retryable && claim.attempt < cfg.maxAttempts
        ? new Date(deps.now().getTime() + backoffMs(claim.attempt))
        : null;

    const recorded = await store.markFailed({
      invoiceId: c.invoiceId,
      token: claim.token,
      error: describe(err),
      now: deps.now(),
      retryAt,
    });
    if (!recorded) log.warn('failure outcome not recorded: claim was lost', { invoiceId: c.invoiceId });

    if (retryAt) {
      summary.retryScheduled++;
      log.warn('overdue reminder send failed; retry scheduled', { invoiceId: c.invoiceId, attempt: claim.attempt, retryAt: retryAt.toISOString() });
    } else {
      summary.gaveUp++;
      log.error('overdue reminder gave up; needs review', { invoiceId: c.invoiceId, attempt: claim.attempt, error: describe(err) });
    }
    return;
  }

  // 3. Record success. If this fails, the email has already been accepted. See recordSent().
  const recorded = await recordSent(c, claim.token, sent.messageId, idempotencyKey, deps, cfg);
  if (recorded) summary.sent++;
  else summary.recordingFailed++;
}

async function recordSent(
  c: Candidate,
  token: string,
  providerMessageId: string,
  idempotencyKey: string,
  deps: JobDeps,
  cfg: JobConfig,
): Promise<boolean> {
  const { store, log } = deps;

  for (let attempt = 1; attempt <= cfg.markSentRetries; attempt++) {
    try {
      const ok = await store.markSent({
        invoiceId: c.invoiceId,
        token,
        providerMessageId,
        now: deps.now(),
      });
      if (!ok) {
        // The lease expired and another run took over. That run may resend, but it uses the same
        // idempotency key, so a provider with idempotency support will not deliver twice.
        log.error('email sent but claim was lost before recording; relying on idempotency key', {
          invoiceId: c.invoiceId,
          idempotencyKey,
          providerMessageId,
        });
        return false;
      }
      return true;
    } catch (err) {
      log.error('email sent but recording failed; will retry from reminder state after lease expiry', {
        invoiceId: c.invoiceId,
        idempotencyKey,
        providerMessageId,
        recordAttempt: attempt,
        error: describe(err),
      });
      await deps.sleep(250 * attempt);
    }
  }
  return false;
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
