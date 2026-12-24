import { ELIGIBLE_STATUS } from './eligibility.js';

// Must match the eligibility rules in eligibility.js. $1 is the local date (YYYY-MM-DD).
const ELIGIBLE_SQL = `
  i.status = '${ELIGIBLE_STATUS}'
  AND i.amount_due_cents > 0
  AND i.due_date < $1::date
  AND c.email IS NOT NULL
  AND btrim(c.email) <> ''`;

// Session-level advisory lock id for the whole run. Released automatically if the
// connection dies, so a crashed run cannot block future runs.
export const RUN_LOCK_KEY = 7313001;

/**
 * Postgres implementation of the store used by runOverdueReminders.
 * `pool` is a `pg` Pool. Tests pass a disposable database.
 */
export function createPostgresStore({ pool }) {
  return {
    async tryAcquireRunLock() {
      const client = await pool.connect();
      let acquired;
      try {
        const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [RUN_LOCK_KEY]);
        acquired = rows[0].ok;
      } catch (err) {
        client.release(true);
        throw err;
      }
      if (!acquired) {
        client.release();
        return null;
      }
      return async () => {
        try {
          await client.query('SELECT pg_advisory_unlock($1)', [RUN_LOCK_KEY]);
        } finally {
          client.release();
        }
      };
    },

    async enqueueOverdue(today) {
      const { rowCount } = await pool.query(
        `INSERT INTO invoice_reminders (invoice_id, kind)
         SELECT i.id, 'overdue'
         FROM invoices i JOIN customers c ON c.id = i.customer_id
         WHERE ${ELIGIBLE_SQL}
         ON CONFLICT (invoice_id, kind) DO NOTHING`,
        [today],
      );
      return rowCount;
    },

    async skipIneligible(today) {
      const { rowCount } = await pool.query(
        `UPDATE invoice_reminders r
         SET status = 'skipped', last_error = 'invoice no longer eligible',
             lease_owner = NULL, lease_expires_at = NULL, updated_at = now()
         FROM invoices i JOIN customers c ON c.id = i.customer_id
         WHERE i.id = r.invoice_id
           AND r.kind = 'overdue'
           AND (r.status = 'pending' OR (r.status = 'sending' AND r.lease_expires_at < now()))
           AND NOT (${ELIGIBLE_SQL})`,
        [today],
      );
      return rowCount;
    },

    async claimBatch({ today, limit, owner, leaseSeconds, maxAttempts }) {
      const { rows } = await pool.query(
        `WITH candidate AS (
           SELECT r.id
           FROM invoice_reminders r
           JOIN invoices i ON i.id = r.invoice_id
           JOIN customers c ON c.id = i.customer_id
           WHERE r.kind = 'overdue'
             AND r.attempts < $3
             AND ((r.status = 'pending' AND r.next_attempt_at <= now())
               OR (r.status = 'sending' AND r.lease_expires_at < now()))
             AND ${ELIGIBLE_SQL}
           ORDER BY r.next_attempt_at, r.id
           LIMIT $2
           FOR UPDATE OF r SKIP LOCKED
         ),
         claimed AS (
           UPDATE invoice_reminders r
           SET status = 'sending',
               attempts = r.attempts + 1,
               lease_owner = $4,
               lease_expires_at = now() + make_interval(secs => $5),
               updated_at = now()
           FROM candidate
           WHERE r.id = candidate.id
           RETURNING r.id, r.invoice_id, r.attempts
         )
         SELECT claimed.id AS reminder_id, claimed.attempts,
                i.number, i.amount_due_cents, to_char(i.due_date, 'YYYY-MM-DD') AS due_date,
                cu.email
         FROM claimed
         JOIN invoices i ON i.id = claimed.invoice_id
         JOIN customers cu ON cu.id = i.customer_id
         ORDER BY claimed.id`,
        [today, limit, maxAttempts, owner, leaseSeconds],
      );
      return rows.map((row) => ({
        reminderId: Number(row.reminder_id),
        attempts: row.attempts,
        number: row.number,
        amountDueCents: Number(row.amount_due_cents),
        dueDate: row.due_date,
        email: row.email,
      }));
    },

    // Fenced on lease_owner: if another run reclaimed the row after our lease
    // expired, this write does nothing and returns false.
    async markSent(reminderId, owner, messageId) {
      const { rowCount } = await pool.query(
        `UPDATE invoice_reminders
         SET status = 'sent', sent_at = now(), provider_message_id = $2,
             lease_owner = NULL, lease_expires_at = NULL, last_error = NULL, updated_at = now()
         WHERE id = $1 AND status = 'sending' AND lease_owner = $3`,
        [reminderId, messageId, owner],
      );
      return rowCount > 0;
    },

    async markFailed(reminderId, owner, { error, giveUp, retryAt }) {
      const { rowCount } = await pool.query(
        `UPDATE invoice_reminders
         SET status = CASE WHEN $4::boolean THEN 'failed' ELSE 'pending' END,
             next_attempt_at = $5::timestamptz, last_error = $2,
             lease_owner = NULL, lease_expires_at = NULL, updated_at = now()
         WHERE id = $1 AND status = 'sending' AND lease_owner = $3`,
        [reminderId, error, owner, giveUp, retryAt],
      );
      return rowCount > 0;
    },
  };
}
