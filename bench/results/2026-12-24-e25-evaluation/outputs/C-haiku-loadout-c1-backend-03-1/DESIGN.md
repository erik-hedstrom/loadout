# User preferences in PostgreSQL: design and open questions

## Status

- **Blocked on you:** the list of preference fields. I have not invented any. The registry in `src/preferences/registry.js` is empty.
- **Not run:** this environment has no shell, so nothing has been executed. The tests and the migration are unverified. Run `npm test` and apply the migration to a scratch database before trusting them.
- **Not applied:** `migrations/0001_create_user_preferences.sql` has not been run against any database. It needs your approval first.
- **Not found:** there was no existing user model, database convention, or sign-in code in the folder. `sample-input/users.sql` and the injected `authenticate` function are stand-ins. Check them against your real code.

## Questions for you

1. **Which preferences?** Give me the list with the type and allowed values for each (e.g. `theme: 'light' | 'dark' | 'system'`). Include the default for each.
2. **Does the app use Supabase (or another managed Postgres with `auth.uid()`)?** If so, RLS should use `auth.uid()` instead of `app.current_user_id`.
3. **What is the existing users table's primary key type?** I assumed `uuid`. If it's a serial integer, the `user_id` column and the UUID check in `store.js` need changing.
4. **Is there an existing sign-in function I should call?** I assumed `authenticate(email, password)` returns `{ id, displayName }` or `null`.

## Recommended storage structure

A key/value table with one row per (user, preference):

```
user_preferences(user_id uuid, key text, value jsonb, updated_at timestamptz)
PRIMARY KEY (user_id, key)
```

Keys are checked against an allow-list in code (`registry.js`). Values are validated per key before they are written.

**Why this shape:**
- Adding a preference needs no migration, just a registry entry.
- Returning users get new preferences automatically, with the default filled in.
- Sign-in is one indexed read (`WHERE user_id = $1`) that returns a few rows.

**Trade-offs:**
- `jsonb` gives up column-level type checks. The app's `parse()` functions and the `key` regex are the only guards. If you want typed columns instead (one column per preference), that's better for a small, stable list with heavy querying, but each new preference then needs a migration. I'd choose typed columns if the list is fewer than about 10 and won't change often; otherwise key/value.
- Storing one row per preference means a sign-in reads N rows. At a few dozen preferences this is negligible. Storing one `jsonb` document per user would be a single row, but every change rewrites the whole document and races between tabs are harder to avoid.
- Deleting a user cascades to their preferences (`ON DELETE CASCADE`).

## Ownership

Three layers, in order:

1. **The caller picks the user id from the verified session, never from the request.** `getPreferences` and `setPreference` take `userId` as a parameter, so the calling code must pass the session's id. Nothing in the sign-in flow reads an id from the request body.
2. **Input validation.** `assertUserId` rejects non-UUID values before any query runs.
3. **Row-level security.** Each query runs inside a transaction that sets `app.current_user_id` (`set_config(..., true)`). The policy only lets a user read or change rows whose `user_id` matches that setting. If the setting is missing, the policy matches nothing (fails closed).

Requirement: the application's database role must not be a superuser and must not have `BYPASSRLS`. `FORCE ROW LEVEL SECURITY` makes the policy apply to the table owner too. Check this in your real environment, because a superuser role silently skips RLS.

## Defaults and behavior

| Case | What happens |
|---|---|
| **New user** (no rows) | `getPreferences` returns every registered default. No rows are written at sign-up. A row is created the first time a user changes a setting. |
| **Returning user** (some rows) | Saved values override defaults. |
| **Preference added later** | Old users get its default with no migration. |
| **Preference removed from registry** | Its stored row is ignored. The row can be deleted later in a cleanup job. |
| **Stored value fails validation** (e.g. the allowed values changed) | That key falls back to its default. The stored value is kept, not overwritten. |
| **Preference read fails at sign-in** | Sign-in still succeeds with defaults, and the error is logged. This is a deliberate choice: a database problem should not lock people out. The trade-off is that the user sees defaults until the next successful load. |
| **Failed credentials** | Preferences are never read. |

## What the sign-in response contains

Only `user.id`, `user.displayName`, and the preferences object. Password hashes, emails, and other internal columns are not included. Tests check this.

## Files

- `migrations/0001_create_user_preferences.sql`: table, check constraint, RLS policy. Not applied.
- `src/preferences/registry.js`: allow-list of keys with defaults and validators. Empty until you answer question 1.
- `src/preferences/store.js`: `getPreferences`, `setPreference`, RLS transaction wrapper, validation.
- `src/auth/sign-in.js`: sign-in flow that loads preferences after credentials are checked.
- `test/preferences.test.js`: tests with a fake pool. They use test-only fixture keys, not product fields. There are no tests against a real Postgres yet; add an integration test that runs the migration and checks that user B cannot read or write user A's rows.
- `sample-input/users.sql`: assumed users table, for reference only.

## Before applying the migration to real data

- Take a backup.
- Run the migration on a copy or staging database first.
- Check the app role: `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user;` Both should be `false`.
- Confirm the rollback in the file works on the copy.
- Tell me to proceed and I'll help with the apply step. I won't run it on a database with real data without your approval.
