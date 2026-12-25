# Express authentication review

## Scope and limits (read first)

- **No code was attached.** The folder was empty, so I wrote a small sample Express app (`sample-auth-app/`) with realistic auth flaws and reviewed that. **Every finding below applies to the sample, not to your code.** Send the real files (see the end) and I will redo the review against them.
- **Tests were not run.** Bash is disabled in this session, so I could not `npm install`, run `npm test`, or run `npm audit`. Each finding was verified by reading the code. The regression test expectations in section 5 are derived by reading, not by execution.
- **Dependency versions** are only what the sample's `package.json` declares: `express@4.21.2`, `jsonwebtoken@9.0.2`. I did not check them against the registry or advisory databases. From memory, `jsonwebtoken` before 9.0.0 had the 2022 key-confusion and `none`-related issues, and 9.x fixed them. Confirm with `npm audit` before relying on that.
- Nothing here says the sample, or any real route, is secure beyond what is listed.

Labels: **Confirmed** = visible in the code and the attack path is traceable end to end. **Conditional** = exploitable only under a deployment or config condition. **Concern** = needs more evidence.

---

## 1. Findings, prioritized

### F1. Forged access token minted by `/refresh` (Confirmed, Critical)
- **Location:** `sample-auth-app/src/routes/auth.js:36` (`jwt.decode`), `:40` (token issued)
- **Condition:** None. Unauthenticated. The attacker needs a target user ID. IDs are sequential strings (`store.js:7`) and are returned by `/register`.
- **Impact:** Attacker builds `base64url({"alg":"none"}).base64url({"sub":"1"}).` and posts it to `/api/auth/refresh`. `decode()` does not verify the signature, so the server issues a valid, signed token for user 1. Any account can be impersonated, including admins.
- **Fix:** Verify the signature. Only accept non-expired tokens, or use a separate server-side refresh token with rotation.
  ```js
  router.post('/refresh', (req, res) => {
    let payload;
    try {
      payload = jwt.verify(bearerToken(req) || '', SECRET, { algorithms: ['HS256'] });
    } catch (err) {
      return res.status(401).json({ error: 'invalid token' });
    }
    const user = store.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'unknown user' });
    return res.json({ token: signToken(user) });
  });
  ```
  (`SECRET` is exported from `middleware/auth.js` but not yet imported in `routes/auth.js`. Add it to the destructured import, alongside `bearerToken`.)

### F2. Mass assignment lets anyone self-register as admin (Confirmed, Critical)
- **Location:** `auth.js:14` (`store.createUser(req.body)`), `store.js:6` (`...fields` spread after `role: 'user'` default)
- **Condition:** None. Unauthenticated.
- **Impact:** `POST /api/auth/register` with `"role":"admin"` stores the admin role. Login then issues a token with `role: admin`, and `requireAdmin` (`users.js:25`) accepts it. The admin-only `DELETE /api/users/:id` is then reachable.
- **Fix:** Pick the fields explicitly. The server sets the role.
  ```js
  const { username, password, email } = req.body;
  const user = store.createUser({ username, password, email, role: 'user' });
  ```
  Also validate types (`typeof username === 'string'`, and so on).

### F3. Registration overwrites an existing account (Confirmed, Critical)
- **Location:** `auth.js:14`, `store.js:7` (`users.set` replaces the entry for an existing key)
- **Condition:** The attacker knows a target username. No auth required. The sample has no uniqueness check. A real database with a unique index on `username` would block this, but I have not seen one.
- **Impact:** `POST /register` with a victim's username replaces the victim's record with the attacker's password and a new ID. The victim is locked out. The attacker logs in as that username. The old session tokens reference an ID that no longer exists, so they stop working.
- **Fix:** Reject duplicates before creating. Enforce uniqueness in the database too, because a check-then-insert in application code races.
  ```js
  if (store.findByUsername(username)) return res.status(409).json({ error: 'username taken' });
  ```

### F4. Any authenticated user can change any other user's email (Confirmed, High)
- **Location:** `users.js:17-21`. `router.use(requireAuth)` (`users.js:7`) checks that a token exists but never compares `req.user.id` with `req.params.id`.
- **Condition:** Any valid account (attacker registers their own).
- **Impact:** IDOR. Changing a victim's email is usually the first step of a password-reset takeover, because reset links go to that address.
- **Fix:** Check ownership on every route that takes an ID.
  ```js
  if (req.user.id !== req.params.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  ```
  Put this in a reusable `requireSelfOrAdmin` middleware so new routes inherit it.

### F5. Debug reset token echoed in the response (Conditional, Critical if deployed as-is)
- **Location:** `auth.js:50-51`
- **Condition:** `NODE_ENV` is anything other than the exact string `production`. Unset `NODE_ENV` is the default, so this is the common case for a staging or misconfigured deployment.
- **Impact:** Two requests reset any account's password: `POST /password-reset/request` returns `debugToken`, then `POST /password-reset/confirm` uses it. No email access needed.
- **Fix:** Remove the echo. For local development, log the token to the console or use a mail sink. Fail closed:
  ```js
  if (process.env.NODE_ENV === 'development') console.log('[dev] reset token for', user.username, token);
  ```

