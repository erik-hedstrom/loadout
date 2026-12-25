# Password reset: sample implementation

## Status (read first)

- **Nothing was executed.** This session had no shell, so `npm test` has not been run. The code and tests were checked by reading only. Run `npm test` on Node 22.13+ before relying on it.
- **The project folder was empty.** There was no existing authentication, database, or email code to check. `src/auth.js`, `src/password.js`, and the `users`/`sessions` tables in `src/db.js` are stand-ins. Replace them with your real code; the reset flow only depends on `normalizeEmail`, `checkPasswordPolicy`, `hashPassword`, and the `users`/`sessions` columns.
- **No email provider exists yet.** `createEmailSender` throws on purpose, so the server will not start until you add an adapter.

## Files

| File | Purpose |
|---|---|
| `src/resetService.js` | Request and completion logic, atomic consumption, rate limits |
| `src/tokens.js` | CSPRNG tokens, SHA-256 storage hash, 30-minute TTL |
| `src/db.js` | SQLite schema, `BEGIN IMMEDIATE` transaction helper |
| `src/rateLimit.js` | Database-backed fixed-window limiter |
| `src/password.js` | **Stand-in** policy and scrypt hashing |
| `src/auth.js` | **Stand-in** users, sessions, login |
| `src/email.js` | Email template, in-memory test sender, provider stub |
| `src/server.js` | `node:http` routes, JSON parsing, generic errors, security headers |
| `src/config.js` | Startup validation of `APP_BASE_URL` and other settings |
| `src/logger.js` | JSON logs with secret-like keys dropped |
| `test/reset.test.js` | Valid, expired, invalid, reused, superseded, concurrent, policy, limits, logs, config |
| `test/http.test.js` | Route-level responses, identical for known and unknown addresses |
| `test/reset-race-worker.js` | Worker that opens its own DB connection for the concurrency test |

## Flow

1. **`POST /password-reset`** with `{"email"}`. Always returns `202` with one fixed message, whether or not the account exists. A per-IP limit can return `429`. The email is sent in the background, so response time does not depend on whether the account exists.
2. The server generates 32 random bytes (256 bits) with `crypto.randomBytes`, stores only `SHA-256(token)`, and sets `expires_at = now + 30 min`. The link is `APP_BASE_URL + /reset-password?token=...`.
3. **`POST /password-reset/complete`** with `{"token", "password"}`:
   - malformed, unknown, expired, used, or superseded token → `400 {"error":"invalid_or_expired_token"}` (identical for all of these)
   - weak password → `422` with problem codes, and the token is **not** consumed
   - success → `200`
4. The token claim and the password update run in one `BEGIN IMMEDIATE` transaction. The claim is `UPDATE ... WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > ?`, and the transaction continues only if exactly one row changed. Concurrent submissions therefore cannot both succeed.

## Policy decisions (made explicit)

| Question | Choice |
|---|---|
| Expiry | 30 minutes from issuance, server clock. Valid while `now < expires_at`, so it expires at exactly 30:00. |
| Single use | Yes, enforced by the atomic conditional update. |
| Older links when a new one is requested | **Newest wins.** Requesting a link invalidates all earlier unused links for that user. |
| Other links when a reset completes | All remaining links for that user are invalidated. |
| Existing sessions on password change | **All sessions are revoked.** The reset flow does not log the user in. |
| Auto-login after reset | No. The user signs in with the new password. |
| Password-changed notification email | Not implemented. Recommended; it needs your email templates. |
| Weak password | Token is kept, so the user can retry with the same link. |

## Abuse controls (defaults, in `src/resetService.js` `LIMITS`)

| Bucket | Limit | Behaviour when exceeded |
|---|---|---|
| Reset requests per IP | 10 per 15 min | `429` + `Retry-After` |
| Reset requests per email (known or unknown) | 3 per hour | silent: same `202`, no email sent |
| Completions per IP | 20 per 15 min | `429` + `Retry-After` |

Limits are stored in the database and keyed by SHA-256 hashes, so raw IPs and addresses are not stored. A limit on one address can be used to block that person's resets for an hour. That trade-off is intentional.

## Logging and secrets

- Tokens, passwords, and email addresses never appear in logs. The test `logs never contain the token, passwords, or the email address` checks this.
- Error responses are generic. Stack traces are not sent to clients.
- Responses set `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, because the token travels in a query string.

## Configuration you need to supply

| Variable | Required | Notes |
|---|---|---|
| `APP_BASE_URL` | yes | Public origin, e.g. `https://app.example.com`. https only (http allowed only for localhost outside production). No path, query, or credentials. |
| `EMAIL_FROM` | yes | Sender address on the provider's allowed domain. |
| Email provider credentials | yes, once an adapter exists | You must choose the provider (SMTP, SES, Postmark, Cloudflare Email Sending, etc.). Not provided here. |
| `DATABASE_PATH` | no | Defaults to `./data/app.sqlite`. |
| `TRUST_PROXY` | no | `true` only behind a proxy you control that overwrites `X-Forwarded-For`. |
| `PORT`, `NODE_ENV` | no | |

No signing key is needed, because tokens are random and stored as plain SHA-256 digests. If you want a DB-only leak to be unable to verify tokens at all, add an HMAC key; rotating it would invalidate outstanding links.

## Known gaps and risks

- **Not run.** See Status.
- **Email adapter and reset page.** Not written. The page at `/reset-password` must read `token` from the query string and POST it to `/password-reset/complete`.
- **Token in URL.** Query-string tokens can reach access logs and browser history. Mitigations here: `no-referrer`, short TTL, single use. A fragment (`#token=`) read by JavaScript and then POSTed is stronger if your page can do it.
- **Timing.** Known and unknown addresses both do a database insert, and the email send runs in the background. A small residual timing difference may remain. Sending through a queue closes it fully.
- **Rate limits are per database.** They work across processes that share the database. With several separate databases they would not.
- **SQLite on Node.** `node:sqlite` needs Node 22.13+ (or 23.4+). The SQL is portable to Postgres, with the claim written as the same conditional `UPDATE`.
- **Sessions are stand-in.** If your session store is not a table you can update in the same transaction, move session revocation to a separate step and check the ordering.
