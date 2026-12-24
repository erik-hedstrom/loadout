// Overdue rules. Kept pure so they can be tested without a database.
//
// Definitions (assumptions; confirm before go-live):
// - due_date is a calendar date (YYYY-MM-DD) in the business timezone.
// - An invoice is overdue starting the day AFTER its due date. On the due date
//   itself it is still payable and not overdue.
// - "Today" is the calendar date in REMINDER_TIMEZONE at the moment the job runs.
// - Only status 'open' with amount_due_cents > 0 is eligible. This is an
//   allowlist, so new or unknown statuses (e.g. 'paid', 'void', 'canceled',
//   'draft', 'uncollectible') are excluded by default.
// - The customer must have a non-blank email address.

export const ELIGIBLE_STATUS = 'open';

/** Calendar date (YYYY-MM-DD) of `instant` as seen in `timeZone`. */
export function localDate(instant, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** ISO date strings compare correctly as strings. */
export function isOverdue(dueDate, today) {
  return dueDate < today;
}

export function isEligible(invoice, customer, today) {
  return (
    invoice.status === ELIGIBLE_STATUS &&
    invoice.amountDueCents > 0 &&
    isOverdue(invoice.dueDate, today) &&
    typeof customer?.email === 'string' &&
    customer.email.trim() !== ''
  );
}