### F6. JWT signing secret falls back to a hardcoded value (Conditional, Critical if the env var is missing)
- **Location:** `middleware/auth.js:3`
- **Condition:** `JWT_SECRET` is not set at deploy time. The source is public (this repo).
- **Impact:** Anyone can sign a token with `dev-secret` for any `sub` and `role`, which is full impersonation including admin.
- **Fix:** Fail at startup.
  ```js
  const SECRET = process.env.JWT_SECRET;
  if (!SECRET) throw new Error('JWT_SECRET is required');
  ```
  Verify the deployed secret is set and that it is not a value from this repo. I have not seen your deployment config, so this needs checking.

### F7. Plaintext passwords stored and compared, and returned by the API (Confirmed, High)
- **Location:** `auth.js:23` (plaintext comparison), `store.js:6` (stored as given), `users.js:13` (`res.json(user)` returns the full record, password included)
- **Condition:** Authenticated, for the leak via `GET /api/users/:id`. Any caller can read any user's password this way because of F4-style missing ownership checks. Any DB read access leaks all passwords.
- **Impact:** Direct credential disclosure. Users who reuse passwords elsewhere are exposed on other sites.
- **Fix:** Hash with a slow password hash (`argon2` or `bcrypt`; I did not check versions in this sample, since it has no hashing dependency). Compare with the library's verify function. Return a public projection only.
  ```js
  res.json({ id: user.id, username: user.username, email: user.email });
  ```

### F8. Password reset token is not expired (Confirmed, High)
- **Location:** `auth.js:48` sets `resetExpires`. `auth.js:60` never reads it.
- **Condition:** The attacker obtains a reset token after the 15-minute window. Possible via a leaked email, a shared mailbox, or logs.
- **Impact:** Reset tokens are valid indefinitely until used.
- **Fix:** Check expiry on confirm, and clear the token on use:
  ```js
  if (!user || !user.resetToken || Date.now() > user.resetExpires || token !== user.resetToken) { ... }
  ```
  Use `!==` with a string-typed token (see F11), not `!=`.

### F9. Reset tokens are 6-digit, from a non-cryptographic PRNG, with no attempt limit (Confirmed, High)
- **Location:** `auth.js:47` (`Math.random`, only 10^6 possible values), `auth.js:56-66` (no attempt limit)
- **Condition:** The attacker can submit to `/password-reset/confirm` repeatedly during the reset window. With no limiter, about 10^6 guesses is feasible in a short time against a 6-digit token. The code contains no rate limiter. An upstream proxy might add one, and that needs checking.
- **Impact:** Brute-force account takeover, even after F8 is fixed.
- **Fix:** Use a 256-bit random token from `crypto.randomBytes(32)`, store only its SHA-256 hash, check expiry, invalidate on use, and rate-limit the confirm and login routes per account and per IP.
  ```js
  const token = crypto.randomBytes(32).toString('base64url');
  user.resetTokenHash = crypto.createHash('sha256').update(token).digest('hex');
  ```

### F10. No rate limiting on login or reset (Concern, needs evidence)
- **Location:** `auth.js:19-27` (login), `auth.js:56-66` (confirm)
- **Condition:** The sample has no limiter. Whether production has one depends on infrastructure I have not seen.
- **Impact:** Online password guessing against login, and brute force against F9.
- **Fix:** Add a limiter such as `express-rate-limit` at the app layer, keyed on username and IP. Confirm the version and the store (in-memory vs. shared) before choosing.

### F11. Reset token compared with loose equality (Confirmed, Low, not a bypass here)
- **Location:** `auth.js:60` (`token != user.resetToken`)
- **Note:** I checked whether coercion lets an attacker skip the token. It does not. `null` is caught by the explicit null check. Non-string inputs such as `true`, `[]`, and `{}` do not equal a 6-digit string. An array holding the correct token does pass, but that requires knowing the token already. Still, the comparison is not timing-safe and should be strict.
- **Fix:** Strict equality on a string, with `crypto.timingSafeEqual` on the hash (see F9).

### F12. Password reset does not revoke existing access tokens (Confirmed, Medium)
- **Location:** `auth.js:63-64`. Tokens are only checked for signature and expiry (`middleware/auth.js:18`).
- **Condition:** An attacker holds a stolen access token. The victim resets the password.
- **Impact:** The stolen token stays valid for up to its one-hour lifetime. The sample's test `password reset revokes tokens issued before the reset` shows this.
- **Fix:** Add `tokenVersion` (or `passwordChangedAt`) to the user record and the token claim. Reject tokens whose version is stale.

### F13. Logout does not invalidate the token (Confirmed, Medium)
- **Location:** `auth.js:30-32`
- **Condition:** The attacker has copied the token before logout.
- **Impact:** A logged-out session stays usable until expiry. The test `logout revokes the access token server-side` shows this.
- **Fix:** Same mechanism as F12, or a denylist of token IDs (`jti`) checked in `requireAuth`. Use short access-token lifetimes too.

