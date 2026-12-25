# Cleanup plan (for review; nothing here is approved)

## Before choosing anything
A shared address does **not** prove one person. It can be a family or company mailbox, a typo, or
someone who signed up with another person's address. Merging can hand over orders, saved payment
methods and account ownership to the wrong person.

## Options per group

| Option | What happens | Dependents | Use when | Reversible? |
|---|---|---|---|---|
| 1. New address (`set_email`) | One row gets an address its owner confirmed | Stay put | Different people, or both accounts still wanted | Yes, if the old address is still free |
| 2. Clear address (`clear_email`) | One row's email becomes NULL | Stay put; that customer **can no longer log in or reset by email** | Stale or junk record with another login or none | Same |
| 3. Archive (`soft_delete`) | `deleted_at` set | Script refuses if there are any dependents | Empty accidental duplicate | Yes, if the address is still free |
| 4. Merge | Move dependents to a survivor, archive the other | See below | Ownership of **both** is proven | **Practically no** |
| 5. Change the rule | E.g. tenant/case policy | None | The audit shows legitimate shared addresses | Before 005, easily |
| 6. Defer | Leave as is | None | Unresolved | Guard stays; migration 005 cannot run |

Merge is deliberately **not automated**. If you want it, it needs a per-group decision on:
orders (re-point, or keep for financial/audit history), addresses, payment methods (processor-side
customer references may forbid moving them), logins (which password and OAuth identities survive;
the password `subject` is the old customer id in this sample), account memberships (the primary key
collides if both belong to one account; never silently upgrade `member` to `owner`), sessions, and
external systems (billing, CRM, email marketing).

## Proposed plan for the SAMPLE data (tests/seed.sql)

| Group (tenant 1) | Rows | Evidence | Suggestion |
|---|---|---|---|
| ana@example.com | 1, 2 | Both have orders and separate logins; 1 owns account 10 | Contact both. Do not merge without proof. Test fixture uses option 1 on row 2. |
| bo@example.com | 3, 4 | Row 3 is padded with spaces and has one address, no login | Confirm, then option 2 on row 3 (or merge the address) |
| cy@example.com | 5, 6 | Row 6 has no dependents | Option 3 on row 6 |

## Procedure
1. Run the audit after migration 004, so no new groups can appear.
2. Record one decision per row in a copy of `approved_actions.example.sql`, with approver and the
   current value exactly as stored.
3. Take a backup or confirm point-in-time recovery.
4. Dry run (default, rolls back):
   `psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f approved.sql -f cleanup/apply_cleanup.sql`
5. Only after sign-off, the same command with `-v outcome=COMMIT`.
6. Rerun the audit. Section 3 must be empty.

`customer_email_cleanup_log` holds old addresses (personal data); set a retention date and drop it.
