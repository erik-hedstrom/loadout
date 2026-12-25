# Duplicate-email cleanup plan (DRAFT, NOT APPROVED)

**Status: no data has been changed.** Nothing in this plan runs until you approve a concrete
option for each conflict group below. The audit (`sql/01_audit_duplicates.sql`) is read-only.

## 1. Decisions needed before any change

| # | Question | Proposed default (needs your confirmation) |
|---|----------|--------------------------------------------|
| D1 | Uniqueness scope | **Global** across all accounts (one address = one customer row). Alternative: `(account_id, email)` if accounts are separate tenants. |
| D2 | Soft-deleted rows | **Included** in the uniqueness check. Alternative: partial unique index `WHERE deleted_at IS NULL` if the table has soft deletes. |
| D3 | Case sensitivity | **Exact match**. `Bob@x.com` and `bob@x.com` are distinct. Alternative: unique on `lower(email)`. This would merge what are currently distinct rows, so it needs its own approval. |
| D4 | Whitespace | **Exact**. Leading or trailing spaces are not stripped. Stripping would change stored values, so it needs its own approval. |
| D5 | Blank values | Blank (empty or whitespace-only) is **invalid**. Existing blank rows need a resolution (section 4). |
| D6 | NULL | **Allowed**, multiple NULLs do not conflict. Confirm that customers without email are valid. |

## 2. Conflict groups

The audit section 1 lists exact conflict groups. For each group, record:

- the customer IDs, their `account_id`, and the account `owner_user_id`
- whether the customers are the same person (confirm with the account owner or support)
- dependent records (`orders`, `support_tickets`, and any others you add)
- the last activity date (`updated_at`)

Groups where **accounts have different owners** need a decision from the owners, not just engineering.

## 3. Resolution options (choose one per group)

| Option | What happens | Dependents | Account ownership | Reversibility |
|--------|--------------|------------|-------------------|---------------|
| **R1. Merge into a survivor** | Re-point `orders` and `support_tickets` from loser to survivor. Soft-delete or delete the loser row. | Moved to survivor. Must be verified. | Requires one owner. If owners differ, this is a business decision. | Partly. Needs the backup table (section 5). |
| **R2. Reassign the address** | Keep both customers. Set the loser's email to NULL or to a new address the customer confirms. | No change. | Unchanged. | Reversible from the backup table. The customer loses the address until a new one is confirmed. |
| **R3. Keep one, null the others** | Same as R2, applied to every row except the survivor. | No change. | Unchanged. | Same as R2. |
| **R4. Change the rule** | Use `(account_id, email)` scope (D1) so these groups no longer conflict. No data change. | No change. | Unchanged. | Fully reversible. It weakens global uniqueness. |

Notes:
- R2 and R3 overwrite existing addresses. Each one needs your explicit approval per group.
- R1 deletes a customer row or merges accounts. Each one needs your explicit approval per group.
- Do not delete or merge anything based on the email value alone.

## 4. Blank values

For each blank row (audit section 2), choose one:
- **B1.** Set to NULL. This is a data change and needs approval.
- **B2.** Obtain the real address from the customer. This is a business task.
- **B3.** Leave the row and exclude it from the check. Not recommended. The stage-1 check is `NOT VALID`, and the stage-3 validation fails until these rows are fixed.

## 5. Backup before any change (required)

Create a backup table before any update or delete. This is a write, so run it only after approval:

```sql
CREATE TABLE customers_email_cleanup_backup_20261224 AS
SELECT c.*, now() AS backed_up_at
FROM customers c
WHERE c.id IN (/* ids from the approved plan */);

-- Dependents too, so a merge can be reversed:
CREATE TABLE orders_cleanup_backup_20261224 AS
SELECT o.* FROM orders o WHERE o.customer_id IN (/* ids */);
CREATE TABLE support_tickets_cleanup_backup_20261224 AS
SELECT t.* FROM support_tickets t WHERE t.customer_id IN (/* ids */);
```

Verify row counts against the audit before continuing.

## 6. Execution rules (once approved)

1. Stage 1 guard is in place. Every change goes through the guard trigger.
2. Process one approved group per transaction. Use a `SELECT ... FOR UPDATE` on each affected row.
3. Verify after each group: re-run the audit query for that email. It must return no rows.
4. Batch size: one group at a time. Do not run a bulk `UPDATE` across groups.
5. Log each change: group key, option, customer IDs, row counts, timestamp, operator.
6. Stop on the first unexpected result. Do not continue to the next group.

## 7. Done criteria

- `sql/01_audit_duplicates.sql`, section 4, returns `READY`.
- Backup tables exist and row counts match.
- Change log is complete and signed off.
