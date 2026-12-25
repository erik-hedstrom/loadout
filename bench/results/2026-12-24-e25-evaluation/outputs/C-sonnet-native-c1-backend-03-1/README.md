# User preferences in PostgreSQL

**Status:** written but never executed. No tests have run and no migration has been
applied to any database.

**This is a sample.** The folder was empty, so the user model, sessions, sign-in
flow, migration runner and client are invented stand-ins. Nothing here describes
your real application.

## Needed from you

1. **Which preferences should be stored?** These four are placeholders:

   | Name | Type | Allowed | Default |
   |---|---|---|---|
   | `theme` | text | `system`, `light`, `dark` | `system` |
   | `locale` | text | `en-US`, `en-GB`, `sv-SE` | `en-US` |
   | `emailNotifications` | boolean | `true`, `false` | `true` |
   | `itemsPerPage` | integer | 10 to 100 | 25 |

2. Your real user model, sign-in/session code and migrations, so this can be adapted.
3. If you keep settings in the browser today, should they be imported? This version
   does not import them.

## What is sample and what is new

| Stand-in for existing code | New for this feature |
|---|---|
| `migrations/001`, `002` | `migrations/003_create_user_preferences.sql` |
| `src/auth.js`, `db.js`, `server.js`, `scripts/migrate.js` | `src/preferences.js` |
| `src/app.js`, apart from lines marked NEW | NEW lines in `src/app.js`, `test/` |
| | `src/client-settings.js` (replaces pretend `localStorage` use) |

Conventions assumed: `snake_case`, identity `BIGINT` keys, `TIMESTAMPTZ`,
parameterised SQL through `pg`, numbered SQL migrations.

## Storage choice

One `user_preferences` row per user, one typed column per preference, with
`user_id` as both primary key and foreign key.

| Option | For | Against |
|---|---|---|
| **Typed columns (chosen)** | Types and constraints in the database; easy to query | Each new preference needs a migration |
| `JSONB` column | New keys need no migration | Weaker constraints; validation and cleanup fall to the application |
| Key/value rows | Very flexible | Values lose their types; more rows and assembly code |
| Columns on `users` | No join or second read | Mixes settings into the identity record |

If your preferences change often, are nested, or differ by client, use `JSONB`.

## Behavior

- **New user:** signs in and gets the defaults. No row is written.
- **First change:** `PATCH /api/me/preferences` creates the row.
- **Returning user:** saved values come back from `POST /api/login` and
  `GET /api/session`, with defaults filling anything unset.
- **Reset:** send `null` for a field.
- **Changing a default:** affects everyone who has not chosen a value for it.
- **Read failure at sign-in:** sign-in succeeds with defaults and
  `preferencesAvailable: false`. The client should then say settings could not be
  loaded; the sample client does not do this yet.
- **Concurrent edits:** different fields do not overwrite each other. For the same
  field, the last write wins.

## Isolation

- The user ID comes only from the server-side session. There is no route that takes
  a user ID, and unknown body fields such as `userId` are rejected.
- Queries are filtered by that ID. Responses omit password hashes, `user_id` and
  timestamps, and are marked `no-store`.
- This is enforced by the application. PostgreSQL row-level security would add a
  second layer, but needs a non-owner database role and a per-request user setting
  inside a transaction. Worth adding if other code queries this table.
- The cookie is `HttpOnly; Secure; SameSite=Lax`, and writes require JSON. Keep your
  real CSRF protection if it is stronger.

## Running it

```bash
npm install
npm test                                   # HTTP and unit tests, fake database
TEST_DATABASE_URL=postgres://... npm test  # also runs the real SQL in a temporary schema
```

`npm test` does not need `npm install` unless `TEST_DATABASE_URL` is set.

## Applying the migration (needs your approval for real data)

```bash
DATABASE_URL=postgres://... npm run migrate             # lists pending, changes nothing
DATABASE_URL=postgres://... npm run migrate -- --apply  # applies
```

The sample runner applies **every** pending migration. On a real database, check the
list first: `001` and `002` are stand-ins and must not be applied there. Only an
adapted version of `003` belongs in your project.

`003` creates one new table and backfills nothing. Adding the foreign key briefly
locks `users` against writes, so set a `lock_timeout` on a busy database. Apply it
before deploying the code. Rollback SQL is at the bottom of the file and deletes
saved preferences.
