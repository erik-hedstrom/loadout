# Security Review: Express Authentication Routes

## Read this first

**No code was supplied.** The working folder was empty, so I wrote a small sample Express app (`src/`, `test/`, `package.json`) that follows typical patterns, and reviewed that. **Every finding below is about the sample, not your code.** The sample includes deliberate flaws, so the findings show what to look for, but they say nothing about your real routes.

**Nothing was executed.** This session has no shell tool, so I did not run `npm install`, `npm test`, or any exploit. All findings come from reading the code. The test file has not been run. Dependency versions are the `package.json` ranges only; I did not check them against a lockfile or the npm registry, and the bcryptjs behaviour in F6 needs confirmation by running the suggested test.

### Files needed for a real review

Send these, with secret values removed (variable names are enough):

1. Every route file that handles `/login`, `/register`, `/logout`, password reset, and any route that reads or changes user data.
2. The auth middleware and the place where `req.user` is set.
3. Session or JWT setup: the signing call, algorithm, expiry, cookie options, and where the secret comes from.
4. The user model or lookup function, and how reset tokens are generated and stored.
5. The app bootstrap (`app.js` or `server.js`) showing middleware order and error handling.
6. `package.json` and the lockfile (`package-lock.json` or equivalent), so I can check real versions.
7. Existing auth tests, if any.
8. Deployment facts: whether `NODE_ENV` and the JWT/session secret are set in production (names only), and whether the app runs behind a proxy or has rate limiting.

---

## Summary

| ID | Finding | Severity | Status |
|----|---------|----------|--------|
| F1 | JWT accepted without signature verification | Critical | Confirmed (code) |
| F2 | Password reset token returned to the caller and predictable | Critical | Confirmed (code) |
| F3 | Any user can read any profile, including hash and reset token | High | Confirmed (code) |
| F4 | Email change checks `req.body.id`, updates `req.params.id` | High | Confirmed (code) |
| F5 | Client can set `role` at registration | High | Confirmed (code) |
| F6 | Non-string password can crash the process (unhandled rejection) | High (DoS) | Probable; depends on bcryptjs and Node behaviour, verify by test |
| F7 | Tokens survive logout and password reset; no expiry | Medium | Confirmed (code) |
| F8 | Stack traces returned to clients | Low-Medium | Confirmed (code) |
| F9 | Cookie has no `sameSite` or `secure` flag | Medium | Needs evidence |
| F10 | Hard-coded fallback JWT secret | High if reachable | Needs evidence (deployment) |
| F11 | Account enumeration and no rate limiting | Low-Medium | Needs evidence |

---

## Confirmed findings

### F1. JWT accepted without signature verification (Critical)

- **Location:** `src/middleware/auth.js:16` (`jwt.decode`)
- **Conditions:** None beyond reaching any protected route. The attacker needs to know the `sub` (user id) they want to impersonate. Ids are small sequential integers in this sample.
- **Impact:** Anyone can create a token with any `sub` and `role` (including `admin`) and be treated as that user on every route using `requireAuth`. This is a full authentication bypass.
- **Fix:**
  ```js
  const payload = jwt.verify(token, SECRET, { algorithms: ['HS256'] });
  ```
  Wrap in try/catch and return 401 on failure. Fail closed if `SECRET` is missing:
  ```js
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
  ```
  Stop trusting `role` from the token. Load the user from the database on each request and use that role.
- **Regression tests:** `test/auth.test.js`, "token signed with a different secret is rejected" and "unsigned alg=none token is rejected".

### F2. Password reset token returned to the caller and predictable (Critical)

- **Location:** `src/routes/auth.js:46-51`. Line 50 generates `Buffer.from(\`${user.id}:${Date.now()}\`).toString('base64')`, and line 51 returns it in the response.
- **Conditions:** Unauthenticated. The attacker needs only a valid username.
- **Impact:** Any account can be taken over. The attacker requests a reset, receives the token in the response, and sets a new password. Token generation is also guessable: the format is user id plus timestamp.
- **Fix:**
  - Generate with `crypto.randomBytes(32).toString('base64url')`.
  - Store only a hash (SHA-256) of the token, with an expiry of 15–60 minutes.
  - Send the token by email only. Never return it in the response.
  - Return the same response and status whether or not the user exists (see F11).
  - Keep it single-use (already done at line 61).
- **Regression test:** "password reset request does not return the reset token".

### F3. Any user can read any profile, including hash and reset token (High)

