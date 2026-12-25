# Duplicate resolution plan (PROPOSAL, nothing approved)

Based on the **sample** seed data. Groups below are derived by reading the seed, not by running the audit.

## Options per group

| Option | What changes | Use when | Risk / undo |
|---|---|---|---|
| A. New address | One record gets a different address the customer has verified | Two real people share an address | Lowest. Undo from `customer_email_change_log` |
| B. Release address | One record's email becomes NULL | Stale, test or guest record with no login | That record gets no email and can't be found by it |
| C. Merge | Dependents move to a survivor; the other record is kept but releases its email | Same person, ownership verified | Hard to undo; changes who can see order history |
| D. Defer | Nothing | Unclear ownership | The unique index cannot be built until resolved |

## Account ownership rules

- Matching email is not proof that two records are one person.
- Never combine or copy password hashes. If both records have a login (5 and 6), verify with the customer first.
- Moving orders, addresses or tickets to a login holder discloses them to that person. Verify first.
- `orders` and `support_tickets` block deleting a customer; `addresses` would cascade-delete. This plan deletes nothing.
- Check systems outside the database (billing, CRM, marketing, SSO) that key on email or customer id.

## Proposed, per sample group (tenant scope)

| Rule needed | Records | Facts | Proposal |
|---|---|---|---|
| any | 1, 2 | 1 has login, 1 order, 1 address; 2 has 1 order, 1 address | If same person: C into 1. Otherwise A for 2. Interim: B for 2 |
| domain_ci, full_ci | 3, 4 | 3 has login; 4 has 1 order, 1 ticket | Same as above, survivor 3 |
| full_ci | 5, 6 | **both have logins**; 6 has 1 order | D until the owner confirms. These may be two mailboxes |
| any | 7, 8 | neither has a login; 8 has 1 ticket | B for 8, or C into 7 |

## Approval

1. Copy `plan.sample.csv` to `plan.csv`. It ships with `approved_by` empty, so the script rejects it as is.
2. Keep only rows you agree with, and fill in `approved_by`.
3. Dry run, review, then run with `--apply`.

The sample rows cover option B for domain_ci groups. Remove the row for customer 4 under trim_exact.

## Option C (merge): not automated

A merge needs a written, per-group approval. Shape of the transaction, to be completed only then:

```sql
-- :survivor and :other are approved ids in the SAME tenant.
BEGIN;
SELECT id, tenant_id, email FROM customers WHERE id IN (:survivor, :other) FOR UPDATE;
CREATE TABLE merge_backup_orders AS SELECT id, customer_id FROM orders WHERE customer_id = :other;
-- same for addresses and support_tickets (and every table from audit query 5)
UPDATE orders          SET customer_id = :survivor WHERE customer_id = :other;
UPDATE addresses       SET customer_id = :survivor WHERE customer_id = :other;
UPDATE support_tickets SET customer_id = :survivor WHERE customer_id = :other;
-- then release :other's email through apply_cleanup.py (option B)
ROLLBACK;  -- change to COMMIT only after review
```
