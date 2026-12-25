/**
 * Ports between the job logic and persistence. The job depends only on this
 * interface, so tests can use an in-memory store while production uses Postgres.
 */

export interface Candidate {
  invoiceId: string;
  invoiceNumber: string;
  amountDueCents: number;
  currency: string;
  /** 'YYYY-MM-DD' */
  dueDate: string;
  timezone: string;
  customerEmail: string;
  customerName: string | null;
}

export interface Claim {
  invoiceId: string;
  /** Fencing token. Only the holder of the current token may record an outcome. */
  token: string;
  /** Delivery attempt number for this invoice, starting at 1. */
  attempt: number;
}

export interface ClaimRequest {
  invoiceId: string;
  token: string;
  /** The instant used for eligibility (the run's clock). */
  asOf: Date;
  /** Time the claim is taken. */
  now: Date;
  leaseUntil: Date;
  maxAttempts: number;
}

export interface ReminderStore {
  /** Eligible invoices that have no reminder yet, or whose reminder is claimable. */
  findCandidates(q: {
    asOf: Date;
    now: Date;
    limit: number;
    maxAttempts: number;
  }): Promise<Candidate[]>;

  /**
   * Atomically re-checks eligibility and takes the reminder claim.
   * Returns null if the invoice is no longer eligible or someone else holds a
   * live claim, or the reminder is terminal.
   */
  claim(req: ClaimRequest): Promise<Claim | null>;

  /** Returns false if the claim was no longer held (lease lost or token mismatch). */
  markSent(q: {
    invoiceId: string;
    token: string;
    providerMessageId: string;
    now: Date;
  }): Promise<boolean>;

  /** retryAt = null means terminal 'gave_up'. */
  markFailed(q: {
    invoiceId: string;
    token: string;
    error: string;
    now: Date;
    retryAt: Date | null;
  }): Promise<boolean>;

  /**
   * Marks every currently eligible invoice without a reminder row as 'skipped'.
   * Used once, before enabling the job, so existing overdue backlog is not emailed.
   */
  baseline(q: { asOf: Date; now: Date }): Promise<number>;
}
