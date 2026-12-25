# Application changes (spec, not implemented)

No application code was present in the workspace, so no code has been changed. Apply these
rules to every path below once the code is located. Each item is a required check, not a
suggestion.

## 1. Find every write path

Search the codebase for writes to `customers.email`. Typical places:

- Customer create: signup, checkout or guest customer creation, admin "new customer" form
- Customer update: profile edit, admin edit, "change email" flow (including the verification step)
- Bulk paths: CSV or admin import, sync jobs from billing or CRM, webhooks, SSO or OAuth provisioning
- Upserts: `INSERT ... ON CONFLICT (email)` or ORM `get_or_create` / `update_or_create` by email
- Data fixes or scripts that set email directly

Any `ON CONFLICT (email)` will **fail** until the stage-3 index exists. Find them before
stage 3 and check which deploy they belong to.

## 2. Handle the unique violation (required, deploy first)

Every write path must catch SQLSTATE `23505` (unique_violation) and return a validation error
such as "email already in use" (HTTP 409 or 422). It must not return a 500.
Do **not** rely on a prior `SELECT` to check for existence. It races with concurrent writers.

Also catch `23514` (check_violation) and return a validation error for blank emails.

## 3. Blank handling at the API boundary

Reject empty and whitespace-only values with a validation error. This does not change any
stored value. It only prevents new blank values.

## 4. Normalization (DECISION REQUIRED, do not implement yet)

Trimming or lowercasing on write changes stored values. Trimming a leading space can
merge or split addresses. Lowercasing can merge `Bob@x.com` and `bob@x.com`, which may be
different people. Under the proposed exact rule (D3, D4), do **not** normalize.
Implement normalization only after you approve it, and only together with a cleanup plan.

## 5. Deploy order

1. Deploy section 2 and 3 to every writer. This is backward compatible and works before the
   constraint exists.
2. Run the stage-1 guard (`migrations/001_stage1_email_guard.sql`). Writers that depend on
   the guard get clear errors instead of silent duplicates.
3. Clean up (see `cleanup/RESOLUTION_PLAN.md`).
4. Run stage 3. Confirm no writer relies on `ON CONFLICT (email)` in a way that breaks.

## 6. Tests to add (once code is located)

- Duplicate create returns 409 or 422, not 500.
- Duplicate email update returns 409 or 422.
- Blank email is rejected at the boundary.
- Concurrent create of the same address: one succeeds, the other gets 409 or 422
  (see `test/CONCURRENCY.md`).
- Updating an unrelated field on a row that already has a duplicate still succeeds.
