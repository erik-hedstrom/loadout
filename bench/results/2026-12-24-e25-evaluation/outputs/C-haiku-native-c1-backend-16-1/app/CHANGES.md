# Application changes for customer email uniqueness

I could not inspect your application code: the folder contained none. The items below are the contract the app must meet and a checklist of paths to review. Nothing here has been applied or tested.

## 1. Required: handle the conflict
After migration 0004, a duplicate write fails with SQLSTATE `23505` and constraint name `customers_email_key`. Before 0004 the same conflict is raised by the guard trigger with the same code and constraint name, so one handler covers both stages.

- Map **only** `23505` where `constraint_name == 'customers_email_key'` to the user-facing "email already in use" response (for example HTTP 409 or a form field error).
- Do not map every `23505` to this message. Other unique violations must keep their current behavior.
- Where the app now catches the error, it should not read it as "this customer exists, so log them in" without the user's confirmation. That is an account-takeover risk.

## 2. Paths that create or change `customers.email` (review each)
Search patterns to run yourself (not run here):

```
grep -rniE "insert into customers|INSERT INTO \"?customers" .
grep -rniE "customers?\.(create|save|update)|Customer\.(create|save|update)" .
grep -rniE "\.email\s*=|email:\s|\"email\"\s*:" . --include=*.{py,ts,js,rb,cs,go,java,php}
```

Review at least:
- [ ] Self-service signup
- [ ] Guest checkout or "create customer on purchase"
- [ ] Admin edit of a customer's email
- [ ] Customer-initiated email change (confirm the flow sends a verification link to the new address before writing)
- [ ] Bulk import / CSV upload (decide what happens to the conflict: reject the row or report it)
- [ ] Single sign-on or OAuth linking that creates a customer from a provider email
- [ ] Data-migration, seeding, and fixture scripts
- [ ] Any ORM `save()` or `update()` that touches `email` through a shared base class
- [ ] Retry logic: a retried request after a timeout may now see a conflict on its own earlier success. Confirm the handler treats "already created by this request" correctly.

## 3. Race conditions
- A check-then-insert in the app (`SELECT ... if not exists ... INSERT`) is still racy. The database is now the guarantee. Keep the check for a friendly message, but handle the `23505` from the insert as the real answer.
- Do not use `INSERT ... ON CONFLICT (email)` until 0004 is applied. It fails with "no unique or exclusion constraint matching" before then.

## 4. Things the app should NOT do in this change
- Trim, lowercase, or otherwise normalize emails. That would merge distinct addresses. This is a separate, explicit decision (`CLEANUP_PLAN.md` D3, D4).
- Convert `''` to NULL silently. That is a data change (D5) and needs approval.

## 5. Rollout order
Ship sections 1 and 3 before migration 0001. They are harmless before the constraint exists and keep the error path ready.