- **Location:** `src/routes/users.js:8-13`. `GET /users/:id` has no ownership or role check, and line 13 returns the whole user object including `passwordHash` and `resetToken`.
- **Conditions:** Any valid account (after F1 is fixed, a real login is still enough).
- **Impact:** Read other users' bcrypt hashes for offline cracking, and read pending reset tokens. A pending reset token lets the attacker reset that password directly, so this is also an account takeover path.
- **Fix:**
  - Require `req.user.id === targetId` or an admin role. Otherwise return 403.
  - Return an explicit projection, e.g. `{ id, username, email, role }`, never the whole record.
- **Regression tests:** "user cannot read another user profile" and "profile responses never include password hash or reset token".

### F4. Email change checks the wrong identifier (High, IDOR)

- **Location:** `src/routes/users.js:16-22`. Line 18 checks `req.body.id`, but line 21 updates `req.params.id`.
- **Conditions:** Any valid account. The attacker sends `PATCH /users/<victim>/email` with body `{ "id": <attacker's own id> }`.
- **Impact:** Change any user's email. If password reset goes to the email on file (F2 is the separate issue), this leads to account takeover.
- **Fix:** Compare the owner to `req.params.id`, not the body:
  ```js
  const targetId = Number(req.params.id);
  if (req.user.role !== 'admin' && req.user.id !== targetId) return res.status(403)...
  ```
  Ignore `req.body.id` entirely.
- **Regression test:** "email change cannot target another user by spoofing body id".

### F5. Client can set `role` at registration (High)

- **Location:** `src/routes/auth.js:10` (destructuring `role` from the body) and line 18 (`role: role || 'user'`).
- **Conditions:** Registration is open. Nothing else is required.
- **Impact:** Anyone can register directly as `admin`. If any route trusts `role` for authorization, this is a full privilege escalation without touching F1.
- **Fix:** Drop `role` from the destructuring. Always set `role: 'user'`. Assign admin only through a separate, admin-only path or a database change.
- **Regression test:** "registration ignores a client-supplied role".

### F6. Non-string password can crash the process (High, DoS; probable)

- **Location:** `src/routes/auth.js:29` (`await bcrypt.compare(password, ...)`). The handler is `async` and nothing checks that `password` is a string.
- **Conditions:** Unauthenticated `POST /auth/login` with `{"username":"alice","password":{}}` (or a number or array). A known username is needed only to reach the `compare` call.
- **Impact:** My reading of bcryptjs 2.x is that `compare` rejects when its arguments are not strings. Express 4 does not catch rejections from async handlers. On Node 15+ with the default `--unhandled-rejections=throw`, an unhandled rejection exits the process. That would be a one-request denial of service.
- **Status:** Probable. Not verified by running it.
- **Fix:**
  ```js
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'invalid input' });
  }
  ```
  Also wrap async handlers (try/catch, or `express-async-errors` after checking its version), and check whether the app registers any `unhandledRejection` handler.
- **Suggested test:** POST `/auth/login` with an object password; expect 400 and a live server. Run it in a separate process, since it may crash the test runner.

### F7. Tokens survive logout, password reset, and have no expiry (Medium)

- **Locations:**
  - Logout: `src/routes/auth.js:40-42` clears the cookie only.
  - Reset: `src/routes/auth.js:62` says tokens stay valid after the password changes.
  - Expiry: `src/routes/auth.js:33`, `jwt.sign` with no `expiresIn`.
- **Conditions:** A token must be obtained first, by theft, XSS, or a leaked log. The attacker then keeps access indefinitely.
- **Impact:** Stolen tokens remain valid after logout and after the victim changes the password. This is the main way a password change fails to lock out an attacker.
- **Fix:**
  - Add `expiresIn: '15m'` (or your chosen value) and a refresh flow if needed.
  - Add a `tokenVersion` (or `passwordChangedAt`) to the user. Include it in the token, and reject tokens whose version no longer matches. Increment on password change and on logout-all.
  - For logout, either revoke the token ID in a denylist, or rely on short expiry plus the version bump.
- **Regression tests:** "password reset invalidates previously issued tokens" and "logout revokes the token server-side".

### F8. Stack traces returned to clients (Low-Medium)

- **Location:** `src/app.js:13-16`. The error handler returns `err.stack` to every caller.
- **Conditions:** Any request that causes an error, including malformed JSON.
- **Impact:** Leaks file paths, library versions, and internal structure, which helps an attacker plan the other attacks.
- **Fix:** Return `{ error: 'internal error' }` in production. Log the stack server-side only.

