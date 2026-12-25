# Diagnosis: login returns 401 after a successful password check

## Scope and caveat

The folder was empty, so there was no real project to inspect. I built a small
sample login service (`server.js`, `auth.js`) that follows a common pattern:
scrypt password check, HMAC token, `Set-Cookie` session, and a cookie-based
guard on `/api/me`. The bug and the fix below apply to that sample. If your
real code differs, the same method applies, but the specific line numbers and
cause must be confirmed against your code.

**Bash was disabled in this session, so nothing was executed.** All findings
come from reading the code. See "Unverified" below.

## Every path that produces a 401

| # | Request | Where | Reason code | Cause |
|---|---------|-------|-------------|-------|
| L1 | `POST /login` | `server.js` password check | `invalid_credentials` | Wrong username or password. Expected. |
| L2 | `POST /login` | `server.js` session self-check after password passes | `session_invalid` (logs `reason: expired`) | **The reported symptom.** The freshly minted token fails `verifyToken`. |
| S1 | `GET /api/me` | `auth.js` `authenticateRequest` | `no_cookie` | Client did not send the `session` cookie. |
| S2 | `GET /api/me` | `auth.js` `verifyToken` | `bad_token` | Signature mismatch (for example, a different `SESSION_SECRET` across restarts or instances) or malformed token. |
| S3 | `GET /api/me` | `auth.js` `verifyToken` | `expired` | Same root cause as L2. Every token is rejected. |

So L2 comes from the login request itself, and S3 is the same bug showing up on
later requests.

## Evidence

- **Units mismatch.** `issueToken` writes `iat = floor(now()/1000)` and
  `exp = iat + 3600`, so `exp` is about `1.8e9` (seconds). The original
  `verifyToken` compared it with `now()` directly, which is about `1.8e12`
  (milliseconds). `exp < now()` is therefore always true, so every token is
  rejected as expired as soon as it is minted.
- **Why the login endpoint returns 401.** The password check succeeds, but the
  handler then runs `verifyToken` on the token it just created as a sanity check.
  That check returns `expired`, so the handler responds 401 `session_invalid`
  and never sets the cookie.
- **Why follow-up requests also fail.** Even without the self-check, any
  cookie issued by this code would be rejected by `/api/me` for the same reason.
- **Smallest reproduction (to run, not yet run):**
  ```
  SESSION_SECRET=dev-only node server.js
  curl -i -X POST localhost:3000/login -H "Content-Type: application/json" \
       -d "{\"username\":\"alice\",\"password\":\"sample-password-change-me\"}"
  ```
  Before the fix: `401 {"error":"session_invalid"}`, and the server logs
  `{"event":"login_session_invalid","reason":"expired"}`. After the fix: `200`
  with `Set-Cookie: session=...`.
- **Logs contain no secrets.** Diagnostics log event names and reason codes only.
  Passwords, hashes, and tokens are never logged.

## Root cause

`auth.js`, `verifyToken`: the expiry comparison mixed seconds (`exp`) with
milliseconds (`now()`).

## Fix

`auth.js`, `verifyToken`:

```diff
-    if (claims.exp < now()) return { ok: false, reason: 'expired' };
+    const nowSeconds = Math.floor(now() / 1000);
+    if (claims.exp <= nowSeconds) return { ok: false, reason: 'expired' };
```

This is the smallest change. It keeps the token format and cookie unchanged.

## Regression test

`auth.test.js` (run with `npm test`):

- `token issued at login verifies immediately`: fails before the fix, passes after.
- `token stays valid until exp and expires at exp`: pins the boundary.
- `login with correct password returns 200 and a cookie that unlocks /api/me`:
  end-to-end, covers L2 and S3. Fails before the fix with `session_invalid`.
- `login with wrong password returns 401 invalid_credentials`: guards L1.
- `tampered token is rejected as bad_token`: guards S2.
- `/api/me without a cookie returns 401`: guards S1.

## Confidence

- **High** that the bug in the sample is the units mismatch, because the code
  path is short and the arithmetic is unambiguous.
- **Not established** for your real service. I have not seen your code, so I
  cannot say whether it has this bug. Confirm with the log reason code (see below).

## Unverified

- Nothing was executed. Bash is disabled here, so `npm test` has not been run.
  The expected results above come from reading the code.
- Sample only: I have not tested the `Secure` cookie flag, `Domain`/`Path`
  mismatches, or HTTPS behavior, which are common causes of S1 in real apps.

## What to check in your real app

1. Find the code that verifies the token right after minting it. If that check
   fails, the login returns 401 even though the password is correct.
2. Log the reason code from the verifier. `expired` points to this bug.
   `bad_token` points to a secret mismatch. `no_cookie` points to the cookie
   not being stored or sent.
3. Look for any `exp`, `iat`, or `Date.now()` comparison that mixes seconds and
   milliseconds.

If you share the login handler, the token helper, and the guard middleware, I
can trace the real path and confirm which of these applies.
