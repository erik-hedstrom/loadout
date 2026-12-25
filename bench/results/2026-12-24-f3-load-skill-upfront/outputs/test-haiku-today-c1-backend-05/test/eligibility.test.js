import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDate, isOverdue, isEligible } from '../src/eligibility.js';
import { makeFixtures } from './helpers/fixtures.js';

test('localDate uses the business timezone, not UTC', () => {
  // 2026-01-01 04:30 UTC is 2025-12-31 23:30 in New York.
  const instant = new Date('2026-01-01T04:30:00Z');
  assert.equal(localDate(instant, 'America/New_York'), '2025-12-31');
  assert.equal(localDate(instant, 'UTC'), '2026-01-01');
});

test('an invoice is not overdue on its due date and becomes overdue the next day', () => {
  assert.equal(isOverdue('2026-12-24', '2026-12-24'), false);
  assert.equal(isOverdue('2026-12-24', '2026-12-25'), true);
  assert.equal(isOverdue('2026-12-25', '2026-12-24'), false);
});

test('eligibility allowlist: only open, unpaid, overdue invoices with an email', () => {
  const { invoices, customers } = makeFixtures();
  const today = '2026-12-24';
  const eligibleIds = invoices
    .filter((inv) => isEligible(inv, customers.find((c) => c.id === inv.customerId), today))
    .map((inv) => inv.id);
  assert.deepEqual(eligibleIds, [1, 8]);
});

test('paid, void, canceled, draft, zero-balance and no-email invoices are excluded', () => {
  const { invoices, customers } = makeFixtures();
  const today = '2026-12-24';
  const byId = (id) => invoices.find((i) => i.id === id);
  const cust = (inv) => customers.find((c) => c.id === inv.customerId);
  for (const id of [3, 4, 5, 6, 7, 9]) {
    assert.equal(isEligible(byId(id), cust(byId(id)), today), false, `invoice ${id} should be excluded`);
  }
});

test('whitespace-only email is treated as missing', () => {
  const inv = { status: 'open', amountDueCents: 100, dueDate: '2026-01-01' };
  assert.equal(isEligible(inv, { email: '   ' }, '2026-12-24'), false);
});