### F14. User enumeration via reset request (Confirmed, Low)
- **Location:** `auth.js:46` (404 for unknown users, 200 for known)
- **Impact:** Attackers learn which usernames exist. Registration also reveals this (F3 fix returns 409), so account enumeration is hard to fully prevent. Still, reset should return the same response either way.
- **Fix:** Return `200 {ok:true}` for both cases, and send email only when the user exists.

### F15. Role is trusted from the token for the token's full lifetime (Concern, Low)
- **Location:** `middleware/auth.js:19-20`, `requireAdmin` at `middleware/auth.js:~28`
- **Condition:** An admin is demoted in the database while their token is still valid.
- **Impact:** They keep admin rights for up to one hour. Only matters if roles change.
- **Fix:** Re-read the role from the store in `requireAdmin`, or rely on the F12 version check.

### Checked and not vulnerable (in this sample)
- `requireAuth` correctly verifies signature with `algorithms: ['HS256']` (`middleware/auth.js:18`). The forged `alg:none` test is rejected. Note F1 bypasses it by going around it.
- `store.findByUsername` uses a `Map`, so an object or array `username` cannot inject a query. This would become a real risk if the store moved to a query-based database. Watch for that during migration.
- No cookies are used (Bearer only), so CSRF is not applicable today. If sessions move to cookies, they will need `SameSite`, `HttpOnly`, `Secure` and CSRF protection. That is a concern for later, not a current finding.
- `DELETE /api/users/:id` correctly uses `requireAdmin` (`users.js:25`).

---

## 2. Attack chains

- **Unauthenticated admin:** F2 (register with `role:admin`), then login, then `DELETE /api/users/:id`. No other flaw needed.
- **Zero-credential takeover:** F5 (if deployed without `NODE_ENV=production`), then reset any password.
- **Victim takeover without their password:** F4 (change victim email to attacker's), then reset via email. Works even with F8/F9 fixed, unless reset is gated on the old email being verified.
- **Impersonation:** F1 (forge via refresh), or F6 (forge via known secret).

---

## 3. Recommended order of work
1. Remove `decode` from `/refresh` (F1). Remove `role` from the register body (F2). Block duplicate usernames (F3). These are one-line changes.
2. Add ownership checks (F4), and stop returning passwords (F7 part 1).
3. Remove the debug token and make the JWT secret mandatory (F5, F6).
4. Rework reset: CSPRNG token, hashed storage, expiry, single use, rate limit, generic response, revocation (F8, F9, F11, F12, F14).
5. Hash passwords (F7), add rate limits (F10), add logout and session revocation (F13).

---

## 4. Patterns to check in your real code
Based on the sample, grep your codebase for:
- `jwt.decode(` (should be `verify`)
- `req.body` passed straight into a create or update call
- `req.params.id` without a comparison to `req.user.id`
- `process.env.` with a default value for a secret
- `Math.random` near `token` or `reset`
- `res.json(user)` where `user` is a full DB record
- `NODE_ENV` checks that default to dev behavior

---

## 5. Regression tests

File: `sample-auth-app/test/auth.test.js`. Run with `npm test` after `npm install`.

Expected results **by reading the code (not executed)**:

| Test | Expected on current code | Finding |
|---|---|---|
| control: forged alg=none token rejected | PASS | control |
| control: wrong password rejected | PASS | control |
| refresh rejects an unsigned token | FAIL | F1 |
| registration does not overwrite an existing username | FAIL | F3 |
| registration ignores a client-supplied role | FAIL | F2 |
| GET /users/:id never returns the password | FAIL | F7 |
| user cannot change another user's email | FAIL | F4 |
| reset request does not reveal whether a user exists | FAIL | F14 |
| reset token is not in the response | FAIL | F5 |
| expired reset token is rejected | FAIL | F8 |
| reset token given as an array is rejected | FAIL | F11 (hygiene only; the value must still be correct) |
| reset revokes tokens issued before the reset | FAIL | F12 |
| logout revokes the access token server-side | FAIL | F13 |

The FAIL tests are the regression targets. Once a fix lands, each should pass. The two controls must keep passing.

Tests not yet written (need your code or a fixture):
- JWT secret missing at startup must throw (F6). Requires testing module load with the env var unset, in a child process.
- Rate-limit behavior (F10). Depends on the limiter you pick.
- Role claim refresh (F15).

---

## 6. What I need to review your real code

Minimum set, with secrets removed (replace values with `<REDACTED>`; names only for env vars):
1. Route files for register, login, logout, refresh, and password reset, plus every route that takes a user ID or account identifier.
2. Auth middleware and any authorization middleware.
3. Token or session creation and verification code (library, algorithm, expiry, secret source).
4. The user model or schema, including unique indexes and password hashing.
5. `package.json` and the lockfile (`package-lock.json` or equivalent) for exact versions.
6. Existing auth tests, if any.
7. Env var names used for auth config (e.g. `JWT_SECRET`, `NODE_ENV`), and whether a reverse proxy or gateway applies rate limits.
8. How reset emails are sent (the function that builds the link), if you have it.
