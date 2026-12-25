import { describe, expect, it } from 'vitest';
import { isEligible, localDateIn, type InvoiceForEligibility } from '../src/overdue/eligibility.js';

const NY = 'America/New_York';
const HONOLULU = 'Pacific/Honolulu';

const base: InvoiceForEligibility = {
  status: 'open',
  amountDueCents: 10_000,
  dueDate: '2026-12-23',
  timezone: NY,
  customerEmail: 'ada.sample@example.com',
};

// 2026-12-24 05:00 UTC is 2026-12-24 00:00 in New York (EST, UTC-5).
const NY_MIDNIGHT_24 = new Date('2026-12-24T05:00:00Z');

describe('localDateIn', () => {
  it('uses the account timezone, not UTC', () => {
    const instant = new Date('2026-12-24T03:00:00Z');
    expect(localDateIn(NY, instant)).toBe('2026-12-23'); // 22:00 on the 23rd in New York
    expect(localDateIn('UTC', instant)).toBe('2026-12-24');
  });
});

describe('overdue boundary', () => {
  it('the due date itself is not overdue', () => {
    // 23:59:59 on 23 Dec in New York: still due
    expect(isEligible(base, new Date('2026-12-24T04:59:59Z'))).toBe(false);
  });

  it('becomes overdue at local midnight the day after the due date', () => {
    expect(isEligible(base, NY_MIDNIGHT_24)).toBe(true);
  });

  it('the same instant can be overdue in one timezone and not another', () => {
    // 05:00 UTC on 24 Dec: 00:00 on 24 Dec in New York (overdue for a 23 Dec due date),
    // but 19:00 on 23 Dec in Honolulu (still due).
    const ny = { ...base, timezone: NY, dueDate: '2026-12-23' };
    const hi = { ...base, timezone: HONOLULU, dueDate: '2026-12-23' };
    expect(isEligible(ny, NY_MIDNIGHT_24)).toBe(true);
    expect(isEligible(hi, NY_MIDNIGHT_24)).toBe(false);
  });
});

describe('ineligible invoices', () => {
  it.each([
    ['paid', 'paid'],
    ['void', 'void'],
    ['draft', 'draft'],
    ['canceled', 'canceled'],
  ])('excludes status %s', (_label, status) => {
    expect(isEligible({ ...base, status }, NY_MIDNIGHT_24)).toBe(false);
  });

  it('excludes a zero balance (fully paid or credited)', () => {
    expect(isEligible({ ...base, amountDueCents: 0 }, NY_MIDNIGHT_24)).toBe(false);
  });

  it('excludes a negative balance', () => {
    expect(isEligible({ ...base, amountDueCents: -500 }, NY_MIDNIGHT_24)).toBe(false);
  });

  it.each([null, '', '   '])('excludes a customer with no usable email (%j)', (email) => {
    expect(isEligible({ ...base, customerEmail: email }, NY_MIDNIGHT_24)).toBe(false);
  });

  it('includes an open, unpaid, overdue invoice with an email', () => {
    expect(isEligible(base, NY_MIDNIGHT_24)).toBe(true);
  });
});
