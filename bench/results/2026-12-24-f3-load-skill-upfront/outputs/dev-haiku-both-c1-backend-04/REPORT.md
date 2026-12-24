# Login returns 401 after a correct password: trace and fix

## Read this first

- **No project code was provided.** The working folder was empty and this session has no shell, so I could not run anything. I built a small sample login app (`login-401-sample/`) with the same shape as the one you described: password check, session token, cookie, protected route. The bug is planted in the sample.
- **Nothing was executed.** The commands I expect to pass are listed below, but I have not seen them pass. Run `npm test` in `login-401-sample/` to confirm.
- The cause and fix apply to the sample. If your code does not have a seconds-versus-milliseconds comparison somewhere in its session check, this is not your bug. Send me the login handler, the auth middleware, and the session/token module and I will trace the real path.

## Every path that produces a 401

| # | Where | Condition | Request it comes from | Expected? |
|---|---|---|---|---|
| 1 | `src/app.js` `/login` | unknown email or wrong password | login request | Yes (intended) |
| 2 | `src/app.js` `/login` | token just issued fails `verifySessionToken` (reason `expired` in the bug) | **login request, after the password check passed** | **No. This is the bug.** |
| 3 | `src/app.js` `/me` | no cookie (`missing`) | subsequent request | Yes |
| 4 | `src/app.js` `/me` | malformed token (`malformed`) | subsequent request | Yes |
| 5 | `src/app.js` `/me` | HMAC mismatch (`bad_signature`) | subsequent request | Yes |
| 6 | `src/app.js` `/me` | `exp` passed (`expired`) | subsequent request | Only if the token really expired. In the bug, every token is "expired". |

Paths 1 and 3 to 5 are correct behavior. Path 2 is the reported symptom, and path 6 is the same bug as path 2 showing up on later requests.

## Trace

1. `verifyPassword` in `src/auth.js` returns `true`. The password check is not the problem.
2. The login handler calls `createSessionToken`, which sets `exp = nowSeconds + 3600`. `exp` is about `1.8e9` (seconds).
3. The handler then calls `verifySessionToken(token, secret)` as a sanity check. Its default clock is `Date.now()`, about `1.8e12` (milliseconds).
4. Before the fix, the check was `if (nowMs > claims.exp)`. About `1.8e12 > 1.8e9` is always true, so every token is rejected as `expired`.
5. The login handler sees `check.ok === false` and returns `401 session_not_established`. No cookie is set.
6. Any token that does reach `/me` (from another issuer or an older login) is rejected in the same way with `401 unauthenticated`, reason `expired`.

## Evidence

- **Code reading (high confidence):** `src/auth.js` before the fix compared a millisecond clock with a second-based `exp`. The arithmetic above is deterministic and does not depend on timing.
- **Expected repro output** (`npm run repro`), not yet observed:
  ```
  password check (direct): true
  POST /login -> 401 {"error":"session_not_established","reason":"expired"} set-cookie: false
  token length: <about 150> (value not printed)
  GET /me (valid-looking cookie) -> 401 {"error":"unauthenticated","reason":"expired"}
  verify at issue time: { ok: false, reason: 'expired' }
  ```
- The repro prints status and reason codes, token length, and the password-check result only. It does not print the password, the token, or the secret.

**Confidence:** about 95% that this mechanism explains the sample's 401. About 0% that it is your bug until your code shows the same comparison.

## Fix (root cause, one line)

`src/auth.js`, `verifySessionToken`: convert the clock to seconds before comparing with `exp`.

```diff
-  // BUG: exp is in seconds, but nowMs is in milliseconds. ...
-  if (nowMs > claims.exp) return { ok: false, reason: 'expired' };
+  // exp is in seconds, so convert the clock to seconds before comparing.
+  const nowSeconds = Math.floor(nowMs / 1000);
+  if (nowSeconds >= claims.exp) return { ok: false, reason: 'expired' };
```

The `>=` makes the boundary match JWT's convention: a token is expired at the moment `exp` is reached.

## Regression tests

`login-401-sample/test/login.test.js`, run with `npm test`.

Tests that **fail before the fix** (they reproduce the bug), 4 in total:
- correct password returns 200 and sets a cookie
- the login cookie is accepted by `/me`
- a freshly issued token verifies immediately
- token expiry boundary: the first assertion (valid one second before `exp`) fails on the buggy code

Guard tests that **pass before and after** (they stop the fix from over-correcting), 3 in total:
- wrong password returns 401 `invalid_credentials`
- a tampered payload is rejected as `bad_signature`
- a request with no cookie to `/me` returns 401 `missing`

The expiry boundary test also checks that a token is rejected at and after `exp`. Those two assertions pass before and after the fix, but the test as a whole fails before the fix.

I did not run the tests, so the fail-then-pass sequence has not been observed. It follows from reading the code.

## What I ran

- Nothing. Bash is not available in this session, and no other tool here can execute code.
- I checked the arithmetic by hand, including the boundary cases in the expiry test. I did not re-read the files after writing them.

## Commands to run

```
cd login-401-sample
npm test            # expect 7 tests: 4 fail before the fix and pass after it, 3 guards pass throughout
npm run repro       # expect the output shown above before the fix, and 200 with a cookie after it
```

## Unverified

- Whether the tests and repro behave as predicted. Not executed.
- Whether your real code has this bug. I need the code to check.
- Two follow-ups I did not change, to keep the fix minimal:
  1. The login handler returns **401** for an internal failure in its own sanity check. That is a server fault and should be **500**, so a broken session check does not look like a wrong password. Consider changing it once the real bug is gone.
  2. The 401 body includes the internal `reason`. That is useful for debugging but should not be sent to clients in production. Log it server-side instead.
