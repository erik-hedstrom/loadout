import type { Mailer, OutgoingEmail } from '../src/email/mailer.js';
import { MailerError } from '../src/email/mailer.js';
import { isEligible, type InvoiceForEligibility } from '../src/overdue/eligibility.js';
import type { Logger } from '../src/overdue/job.js';
import type { Candidate, Claim, ClaimRequest, ReminderStore } from '../src/overdue/ports.js';

/** Controllable clock. */
export class Clock {
  t: Date;
  constructor(start: string) {
    this.t = new Date(start);
  }
  now = (): Date => new Date(this.t.getTime());
  advance(ms: number): void {
    this.t = new Date(this.t.getTime() + ms);
  }
}

export interface FakeInvoice extends InvoiceForEligibility {
  id: string;
  number: string;
  currency: string;
  customerName: string | null;
}

interface Row {
  status: 'sending' | 'sent' | 'failed' | 'gave_up' | 'skipped';
  attempts: number;
  token: string | null;
  leaseExpiresAt: Date | null;
  nextAttemptAt: Date | null;
  providerMessageId: string | null;
}

/**
 * In-memory ReminderStore with the same semantics as PostgresReminderStore.
 * Each method body is synchronous, so it is atomic with respect to other
 * async callers. That matches what the row lock and PK give in Postgres.
 */
export class FakeStore implements ReminderStore {
  readonly rows = new Map<string, Row>();
  /** Number of upcoming markSent calls that should throw (simulates a DB failure after a send). */
  failMarkSent = 0;

  constructor(
    public invoices: FakeInvoice[],
    private readonly clock: Clock,
  ) {}

  private invoice(id: string): FakeInvoice | undefined {
    return this.invoices.find((i) => i.id === id);
  }

  private claimable(r: Row | undefined, now: Date, maxAttempts: number): boolean {
    if (!r) return true;
    if (r.attempts >= maxAttempts) return false;
    if (r.status === 'failed') return r.nextAttemptAt !== null && r.nextAttemptAt <= now;
    if (r.status === 'sending') return r.leaseExpiresAt !== null && r.leaseExpiresAt <= now;
    return false;
  }

  async findCandidates(q: { asOf: Date; now: Date; limit: number; maxAttempts: number }): Promise<Candidate[]> {
    return this.invoices
      .filter((i) => isEligible(i, q.asOf) && this.claimable(this.rows.get(i.id), q.now, q.maxAttempts))
      .sort((a, b) => (a.dueDate === b.dueDate ? (a.id < b.id ? -1 : 1) : a.dueDate < b.dueDate ? -1 : 1))
      .slice(0, q.limit)
      .map((i) => ({
        invoiceId: i.id,
        invoiceNumber: i.number,
        amountDueCents: i.amountDueCents,
        currency: i.currency,
        dueDate: i.dueDate,
        timezone: i.timezone,
        customerEmail: i.customerEmail as string,
        customerName: i.customerName,
      }));
  }

  async claim(req: ClaimRequest): Promise<Claim | null> {
    const inv = this.invoice(req.invoiceId);
    if (!inv || !isEligible(inv, req.asOf)) return null;

    const existing = this.rows.get(req.invoiceId);
    if (!existing) {
      this.rows.set(req.invoiceId, {
        status: 'sending',
        attempts: 1,
        token: req.token,
        leaseExpiresAt: req.leaseUntil,
        nextAttemptAt: null,
        providerMessageId: null,
      });
      return { invoiceId: req.invoiceId, token: req.token, attempt: 1 };
    }
    if (!this.claimable(existing, req.now, req.maxAttempts)) return null;

    existing.status = 'sending';
    existing.attempts += 1;
    existing.token = req.token;
    existing.leaseExpiresAt = req.leaseUntil;
    return { invoiceId: req.invoiceId, token: req.token, attempt: existing.attempts };
  }

  async markSent(q: { invoiceId: string; token: string; providerMessageId: string; now: Date }): Promise<boolean> {
    if (this.failMarkSent > 0) {
      this.failMarkSent--;
      throw new Error('simulated database failure while recording sent');
    }
    const r = this.rows.get(q.invoiceId);
    if (!r || r.token !== q.token || r.status !== 'sending') return false;
    r.status = 'sent';
    r.token = null;
    r.leaseExpiresAt = null;
    r.providerMessageId = q.providerMessageId;
    return true;
  }

  async markFailed(q: {
    invoiceId: string;
    token: string;
    error: string;
    now: Date;
    retryAt: Date | null;
  }): Promise<boolean> {
    const r = this.rows.get(q.invoiceId);
    if (!r || r.token !== q.token || r.status !== 'sending') return false;
    r.status = q.retryAt ? 'failed' : 'gave_up';
    r.token = null;
    r.leaseExpiresAt = null;
    r.nextAttemptAt = q.retryAt;
    return true;
  }

  async baseline(q: { asOf: Date; now: Date }): Promise<number> {
    let n = 0;
    for (const inv of this.invoices) {
      if (this.rows.has(inv.id) || !isEligible(inv, q.asOf)) continue;
      this.rows.set(inv.id, {
        status: 'skipped',
        attempts: 0,
        token: null,
        leaseExpiresAt: null,
        nextAttemptAt: null,
        providerMessageId: null,
      });
      n++;
    }
    return n;
  }
}

/**
 * Fake mail provider. `delivered` is what the customer actually received.
 * With dedupeByKey=true it behaves like a provider that honours idempotency keys.
 */
export class FakeMailer implements Mailer {
  readonly attempts: OutgoingEmail[] = [];
  readonly delivered: OutgoingEmail[] = [];
  /** Errors to throw on the next calls, in order. */
  queuedErrors: Error[] = [];
  private readonly idsByKey = new Map<string, string>();

  constructor(
    private readonly opts: { dedupeByKey: boolean; delayMs?: number; sleep?: (ms: number) => Promise<void> },
  ) {}

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    this.attempts.push(email);
    if (this.opts.delayMs) await new Promise((r) => setTimeout(r, this.opts.delayMs));

    const queued = this.queuedErrors.shift();
    if (queued) throw queued;

    if (this.opts.dedupeByKey && this.idsByKey.has(email.idempotencyKey)) {
      return { messageId: this.idsByKey.get(email.idempotencyKey) as string };
    }
    const id = `msg_${this.delivered.length + 1}`;
    this.delivered.push(email);
    this.idsByKey.set(email.idempotencyKey, id);
    return { messageId: id };
  }
}

export const transientError = (msg = 'provider 503'): Error => new MailerError(msg, true);
export const permanentError = (msg = 'invalid recipient'): Error => new MailerError(msg, false);

export function silentLogger(): Logger & { entries: { level: string; msg: string }[] } {
  const entries: { level: string; msg: string }[] = [];
  return {
    entries,
    info: (msg) => entries.push({ level: 'info', msg }),
    warn: (msg) => entries.push({ level: 'warn', msg }),
    error: (msg) => entries.push({ level: 'error', msg }),
  };
}

export const sampleInvoice = (over: Partial<FakeInvoice> = {}): FakeInvoice => ({
  id: 'inv-1',
  number: 'INV-1001',
  status: 'open',
  amountDueCents: 125_000,
  currency: 'USD',
  dueDate: '2026-12-23',
  timezone: 'America/New_York',
  customerEmail: 'ada.sample@example.com',
  customerName: 'Ada Sample',
  ...over,
});
