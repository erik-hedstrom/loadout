# Auth E2E: signup, email verification, first login

Playwright Test suite (TypeScript) that covers:

1. Signup with a unique, per-run test account
2. The initial unverified state (login is refused)
3. Email verification via the link from the test mailbox
4. First explicit login and access to the authenticated area
5. Cleanup of the test account and its mail

## Run

```bash
npm install
npx playwright install chromium
# export the variables in .env.example first
npm run test:auth
```

Run a single spec with `npx playwright test tests/auth/signup-verify-login.spec.ts`.
HTML report: `npm run report` (written to `reports/html`).

## Required environment

| Variable | Required | Purpose |
|---|---|---|
| `E2E_BASE_URL` | yes | Isolated test environment for the auth app (never production) |
| `E2E_MAIL_API_URL` | yes | Mailpit-compatible HTTP API of the test environment's mail sink |
| `E2E_EMAIL_DOMAIN` | no (default `e2e.example.test`) | Domain for generated addresses; must deliver to the test mail sink |
| `E2E_ADMIN_TOKEN` | no | Bearer token for `DELETE /api/test/users/:email`. Without it, account cleanup is skipped and reported |

No personal inbox is used. Verification links are read from the test mail sink
by searching for messages addressed to the unique test address.

## Contract the app must satisfy

These were not present in the repo (it was empty), so they are assumptions. Adjust
`helpers/env.ts` and the spec if the real app differs.

- Routes: `/signup`, `/login`, `/dashboard`, and a verification link containing `verify-email?token=`.
- Test IDs: `signup-email`, `signup-password`, `verify-email-notice`, `login-email`,
  `login-password`, `login-error`, `verify-email-success`.
- Buttons by accessible name: "Create account", "Log in", "Log out".
- Dashboard has a level-1 heading named "Dashboard".
- Login for an unverified account returns an error containing "verify your email".
- Test mail sink exposes `GET /api/v1/search`, `GET /api/v1/message/{id}`, and
  `DELETE /api/v1/messages` (Mailpit API).
- Optional: `DELETE /api/test/users/:email` guarded by the admin token, available only in the test environment.

## Credentials and logging

- Each run generates a new email and password. Neither is printed or written to a file.
- Traces are off by default because they record typed values. Screenshots are captured only on failure.
- Cleanup warnings do not include addresses or passwords.

## Status

The suite has not been executed. The sandbox used to author it had no shell, and there is no
running application or test environment in the folder. The command above is the intended invocation.
