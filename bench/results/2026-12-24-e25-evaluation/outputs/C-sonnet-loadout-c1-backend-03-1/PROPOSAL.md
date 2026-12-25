# User preferences in PostgreSQL

**Status:** code written, not run. Migration not applied to any database.

## What was inspected

The folder was empty, so there was no existing user model or sign-in flow. A
small **sample** app stands in for them. Check these assumptions against yours.

| Area | Sample convention |
|---|---|
| Stack | Node 20+, `node:http`, `pg`, no ORM |
| Migrations | Numbered SQL files, applied by hand with `psql` |
| Naming and types | snake_case, `bigint` identity keys, `timestamptz` |
| User model | `users(id, email, password_hash, display_name, created_at)` |
| Sign-in | `POST /auth/sign-in`: scrypt check, hashed token in `sessions`, HttpOnly cookie |
| Session loading | `GET /auth/session` |

## Needs your answer: which preferences?

`theme` (system/light/dark), `locale` (en/sv) and `emailNotifications` (boolean)
are **placeholders I made up** so the code could be complete. For each real
preference, what are its name, type, allowed values and default?

## Storage

One row per user in `user_preferences`, one typed column per preference.

| Option | For | Against |
|---|---|---|
| **Typed columns (recommended)** | Database checks types and values; easy to query | Each new preference needs a migration |
| `jsonb` column | New keys need no migration | Validation mostly falls to the app; old shapes linger |
| Key/value rows | Very flexible | Values lose their types; more work to assemble |

Typed columns suit a small, known set. Choose `jsonb` if preferences will change
often or differ by client.

## Behavior

- **New user:** no row. Sign-in returns the defaults and writes nothing.
- **First save:** inserts a row. Preferences not chosen stay `NULL`.
- **Returning user:** saved values are returned; `NULL` ones use the default.
- **Reset:** sending `null` returns a preference to its default.
- **Changing a default:** affects everyone who has not chosen that preference.
- **Account deletion:** the row is removed by `ON DELETE CASCADE`.
- **Load failure:** sign-in still succeeds with defaults and the error code is
  logged. A missing table or grant therefore shows up in logs, not to users.

## API

`POST /auth/sign-in` and `GET /auth/session` now return:

```json
{ "user": { "id": "1", "email": "a@example.test", "displayName": "A" },
  "preferences": { "theme": "system", "locale": "en", "emailNotifications": true } }
```

`PATCH /me/preferences` takes any subset, for example `{ "theme": "dark" }`.

If your client already keeps settings in the browser, server defaults may
override them once this ships. Importing them is not included.

## Access control

1. The user id comes only from the session. No route or body accepts one.
2. Queries are parameterized and filter by that id.
3. Row-level security (forced) limits each transaction to that user's row.

Layer 3 catches a forgotten `WHERE`. It does **not** protect against SQL
injection or stolen database credentials, since either can set `app.user_id`.
Superusers and `BYPASSRLS` roles ignore it, so the app must not connect as one.
The cost is a transaction around each preference query (extra round trips).
Background jobs that read everyone's preferences, such as an email sender, will
see no rows and need their own role and policy.

## Testing

```sh
npm install
npm test                                   # unit tests; integration skipped
TEST_DATABASE_URL=postgres://.../prefs_test npm test
```

Use a throwaway database: the integration test creates and drops a schema and a
role.

## Rollout (needs your approval for real data)

1. Run the tests against a disposable database.
2. Check the app's role: `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = '<app_role>';`
   Both should be false.
3. Back up, then apply `migrations/002_create_user_preferences.sql`, adding the
   `GRANT` if the app role differs from the migration role.
4. Deploy the application code.

Rollback: deploy the old code, then run `migrations/rollback/002_drop_user_preferences.sql`
(this deletes saved preferences).

## Files

- **New:** `src/preferences.js`, migration 002 and its rollback, both test files.
- **Changed:** `src/server.js` (lines marked `[prefs]`).
- **Sample stand-ins:** `package.json`, migration 001, `src/auth.js`,
  `src/main.js`, the rest of `src/server.js`.

## Noticed, not changed

The sample sign-in has no rate limiting. Check whether your real one does.
