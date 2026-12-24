import type { Pool } from 'pg';
import type { Candidate, Claim, ClaimRequest, ReminderStore } from './ports.js';

/**
 * Mirrors isEligible() in eligibility.ts. $p is the placeholder holding the asOf instant.
 * Overdue is computed in the database as: local calendar date in the account's timezone > due_date.
 */
function eligibleSql(asOfParam: string): string {
  return `
    i.status = 'open'
    AND i.amount_due_cents > 0
    AND c.email IS NOT NULL AND btrim(c.email) <> ''
    AND i.due_date < ((CAST(${asOfParam} AS timestamptz) AT TIME ZONE a.timezone))::date`;
}

// Assumed table and column names. Adjust to the real schema.
const FROM_INVOICES = `
  FROM invoices i
  JOIN accounts a ON a.id = i.account_id
  JOIN customers c ON c.id = i.customer_id`;

interface CandidateRow {
  invoice_id: string;
  invoice_number: string;
  amount_due_cents: string; // bigint comes back as string
  currency: string;
  due_date: string;
  timezone: string;
  customer_email: string;
  customer_name: string | null;
}

export class PostgresReminderStore implements ReminderStore {
  constructor(private readonly pool: Pool) {}

  async findCandidates(q: {
    asOf: Date;
    now: Date;
    limit: number;
    maxAttempts: number;
  }): Promise<Candidate[]> {
    const { rows } = await this.pool.query<CandidateRow>(
      `SELECT i.id AS invoice_id,
              i.number AS invoice_number,
              i.amount_due_cents,
              i.currency,
              i.due_date::text AS due_date,
              a.timezone,
              c.email AS customer_email,
              c.name AS customer_name
       ${FROM_INVOICES}
       LEFT JOIN overdue_reminders r ON r.invoice_id = i.id
       WHERE ${eligibleSql('$1')}
         AND (
               r.invoice_id IS NULL
            OR (r.status = 'failed'  AND r.next_attempt_at <= $2 AND r.attempts < $3)
            OR (r.status = 'sending' AND r.lease_expires_at <= $2 AND r.attempts < $3)
         )
       ORDER BY i.due_date, i.id
       LIMIT $4`,
      [q.asOf, q.now, q.maxAttempts, q.limit],
    );

    return rows.map((r) => ({
      invoiceId: r.invoice_id,
      invoiceNumber: r.invoice_number,
      amountDueCents: Number(r.amount_due_cents),
      currency: r.currency.trim(),
      dueDate: r.due_date,
      timezone: r.timezone,
      customerEmail: r.customer_email,
      customerName: r.customer_name,
    }));
  }

  /**
   * Transaction:
   *  1. Lock the invoice row (serialises concurrent claims for the same invoice) and re-check eligibility.
   *  2. Insert a new reminder row in 'sending', or take over a claimable existing row.
   * The primary key on overdue_reminders.invoice_id is the final guard against duplicates.
   */
  async claim(req: ClaimRequest): Promise<Claim | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const locked = await client.query(
        `SELECT i.id
         ${FROM_INVOICES}
         WHERE i.id = $1 AND ${eligibleSql('$2')}
         FOR UPDATE OF i`,
        [req.invoiceId, req.asOf],
      );
      if (locked.rowCount === 0) {
        await client.query('ROLLBACK');
        return null;
      }

      const inserted = await client.query<{ attempts: number }>(
        `INSERT INTO overdue_reminders
           (invoice_id, status, attempts, lease_token, lease_expires_at, created_at, updated_at)
         VALUES ($1, 'sending', 1, $2, $3, $4, $4)
         ON CONFLICT (invoice_id) DO NOTHING
         RETURNING attempts`,
        [req.invoiceId, req.token, req.leaseUntil, req.now],
      );

      let attempt: number;
      if (inserted.rowCount === 1) {
        attempt = 1;
      } else {
        // Existing row: take over only if it is failed and due for retry, or sending with an expired lease.
        const taken = await client.query<{ attempts: number }>(
          `UPDATE overdue_reminders
              SET status = 'sending',
                  attempts = attempts + 1,
                  lease_token = $2,
                  lease_expires_at = $3,
                  updated_at = $4
            WHERE invoice_id = $1
              AND attempts < $5
              AND ((status = 'failed'  AND next_attempt_at <= $4)
                OR (status = 'sending' AND lease_expires_at <= $4))
           RETURNING attempts`,
          [req.invoiceId, req.token, req.leaseUntil, req.now, req.maxAttempts],
        );
        if (taken.rowCount !== 1) {
          await client.query('ROLLBACK');
          return null;
        }
        attempt = taken.rows[0].attempts;
      }

      await client.query('COMMIT');
      return { invoiceId: req.invoiceId, token: req.token, attempt };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async markSent(q: {
    invoiceId: string;
    token: string;
    providerMessageId: string;
    now: Date;
  }): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE overdue_reminders
          SET status = 'sent',
              sent_at = $3,
              provider_message_id = $4,
              lease_token = NULL,
              lease_expires_at = NULL,
              next_attempt_at = NULL,
              last_error = NULL,
              updated_at = $3
        WHERE invoice_id = $1 AND lease_token = $2 AND status = 'sending'`,
      [q.invoiceId, q.token, q.now, q.providerMessageId],
    );
    return res.rowCount === 1;
  }

  async markFailed(q: {
    invoiceId: string;
    token: string;
    error: string;
    now: Date;
    retryAt: Date | null;
  }): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE overdue_reminders
          SET status = $3,
              next_attempt_at = $4,
              last_error = $5,
              lease_token = NULL,
              lease_expires_at = NULL,
              updated_at = $6
        WHERE invoice_id = $1 AND lease_token = $2 AND status = 'sending'`,
      [q.invoiceId, q.token, q.retryAt ? 'failed' : 'gave_up', q.retryAt, truncate(q.error), q.now],
    );
    return res.rowCount === 1;
  }

  async baseline(q: { asOf: Date; now: Date }): Promise<number> {
    const res = await this.pool.query(
      `INSERT INTO overdue_reminders
         (invoice_id, status, attempts, last_error, created_at, updated_at)
       SELECT i.id, 'skipped', 0,
              'baseline: already overdue when reminder job was enabled',
              CAST($2 AS timestamptz), CAST($2 AS timestamptz)
       ${FROM_INVOICES}
       WHERE ${eligibleSql('$1')}
       ON CONFLICT (invoice_id) DO NOTHING`,
      [q.asOf, q.now],
    );
    return res.rowCount ?? 0;
  }
}

function truncate(s: string): string {
  return s.length > 1000 ? `${s.slice(0, 1000)}…` : s;
}
