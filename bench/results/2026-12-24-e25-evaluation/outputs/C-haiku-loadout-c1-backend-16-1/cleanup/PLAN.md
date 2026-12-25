# Duplicate cleanup plan (DRAFT, NOT APPROVED, NOTHING APPLIED)

Source: `audit/01_duplicate_groups.sql` (section A). Sample results from the test fixture:

| Group | Customer ids (created order) | Accounts | Dependents (sample) |
|---|---|---|---|
| `ana@example.com` | 1, 2 | 1, 2 (cross-account) | customer 2: 2 orders, 1 ticket |
| `''` (blank) | 7, 8 | 1, 2 | none |

Real counts must come from running the audit on the real database.

## Options per group

**Option A: keep the oldest, repoint dependents, quarantine the loser.**
- Survivor = lowest `(created_at, id)`. Dependents (`orders`, `support_tickets`, and everything in `audit/02` section A) move to the survivor.
- The loser keeps its row, but its address is changed (see Option B) or it is left in place and unresolved.
- Risk: cross-account groups move a customer's orders to another account's customer. **Business decision, needs owner sign-off.**
- Reversibility: partial. `customer_email_cleanup_log` holds before-images. Restoring is safe only if nothing wrote to those rows after the cleanup.

**Option B: overwrite the loser's address (NULL or a placeholder).**
- Overwrites customer data. **Requires explicit approval per group.** Breaks login or notifications if the address is used.
- Not recommended unless the address is known to be wrong.

**Option C: keep both, change the rule to scoped `(account_id, email)`.**
- No data changes. Resolves the cross-account groups only; a same-account duplicate still needs A or B.
- Decision needed from you: is the email meant to be unique per account or globally?

**Option D: manual review, per group.**
- Export the group, the dependents and the account names. A human fills in the decision table below.
- Recommended for every group where accounts differ.

**Blank `''` groups:** decide separately whether `''` should become `NULL` (a data change, needs approval). NULL is allowed in multiple rows; `''` is not, under the proposed rule.

## Decision table (fill in; nothing runs until every row is approved)

| Group | Survivor id | Loser id(s) | Dependents to move | Option | Approved by | Date |
|---|---|---|---|---|---|---|
| `ana@example.com` | ? | ? | ? | ? | | |
| `''` | ? | ? | ? | ? | | |

## Execution rules
1. One group per transaction, run via `cleanup/cleanup_template.sql` with `:cleanup_batch`, `:loser_id`, `:survivor_id` set.
2. Run the template with `ROLLBACK` first and review the checks. Only then `COMMIT`.
3. Run `audit/04_gate_check.sql` afterwards. `exact_duplicate_groups` must be 0 before the migration runs.
4. Stop at the first failed group. Do not continue past a failure without a new decision.
5. The cleanup is a data change. It is not reversed by the migration's `down` file.
