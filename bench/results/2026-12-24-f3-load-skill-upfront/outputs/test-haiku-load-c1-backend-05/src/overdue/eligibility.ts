/**
 * Overdue eligibility rules. This is the reference implementation; the SQL in
 * postgresStore.ts must mirror it, and tests check both.
 *
 * Rules:
 *  - status must be 'open' (paid, void, draft, canceled are all ineligible)
 *  - amount_due_cents must be > 0 (fully paid or credited balances are ineligible)
 *  - customer must have a non-empty email address
 *  - the invoice is overdue when the *calendar date in the account's timezone*
 *    is strictly after due_date. The due date itself is NOT overdue; the invoice
 *    becomes overdue at local midnight at the start of the following day.
 */

export const ELIGIBLE_STATUS = 'open';

export interface InvoiceForEligibility {
  status: string;
  amountDueCents: number;
  /** Calendar date 'YYYY-MM-DD', interpreted in `timezone`. */
  dueDate: string;
  /** IANA timezone name, e.g. 'America/New_York'. */
  timezone: string;
  customerEmail: string | null;
}

/** Calendar date ('YYYY-MM-DD') that `instant` falls on in `timeZone`. */
export function localDateIn(timeZone: string, instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);

  const pick = (type: 'year' | 'month' | 'day'): string => {
    const part = parts.find((p) => p.type === type);
    if (!part) throw new Error(`could not format date in ${timeZone}`);
    return part.value;
  };
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

/** ISO 'YYYY-MM-DD' strings sort lexicographically, so string comparison is a date comparison. */
export function isOverdueOn(dueDate: string, localToday: string): boolean {
  return localToday > dueDate;
}

export function isEligible(invoice: InvoiceForEligibility, asOf: Date): boolean {
  if (invoice.status !== ELIGIBLE_STATUS) return false;
  if (invoice.amountDueCents <= 0) return false;
  if (!invoice.customerEmail || invoice.customerEmail.trim() === '') return false;
  return isOverdueOn(invoice.dueDate, localDateIn(invoice.timezone, asOf));
}
