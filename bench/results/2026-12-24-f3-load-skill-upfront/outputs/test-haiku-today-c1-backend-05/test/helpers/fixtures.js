// Sample data. Fresh copies each call so tests can mutate freely.
export function makeFixtures() {
  return {
    invoices: [
      { id: 1, number: 'INV-1001', customerId: 1, status: 'open', amountDueCents: 5000, dueDate: '2026-12-20' }, // eligible
      { id: 2, number: 'INV-1002', customerId: 1, status: 'open', amountDueCents: 7500, dueDate: '2026-12-24' }, // due today: not overdue
      { id: 3, number: 'INV-1003', customerId: 1, status: 'paid', amountDueCents: 0, dueDate: '2026-12-01' },
      { id: 4, number: 'INV-1004', customerId: 1, status: 'void', amountDueCents: 1200, dueDate: '2026-12-01' },
      { id: 5, number: 'INV-1005', customerId: 1, status: 'open', amountDueCents: 0, dueDate: '2026-12-01' },
      { id: 6, number: 'INV-1006', customerId: 2, status: 'open', amountDueCents: 900, dueDate: '2026-12-01' }, // no email
      { id: 7, number: 'INV-1007', customerId: 1, status: 'draft', amountDueCents: 900, dueDate: '2026-12-01' },
      { id: 8, number: 'INV-1008', customerId: 1, status: 'open', amountDueCents: 2500, dueDate: '2026-12-10' }, // eligible
      { id: 9, number: 'INV-1009', customerId: 1, status: 'canceled', amountDueCents: 900, dueDate: '2026-12-01' },
    ],
    customers: [
      { id: 1, email: 'billing@example.test' },
      { id: 2, email: null },
    ],
  };
}

// Base-run expectations for makeFixtures() at BASE_NOW on the UTC/NY calendar date 2026-12-24.
export const BASE_NOW = '2026-12-24T12:00:00Z';
export const ELIGIBLE_IDS = [1, 8];
