# User preferences in PostgreSQL: sample implementation

Status: **proposal, not applied.** No migration has been run. Preference fields are provisional and need your confirmation.

## What I checked

- `work\none` was empty.
- `work\native` contains only `.claude\skills\*` files. It has no user model, sign-in flow, schema, migrations, or package manifest.
- So there were no existing conventions to match. I used Node.js (ESM) with `pg`, which is a common default. If your app uses another stack, the SQL and the storage rules carry over, but the JS files would need porting.
- Bash is disabled in this session, so **nothing was executed**: no `npm install`, no test run, no Postgres. Everything was checked by reading. Run `npm install && npm test` to verify.

## Preference fields (provisional, please confirm)

The request said to ask rather than invent fields. Since no real preference list exists here, I used the following sample set. Each one is an example, not a decision:

| Field | Type | Default | Rule |
|---|---|---|---|
| `theme` | text | `system` | `light`, `dark`, or `system` |
| `locale` | text | `en-US` | BCP 47-style tag, max 35 chars |
| `timezone` | text | `UTC` | valid IANA zone name |
| `email_notifications` | boolean | `true` | |

Questions before this goes further:
1. Which preferences do you actually need? Are any of them sensitive, such as a notification address or a privacy opt-in?
2. Are any preferences per-organization or per-workspace rather than per-user? That changes the key.
3. Do you need preference history or audit trails?

## Storage structure

**Recommendation:** one table, `user_preferences`, with one row per user (`user_id` is the primary key), and typed columns for each preference.

Why typed columns and not key/value or JSONB:
- **Type and range checks live in the database** (`CHECK (theme IN (...))`), so bad values are rejected even if application validation has a bug.
- **Simple reads.** One row per user means one indexed lookup at sign-in.
- **Trade-off:** adding a preference needs a migration. For a small, stable set that is a feature, since each new setting gets reviewed. If you expect dozens of UI-only toggles that change often, consider a `jsonb` column for those, while keeping security-relevant settings typed.
- **Key/value tables** (`user_id, key, value`) are flexible but push typing into the application, make sign-in need N rows or a pivot, and are easy to get wrong. I would not use them here.

## Defaults and the two user cases

Defaults are defined in two places that must match: `src/preferences/defaults.js` (application) and the `DEFAULT` clauses in the migration. `test/schema-defaults.test.js` fails if they drift.

- **New user (no row):** sign-in returns the defaults. No row is written at sign-in. The row is created the first time the user saves a preference (upsert). This keeps sign-in read-only and avoids writes for users who never change anything.
- **Returning user, never changed anything:** still no row, so they get the defaults.
- **Returning user, has saved preferences:** sign-in loads their row.
- **Trade-off:** users with no row automatically pick up new default values when you change `defaults.js`. If you want existing users frozen to the old defaults, write a row for them during a migration.
- **If the preference store is down:** sign-in still succeeds with defaults, and `preferencesDegraded: true` is set. Saves should be blocked while that flag is set, so defaults are not written over the user's real settings. (The sample sets the flag but does not block saves. That check belongs in the UI or API layer.)

## Access control

- The user id always comes from the verified session (`loadSession(verifiedUser)`), never from request parameters or body.
- The repository takes the id as an argument, and every query filters by it with a bound parameter.
- The patch format cannot carry a `user_id`. Unknown keys are rejected before any SQL runs, and the error names the field but not the value.
- Only whitelisted column names are interpolated into SQL. Values are always bound as parameters.
- The session object contains only `userId`, the preferences, and the degraded flag. No email, password hash, or token.
- `ON DELETE CASCADE` removes preferences when a user is deleted.
- **Optional hardening:** Postgres row-level security with `current_setting('app.user_id')`. It adds defense if someone writes a raw query later, but it requires setting a session variable on every pooled connection. I did not add it, to keep the sample simple. I recommend it if your app has many direct-DB code paths.

## Files

```
package.json                                   deps: pg; scripts: test, migrate:up, migrate:down
migrations/001_create_user_preferences.sql     schema (NOT applied)
migrations/001_create_user_preferences.down.sql
src/preferences/defaults.js                    defaults and column whitelist
src/preferences/validate.js                    patch validation
src/preferences/repository.js                  get/update, scoped by user id
src/auth/loadSession.js                        sign-in / session-load integration
test/preferences.test.js                       unit: scoping, validation, defaults
test/session.test.js                           unit: new/returning users, failure fallback, no leaks
test/schema-defaults.test.js                   migration matches application defaults
test/integration.test.js                       real Postgres, skipped unless TEST_DATABASE_URL is set
```

Assumption: the existing `users` table has a `uuid` primary key `id`. If yours differs, change `user_id` type and the `REFERENCES` clause in the migration.

## Applying the migration (approval required)

The migration is **not applied**. Before running it against any database with real data:

1. Confirm the preference fields and defaults above.
2. Take a backup or snapshot of the target database.
3. Apply to a staging or test database first, and run `TEST_DATABASE_URL=... npm test`.
4. Only then, with your approval, run `npm run migrate:up` (needs `DATABASE_URL`).

Rollback: `npm run migrate:down` drops the table and **deletes all saved preferences**. Do not run it on real data without a backup.

I have not run any of these steps and will not do so until you approve.
