# Login returns 401 after a successful password check

## Read this first

The folder was empty. There was no endpoint, middleware, or session code to inspect. I built a small stand-in login service (`src/`) with a realistic 401 path, then traced, fixed, and tested that. The root cause below is the one I planted in the stand-in, not a diagnosis of your code. The method carries over; the specific finding does not.

Also: the Bash tool was disabled in this session, so **I could not run Node, the tests, or the repro script**. Everything below was verified by reading the code, not by execution. Run the commands in "To verify" before trusting it.

## Layout

| File | Role |
|---|---|
| `src/password.js` | scrypt hash and constant-time verify |
| `src/users.js` | repository: maps DB row (snake_case) to domain user (camelCase) |
| `src/sessions.js` | server-side session store; cookie carries an opaque random id |
| `src/app.js` | HTTP handler: `POST /login`, `GET /me`, cookie parsing, 401 logging |
| `src/sample-data.js` | two sample accounts: `alice` (verified), `bob` (unverified) |
| `scripts/repro.js` | smallest repro; prints status and reason codes, never secrets |
| `test/login.test.js` | regression tests |

## Every path that can produce a 401

| # | Where | Condition | Log reason | Caused by login request or later request? |
|---|---|---|---|---|
| 1 | `handleLogin` step 1 | unknown email, or wrong password | `invalid_credentials` | login request (expected) |
| 2 | `handleLogin` step 2 | password OK, `user.emailVerified` falsy | `email_not_verified` | login request |
| 3 | `handleMe` | no `sid` cookie, or session unknown/expired | `no_valid_session` | subsequent request |
| 4 | `handleMe` | session valid but user row missing | `session_user_missing` | subsequent request |

Paths 1 and 2 are the only ones reachable from a successful password check, so they are the candidates. Paths 3 and 4 only run after a login that issued a cookie.

## Evidence

Traced by reading `handleLogin` in order:

1. `verifyPassword` returns true for alice, so the password check succeeds.
2. The gate at step 2 reads `user.emailVerified`.
3. `toUser` in `src/users.js` built that field from `row.emailVerified`. The row, as the database returns it, has `email_verified`. So the field is `undefined`, and `!undefined` is true.
4. The handler returns 401 `email_not_verified` **before** it creates a session or sets a cookie.

So the failure is on the login request itself. The later `/me` 401 is downstream: there is no cookie to send.

Expected output of `npm run repro` before the fix (from reading the code, not executed):

```
{"case":"verified account, correct password","login_status":401,"server_reasons":["401 reason=email_not_verified"],"set_cookie_name":null,"me_status_with_cookie":null}
{"case":"unverified account, correct password","login_status":401,"server_reasons":["401 reason=email_not_verified"],"set_cookie_name":null,"me_status_with_cookie":null}
{"case":"verified account, wrong password","login_status":401,"server_reasons":["401 reason=invalid_credentials"],"set_cookie_name":null,"me_status_with_cookie":null}
{"case":"GET /me with no cookie","me_status":401}
```

The first and second rows look identical in status and reason. That is the point of the sample: a verified account is refused for the same reason as an unverified one, which is the signature of a data-mapping bug, not a password problem.

## Confidence

- **High** that, in the stand-in, the 401 comes from the login request at the `email_not_verified` gate, caused by the `emailVerified` / `email_verified` mismatch. Reading the code makes this near-certain.
- **Not known** for your real project. The same symptom ("401 right after the password check") can also come from a session or cookie problem that happens inside the login handler, a middleware that runs on `/login`, or a different gate. To confirm, look at which reason your server logs at the moment of the 401 (see "Applying this to your code").

## Root-cause fix

Smallest change, in the one layer that owns column names (`src/users.js`):

```diff
-    emailVerified: row.emailVerified, // BUG: the column is email_verified
+    emailVerified: row.email_verified,
```

Two defensive edits, not part of the root cause:

- `src/app.js`: `const body = (await readJson(req)) || {};` so a JSON `null` body gets a 401, not a 500.
- Test helpers call `closeAllConnections()` before `close()` so idle keep-alive sockets don't delay shutdown.

I did not loosen the gate. Bob, who is unverified, still gets 401, and a test pins that.

## Regression tests (`test/login.test.js`)

| Test | Fails before fix? |
|---|---|
| repository maps `email_verified` onto `emailVerified` | **yes** |
| verified account + correct password → 200 + `sid` cookie | **yes** |
| cookie from that login authenticates `GET /me` | **yes** (login fails first) |
| unverified account + correct password → still 401 `email_not_verified` | no (guards against over-fixing) |
| wrong password → 401 `invalid_credentials`, no cookie | no |
| unknown email → same 401 body as wrong password | no |
| `GET /me` with no cookie → 401 | no |
| session expires after TTL → `/me` 401 | no |

Five of the eight tests protect behavior that already worked. The three that fail before the fix are the ones covering the reported bug.

## What I ran

- Nothing. Bash was disabled for this session, and no other tool executes code.
- Verified by reading: each file was checked for syntax and for the request paths in the tests.

## Unverified

- That `npm test` passes and that the pre-fix failures happen as described. These are predictions from reading.
- That `node --test test/login.test.js` works on your Node version. The code needs Node 18+ for global `fetch` and `node:test`.
- Anything about your real codebase. The endpoint, cookies, middleware, and session storage there may differ.
- Security review. The stand-in omits CSRF protection, rate limiting, `Secure` cookies (needed under HTTPS), and a dummy hash for unknown emails to equalize timing. Those matter for production but are not part of this 401.

## To verify (in this folder)

```
npm test          # expect 8 passing after the fix
npm run repro     # expect the table above, with login_status 200 on row 1
```

To confirm the bug, revert the one-line change in `src/users.js` and run `npm test`. Expect the three reported-bug tests to fail with 401 on login.

## Applying this to your code

Send me the login handler, the code that loads the user row, and the server log line emitted at the moment of the 401. Then:

1. Check which reason code or branch fires at the 401. If it is the verified gate, look for a field name mismatch between the query result and the code that reads it.
2. If the 401 is in the middleware instead, check whether it runs on `/login` (ordering issue) and whether the session is created before the response.
3. Reproduce with a single login request, as in `scripts/repro.js`, and do not print the password or cookie value.