---

## Concerns that need more evidence

### F9. Cookie has no `sameSite` or `secure` flag (Medium, needs evidence)

- **Location:** `src/routes/auth.js:35`, `res.cookie('token', token, { httpOnly: true })`.
- **Why it's not confirmed:** The JSON API limits CSRF. Cross-site `fetch` with a JSON body triggers a preflight, and `express.json()` will not parse a plain form POST. The risk is real if any route accepts form-encoded or `text/plain` bodies, or if the app has a GET route with side effects. I have not seen those in the sample.
- **Check:** Look for `express.urlencoded`, `text/plain` handling, and any state-changing GET. Recommend `sameSite: 'lax'` (or `'strict'`), `secure: true` in production, and CSRF tokens if cookies are used for auth on state-changing routes.

### F10. Hard-coded fallback JWT secret (High if reachable, needs evidence)

- **Location:** `src/middleware/auth.js:3`, `process.env.JWT_SECRET || 'dev-secret'`.
- **Why it's not confirmed:** It only matters if production runs without `JWT_SECRET` set. I cannot see the deployment.
- **Impact if reachable:** Anyone who reads the source can sign their own tokens. This still works after F1 is fixed.
- **Check:** Confirm that the app refuses to start without the secret in production. Remove the fallback (see F1 fix).

### F11. Account enumeration and no rate limiting (Low-Medium, needs evidence)

- **Locations:**
  - Registration returns 409 `username taken` (`src/routes/auth.js:14-16`).
  - Reset request returns 404 `no such user` (`src/routes/auth.js:47`).
  - Login returns the same 401 for both cases, which is good (`src/routes/auth.js:25-30`).
- **Why it's not confirmed:** Enumeration matters for targeted attacks. There is no rate limiting on `/login` or the reset routes in the sample. Whether a proxy or gateway limits them is outside the code I reviewed.
- **Fix:** Use a generic response for reset requests and registration where possible. Add per-IP and per-account rate limiting on login and reset (e.g. `express-rate-limit`, after checking its version and fit).

---

## Behaviour I checked and did not flag

- Login error messages are the same for unknown user and wrong password (`src/routes/auth.js:25`, `:30`).
- Passwords are stored with bcrypt, cost 10 (`src/db.js:13`).
- Reset tokens are cleared after use (`src/routes/auth.js:61`).
- `/users` routes apply `requireAuth` to the whole router (`src/routes/users.js:6`). Authentication is present there, but authorization is missing (F3, F4).

This is not a claim that the sample or your code is secure beyond what is listed above. Areas I did not review: session fixation (no server sessions in the sample), CORS, security headers, HTTPS, logging of credentials, and dependency vulnerabilities (no lockfile).

---

## Regression tests

File: `test/auth.test.js`. The file is intended to be run with `npm test`. **It has not been run.**

| Test | Tag | Expected today |
|------|-----|----------------|
| valid credentials return a token | baseline | pass |
| wrong password is rejected with 401 | baseline | pass |
| reset token works once | baseline | pass |
| token signed with a different secret is rejected | regression F1 | **fail** |
| unsigned alg=none token is rejected | regression F1 | **fail** |
| registration ignores a client-supplied role | regression F5 | **fail** |
| password reset request does not return the reset token | regression F2 | **fail** |
| password reset invalidates previously issued tokens | regression F7 | **fail** |
| logout revokes the token server-side | regression F7 | **fail** |
| profile responses never include password hash or reset token | regression F3 | **fail** |
| user cannot read another user profile | regression F3 | **fail** |
| email change cannot target another user by spoofing body id | regression F4 | **fail** |

Once fixed, the failing tests should pass, and the baseline tests must still pass.

**Suggested additional tests** (not in the file, because they may crash the runner):
- Login with an object or array password returns 400 and the server stays up (F6).
- Login with missing body returns 400, not 500 (F8).
- Reset request for an unknown user returns the same status and shape as for a known user (F11).
- Cookie set on login has `SameSite` and `Secure` in production mode (F9).
- Token expires after the configured lifetime (F7).

---

## Suggested fix order

1. F1 and F2: they give full account takeover without credentials.
2. F3, F4, F5: IDOR and mass assignment.
3. F6: crash on bad input; add type checks and error handling.
4. F7: token lifetime, revocation on reset and logout.
5. F8, F9, F10, F11: hardening, after confirming the deployment facts above.

After fixing, re-run the tests and check the changed routes against the other routes that use the same middleware.
