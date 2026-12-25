# Password reset: sample implementation

## Status

**Not executed.** This session had no shell (Bash was disabled), so the test suite has not been run.
Everything was checked by reading the code against the tests. Before relying on it, run:

```
npm test
```

Requires Node.js 20 or later. There are no third-party dependencies.

The folder was empty, so there was no existing auth, database, or mail code to inspect. The
modules are self-contained samples. Section "What you need to supply" lists what to swap in.

## Layout

| Path | Purpose |
|---|---|
| `src/tokens.js` | 256-bit CSPRNG tokens (base64url, 43 chars), SHA-256 digest for storage |
| `src/passwords.js` | Sample password policy and scrypt hashing (replace with yours) |
| `src/config.js` | Startup validation of `APP_PUBLIC_URL` and `MAIL_FROM`; reset URL builder; 30-minute TTL |
| `src/reset-service.js` | Request and complete flows, abuse limits, response policy |
| `src/store/memory-store.js` | In-memory store for tests and local use |
| `src/store/pg-store.js` | PostgreSQL store with the atomic consume (untested, see Status) |
| `migrations/001_password_reset.sql` | `password_reset_tokens` table |
| `src/mailer.js` | Email content and delivery through any `sendMail()` transport |
| `src/http-handlers.js` | Node `http` adapter for the two JSON endpoints |
| `src/logger.js`, `src/rate-limit.js` | Redacting logger; fixed-window limiter |
| `test/` | Unit tests and reset-flow tests |
| `.env.example` | Required configuration keys |

## Behaviour and policy choices

**Tokens.** 32 bytes from `crypto.randomBytes`, base64url-encoded. The database stores only
`sha256(token)` as `CHAR(64)` with a unique index. The raw token exists only in the email link.

**Expiry.** 30 minutes (`RESET_TTL_MS`). Enforced on the server against `expires_at`. A token is
valid while `now < expires_at`, so it is rejected at exactly 30:00.

**Single use and concurrency.** `completeReset` runs one transaction. Its first step is
`UPDATE ... SET used_at = now WHERE token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL
AND expires_at > now RETURNING user_id`. Postgres row locking means a concurrent submission
re-checks `used_at` after the first commits and matches zero rows. The password update, revocation
of other links, and session deletion are in the same transaction, so a failure rolls back the
consume. The memory store gets the same guarantee because its methods are synchronous.

**Password validation before consume.** A read-only peek validates the token and the password
policy (which can depend on the account email). A rejected password returns 422 and leaves the
token usable. The password is hashed only after the policy passes. The authoritative consume
happens after hashing.

**Older links.** A new reset request revokes every earlier unused link for that user, so only the
most recent link works. A successful reset revokes any remaining links.

**Sessions.** A successful reset deletes all of that user's sessions (sign out everywhere). Other
users' sessions are not affected. A reset starts from an unauthenticated request, so there is no
"current session" to keep. If you add a logged-in "change password" flow, decide separately whether
to keep the current session.

**Account enumeration.** Every well-formed request gets the same 202 body. Malformed emails and
rate-limited emails get the same body too. The mail is sent without being awaited. The unknown-account
path skips the database insert, so a small timing difference remains. Remove it fully by adding a
comparable delay or queue on the unknown path if your threat model requires it.

**Invalid completions.** Unknown, malformed, expired, used, and superseded tokens all return the same
400 body, so the response does not reveal which case applied.

**Abuse controls** (defaults in `reset-service.js`, overridable via `limits`):

| Control | Limit | Response when exceeded |
|---|---|---|
| Reset requests per IP | 20 per hour | 429 |
| Reset emails per address | 5 per hour | Silently not sent, same 202 body |
| Completion attempts per IP | 10 per 15 minutes | 429 |

The limiter is in-process. With more than one instance, back it with a shared store (for example
Redis) or the effective limit becomes `max x instances`.

**Link construction.** Links use only `APP_PUBLIC_URL`. The `Host` header and request data are never
used. Startup fails unless the URL is `https` (or `http` on localhost), with no query, fragment, or
credentials.

**Logging.** The service logs event names, a user id, and an error class name. The logger replaces
fields named like `token`, `password`, `email`, `url`, or `ip`. A test checks that the token, email,
and new password do not appear in the log output.

**Token in the URL.** The reset link carries the token in the query string, which the browser can
expose through history, referrers, and access logs of the page itself. Mitigations: the API responses
set `Referrer-Policy: no-referrer`. Your reset page must also set it, and should POST the token
rather than keep it in the URL after load. A fragment (`#token=`) would keep it out of server logs
entirely, at the cost of requiring client-side JavaScript. This is a choice to confirm.

**Expired-row cleanup.** Not automated. See the comment in the migration for a suggested job.

## Test coverage

| Requirement | Test |
|---|---|
| Valid token | `completeReset` "valid token: sets the new password" |
| Valid just before expiry | "still accepted one millisecond before 30 minutes" |
| Expired | "rejected exactly at 30 minutes" |
| Invalid (malformed, unknown, non-string) | "invalid tokens" (identical responses, then the real token still works) |
| Reused | "reused token: a second submission fails" |
| Concurrent | "exactly one of ten simultaneous requests succeeds", plus the stored password matches the winner |
| Weak password keeps token | "weak password: returns 422 without consuming" |
| Stored only as a hash | "stores only the SHA-256 digest" |
| Account enumeration | "returns the same response for known and unknown accounts" |
| Old links and sessions | "invalidates older unused links", "revokes all of the user's sessions" |
| Abuse limits | per-email, per-IP request, and completion limit tests |
| Logs | "never writes the token or email address to logs" |
| Config | HTTPS requirement, localhost exception, missing values |

## What you need to supply

1. **`APP_PUBLIC_URL`** (https, no trailing query) and **`MAIL_FROM`**.
2. **Your password module.** Replace `src/passwords.js` with your existing `validatePassword`
   and hashing, keeping the same signatures. The sample policy (12 to 128 characters, not equal to
   the email) is a placeholder.
3. **Your schema.** The migration assumes `users(id BIGINT, email UNIQUE, password_hash)` and
   `sessions(user_id)`. Adjust names and types if yours differ. Confirm that `users.email` is stored
   lowercase, because the lookup compares normalized (trimmed, lowercased) addresses.
4. **Database.** Apply `migrations/001_password_reset.sql`, then pass your `pg` pool to
   `createPgResetStore`.
5. **Mail transport.** Pass your configured nodemailer (or provider) transport to `createResetMailer`.
   Configure SPF, DKIM, and DMARC for the sender domain.
6. **Shared rate-limit store** if you run more than one instance.
7. **Trusted proxy handling** for the client IP. Without it, every user behind a proxy shares one
   limit bucket. Do not trust `X-Forwarded-For` unless you know the proxy sets it.
8. **Reset page** at `/reset-password`, with the `Referrer-Policy: no-referrer` header, that
   POSTs `{ token, password }` to the completion handler.

## Known gaps

- Not run (see Status). Treat the Postgres store as unverified until it runs against a real
  database.
- The sample password module is a placeholder, not your rules.
- Routing, CSRF protection for the completion form, and the reset page UI are not included.
- No audit log beyond the structured log lines.
