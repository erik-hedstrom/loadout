import { isEligible } from '../../src/eligibility.js';

// In-memory store with the same semantics as postgresStore.js. Each method body
// is synchronous up to its return, so claims are atomic, as row locks make them
// in Postgres. This validates the job logic, not Postgres locking. The integration
// test covers that.
export function createMemoryStore({ clock, invoices, customers }) {
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const invoiceById = new Map(invoices.map((i) => [i.id, i]));
  const rows = new Map(); // invoiceId -> reminder row (one per invoice, kind 'overdue')
  const rowById = new Map();
  let nextId = 1;
  let locked = false;

  const ms = () => clock.now().getTime();
  const leaseExpired = (row) => row.leaseExpiresAt !== null && row.leaseExpiresAt < ms();
  const eligibleFor = (row, today) => {
    const inv = invoiceById.get(row.invoiceId);
    return isEligible(inv, customerById.get(inv.customerId), today);
  };
  const view = (row) => {
    const inv = invoiceById.get(row.invoiceId);
    return {
      reminderId: row.id,
      attempts: row.attempts,
      number: inv.number,
      amountDueCents: inv.amountDueCents,
      dueDate: inv.dueDate,
      email: customerById.get(inv.customerId).email,
    };
  };

  return {
    rows,
    rowById,
    async tryAcquireRunLock() {
      if (locked) return null;
      locked = true;
      return async () => {
        locked = false;
      };
    },
    async enqueueOverdue(today) {
      let n = 0;
      for (const inv of invoiceById.values()) {
        if (rows.has(inv.id)) continue;
        if (!isEligible(inv, customerById.get(inv.customerId), today)) continue;
        const row = {
          id: nextId++,
          invoiceId: inv.id,
          status: 'pending',
          attempts: 0,
          nextAttemptAt: ms(),
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: null,
          messageId: null,
          sentAt: null,
        };
        rows.set(inv.id, row);
        rowById.set(row.id, row);
        n++;
      }
      return n;
    },
    async skipIneligible(today) {
      let n = 0;
      for (const row of rows.values()) {
        const claimable = row.status === 'pending' || (row.status === 'sending' && leaseExpired(row));
        if (!claimable || eligibleFor(row, today)) continue;
        Object.assign(row, {
          status: 'skipped',
          lastError: 'invoice no longer eligible',
          leaseOwner: null,
          leaseExpiresAt: null,
        });
        n++;
      }
      return n;
    },
    async claimBatch({ today, limit, owner, leaseSeconds, maxAttempts }) {
      const picked = [...rows.values()]
        .filter(
          (row) =>
            row.attempts < maxAttempts &&
            ((row.status === 'pending' && row.nextAttemptAt <= ms()) ||
              (row.status === 'sending' && leaseExpired(row))) &&
            eligibleFor(row, today),
        )
        .sort((a, b) => a.nextAttemptAt - b.nextAttemptAt || a.id - b.id)
        .slice(0, limit);
      for (const row of picked) {
        Object.assign(row, {
          status: 'sending',
          attempts: row.attempts + 1,
          leaseOwner: owner,
          leaseExpiresAt: ms() + leaseSeconds * 1000,
        });
      }
      return picked.map(view);
    },
    async markSent(id, owner, messageId) {
      const row = rowById.get(id);
      if (!row || row.status !== 'sending' || row.leaseOwner !== owner) return false;
      Object.assign(row, {
        status: 'sent',
        messageId,
        sentAt: ms(),
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
      });
      return true;
    },
    async markFailed(id, owner, { error, giveUp, retryAt }) {
      const row = rowById.get(id);
      if (!row || row.status !== 'sending' || row.leaseOwner !== owner) return false;
      Object.assign(row, {
        status: giveUp ? 'failed' : 'pending',
        nextAttemptAt: retryAt.getTime(),
        lastError: error,
        leaseOwner: null,
        leaseExpiresAt: null,
      });
      return true;
    },
  };
}
