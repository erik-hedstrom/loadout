# Duplicate customer emails: reviewable cleanup plan

**Status: draft. No real data has been read or changed.** Nothing here runs until you approve a concrete resolution per group.

Run `audit/duplicate_audit.sql` (read-only) on the target database first. The group counts below come from the sample fixtures in `tests/fixtures.sql`. Real counts are unknown until the audit runs.

## 1. Decisions needed before any resolution

| # | Question | Default used in this plan | Why it matters |
|---|---|---|---|
| D1 | Is uniqueness **global** (across all accounts) or **per account**? | Global | Per account turns every cross-account group (`dup@example.com` in accounts 1 and 2) into a non-conflict. Changes the index to `(account_id, email)`. |
| D2 | Are soft-deleted rows part of the rule? | Yes, included | Excluding them needs a partial index (`WHERE deleted_at IS NULL`). That fixes the `old@example.com` group with no data change, but a deleted row can then be re-used while its history still exists. |
| D3 | Case-sensitive or case-insensitive? | Case-sensitive (exact) | `Ana@x.com` and `ana@x.com` are both allowed. Case-insensitive via `lower(email)` would merge them. Local parts are technically case-sensitive under RFC 5321, though most providers ignore case. Only you can decide that. |
| D4 | Whitespace? | Exact, untrimmed | ` bob@x.com` and `bob@x.com` are distinct under exact matching. Trimming would merge them. |
| D5 | Blank `''` values? | Counted as a value. Conflicts with other `''`. | The cleanest answer is to store NULL for "no email". Converting `''` to NULL is a data change, so it needs approval. |
| D6 | NULL values? | Never a conflict (PostgreSQL unique semantics). | None, unless you want "one NULL per account" semantics. |

**Recommendation:** Settle D1 and D2 first. They change which groups exist at all. D3 and D4 are safe to leave as exact. Don't normalize without an explicit decision.

## 2. Conflict classes under the proposed rule

Each class needs its own decision. The audit's section 2 and 3 output tells you how many of each you have.

| Class | Example (fixtures) | Typical cause | Recommended resolution | Needs |
|---|---|---|---|---|
| **A. Live duplicate, same account** | none in fixtures | Double signup, import retry | Keep the older row. Repoint dependents to it. Only after review, merge the duplicate. | Owner of the account |
| **B. Live duplicate, different accounts** | `dup@example.com` (accounts 1 and 2) | Shared or reused address, or two different people | Do **not** merge. Under global uniqueness, one of them must change address (option C). | Outreach to the customer, or D1 changes |
| **C. Soft-deleted vs live** | `old@example.com` (deleted + live) | Address reused after deletion | Under D2 = included, the deleted row keeps the address. Change the deleted row's address to a placeholder (logged), or use the partial index (D2 excluded). | Approval for the placeholder or D2 change |
| **D. Blank `''`** | `blank-a`, `blank-b` | Form submitted empty | Set to NULL (logged). | Approval (D5) |

## 3. Resolution options and their consequences

### Option A: Merge duplicate rows into one canonical customer
- Repoint `orders.customer_id`, `support_tickets.customer_id`, and `customer_identities.customer_id` to the canonical row, then delete or soft-delete the others.
- **Ownership risk:** If the rows belong to different accounts, merging moves orders and tickets across account boundaries. Do not merge cross-account rows without the account owners' sign-off.
- **Identity risk:** `customer_identities` has a unique `(provider, subject)`. Moving an identity is safe for the constraint, but it changes who can log in. If the duplicates are two people who happen to share an address, merging gives one person access to the other's data.
- **Reversibility:** Hard. Deleted rows come back only from backup or PITR. Repointed foreign keys can be reverted only if the old values were logged.
- **Recommendation:** Use only for same-account, same-person duplicates, one group at a time, with the account owner's approval.

### Option B: Keep all rows, set the non-canonical row's email to NULL
- Each row keeps its orders, tickets, and identities.
- **Impact:** The affected customers can no longer receive email at that address or log in by email. They need a way to add an address back.
- **Reversibility:** Good. `customer_email_changes` stores `old_email` for every change.

### Option C: Keep all rows, give the non-canonical row a new address supplied by the customer
- Same data shape as B, but the customer is contacted and provides an address they control.
- **Impact:** Requires outreach. Verify the new address before writing it.
- **Reversibility:** Good, same log.

### Option D: Change the rule instead of the data
- **D2 excluded:** Use `CREATE UNIQUE INDEX ... (email) WHERE deleted_at IS NULL`. Resolves class C with no data change.
- **D1 per account:** Use `(account_id, email)`. Resolves class B with no data change.
- **Impact:** A rule change, not a cleanup. Different customers can share an address (under D1), and soft-deleted rows stop being protected (under D2). Changing the rule needs its own sign-off, and the application must match it.

## 4. Process for any approved group

1. **Record the decision** in the ticket: group, option (A/B/C/D), approver, and an `approval_ref`.
2. **Fill `cleanup/resolution_template.sql`** with the approved values. Set `old_email` to the value you audited. The stale-plan guard aborts if it has changed.
3. **Dry run.** The template ends in `ROLLBACK`. Review the dependent-count output.
4. **Commit one batch**, with a small number of groups per batch. Change `ROLLBACK` to `COMMIT` only after review.
5. **Re-run `audit/duplicate_audit.sql`** and confirm the group count went down by exactly the groups you touched.
6. Repeat until section 2 of the audit returns zero rows.

**Stop conditions:** stale-plan guard fires; the dependent counts are not what the ticket says; the guard trigger rejects a planned update (someone else took that address); audit count goes up.

## 5. What this plan does not do
- It does not merge, delete, or overwrite any customer without a signed-off group.
- It does not normalize emails.
- It does not change the rule (D1 to D6) without your answer.
