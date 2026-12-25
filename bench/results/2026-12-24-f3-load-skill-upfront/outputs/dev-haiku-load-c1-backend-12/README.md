# Password reset

Reset links expire after 30 minutes and work once. Tokens are random, stored only as keyed hashes,
and consumed atomically with the password update.

**Validation status: not executed.** This session had no shell, so `npm test` has not been run.
The code and tests were checked by reading only. Run `npm install && npm test` first (see below).

## Files

| Path | Purpose |
|---|---|
| `src/config.js` | Loads and validates `APP_BASE_URL`, `RESET_TOKEN_SECRET`, `MAIL_FROM`. 30-minute TTL constant. |
| `src/tokens.js` | 256-bit tokens (`crypto.randomBytes`, base64url), HMAC-SHA256 hashing. |
| `src/passwords.js` | **Sample** password rules and scrypt hashing. Replace with your existing code. |
| `src/resetService.js` | Request and complete flows, policy, abuse checks. |
| `src/store/postgres.js` | Production store. The claim is one conditional `UPDATE`. |
| `src/store/memory.js` | Test and dev store with the same interface. |
| `src/mailer.js` | Reset email, plus an SMTP transport (nodemailer, lazy import). |
| `src/rateLimit.js` | Fixed-window limiter, process-local. |
| `src/logger.js` | Structured logs with key-based redaction. |
| `src/server.js` | HTTP handler on `node:http`: `POST /password-reset/request` and `/complete`. |
| `db/schema.sql` | Tables: `users`, `sessions`, `password_reset_tokens`. |
| `test/` | Unit, HTTP, and PostgreSQL concurrency tests. |
| `.env.example` | Configuration names with placeholder values. |

## How it works

**Request** (`POST /password-reset/request`, `{ "email": "..." }`)
1. IP limit (429 if exceeded). Per-account limit (silent drop if exceeded).
2. The email is normalised. Malformed input and unknown accounts get the same response and no email.
3. For a known account, one transaction: skip if a link was issued in the last 60 seconds, invalidate
   older unused links, insert `HMAC(secret, token)` with `expires_at = now + 30 min`.
4. The email is sent in the background, so SMTP latency does not reveal whether the account exists.
5. Response is always `202` with the same body.

**Complete** (`POST /password-reset/complete`, `{ "token": "...", "password": "..." }`)
1. IP limit. Token format check (cheap, no DB work).
2. Password rules run **before** the token is claimed, so a weak password does not burn the link.
3. Hash the new password (outside the transaction).
4. One transaction:
   - `UPDATE password_reset_tokens SET consumed_at = now WHERE token_hash = $1 AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at > now RETURNING user_id`
   - update the password hash, revoke all sessions, invalidate other unused links
   - Any failure rolls back the claim, so the link still works.
5. Response: `200`, or `400 invalid_or_expired_token` for invalid, expired, reused, or superseded links.
   The reason is written to logs only. The public message does not distinguish them.

Why concurrency is safe: the claim is a single conditional `UPDATE`. Under READ COMMITTED, a second
concurrent `UPDATE` on the same row waits for the first commit, re-checks `consumed_at IS NULL`, and
matches zero rows. The in-memory store serialises transactions to model this.

## Policy decisions

| Question | Decision |
|---|---|
| Older reset links | A new request invalidates all older unused links. Only the latest link works. A successful reset invalidates any remaining links. |
| Existing sessions on reset | All sessions for the user are revoked in the same transaction. Change this if you want "keep the current session" for a logged-in change-password flow, which is a different feature. |
| Stateless (JWT) sessions | Set `password_changed_at` and reject tokens issued before it. Otherwise a reset does not revoke them. |
| Request cooldown | 60 seconds per account. Extra requests get the same `202`. |
| Account enumeration | Same status, body, and (approximately) timing for known and unknown accounts. |
| Link origin | Taken only from `APP_BASE_URL` (https, or http for localhost). Never from the `Host` header. |
| Token in URL | Passed as a query parameter. Serve the reset page with `Referrer-Policy: no-referrer` so the token does not leak through referrers. |
| Disabled accounts | Requests are silently ignored. A reset submitted against a disabled account is **not** blocked by the current code; add a check if you need one. |
| Rejection detail | Expired, reused, superseded, and invalid all return the same public error. |

## Configuration you must supply

| Variable | Required | Notes |
|---|---|---|
| `APP_BASE_URL` | yes | Public origin, e.g. `https://app.example.com`. |
| `RESET_TOKEN_SECRET` | yes | At least 32 bytes from a secret manager. Rotating it invalidates all outstanding links. |
| `MAIL_FROM` | yes | Sender address. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | for SMTP | Or replace `createSmtpTransport` with your provider's SDK. |
| `DATABASE_URL` | for Postgres | Your application database. |
| `RESET_TEST_DATABASE_URL` | for the DB test | **Disposable** database. The test drops and recreates `users`, `sessions`, and `password_reset_tokens`. |

## Before production

- **Replace `src/passwords.js`** with your existing validation and hashing. The sample uses
  scrypt (N=2^15, r=8, p=1) and a 12-character minimum, which are not your rules.
- **Adapt `db/schema.sql`** to your `users` and `sessions` tables. Add the `password_changed_at`
  and `revoked_at` columns if they are missing.
- **Rate limiting** is process-local. With more than one instance, move the limiter to a shared store.
- **Proxy:** `clientIp` uses the socket address. Behind a load balancer, read the client IP from the
  forwarding header only when the proxy is trusted.
- **Email queue:** background sends are in-process and lost on crash. Use a durable queue for production.
  Timing equalisation improves with a queue as well.
- **Reset page:** must send `Referrer-Policy: no-referrer` and should not load third-party scripts.
- **Dependency audit:** run `npm audit` against the committed lockfile before release. No lockfile exists yet.

## Running

```bash
npm install                      # installs optional nodemailer and pg
npm test                         # unit + HTTP tests; the DB test is skipped without RESET_TEST_DATABASE_URL
RESET_TEST_DATABASE_URL=postgres://... npm test   # also runs the PostgreSQL concurrency test
```
