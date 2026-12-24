# Signup → verification → first login (Playwright)

End-to-end test for the auth journey, run against an **isolated test environment** only.

Each run creates a unique account, `qa-auth-<runId>@<TEST_EMAIL_DOMAIN>`, and does the following:

1. Signs up and sees the confirmation state.
2. Checks the account is unverified: the verification email arrives, and login is refused.
3. Opens the verification link from the email and sees the success state.
4. Logs in, reaches the authenticated area, and confirms the session survives a reload.

## Commands

```bash
npm install
npx playwright install chromium

# Set the variables from .env.example in your shell first, then:
npm run test:auth

# Open the HTML report from the last run:
npm run test:report
```

## Required environment

| Variable | Required | Purpose |
|---|---|---|
| `TEST_ENV_ISOLATED` | yes | Must be `true`. The suite refuses to run otherwise. |
| `APP_BASE_URL` | yes | Isolated test deployment of the app. |
| `MAIL_API_URL` | yes | Mailpit-compatible sink API, e.g. `http://localhost:8025`. |
| `TEST_EMAIL_DOMAIN` | yes | Domain for generated addresses. The sink must accept it. |
| `ACCOUNT_CLEANUP_URL` | no | Test-only `DELETE {url}/{email}` endpoint. Without it, the environment must reset its own data. |
| `ACCOUNT_CLEANUP_TOKEN` | no | Bearer token for the cleanup endpoint. |

## Test email mechanism

Verification mail goes to a self-hosted [Mailpit](https://github.com/axllent/mailpit) sink in the test environment. The suite reads it through Mailpit's HTTP API, so no personal inbox is involved.

Local example:

```bash
docker run -d --name mailpit -p 8025:8025 -p 1025:1025 axllent/mailpit
```

Point the app's SMTP at `localhost:1025` (or the sink's host in the test environment). Set `TEST_EMAIL_DOMAIN` to a domain whose mail the sink accepts.

The suite uses these Mailpit endpoints: `GET /api/v1/search`, `GET /api/v1/message/{id}`, and `DELETE /api/v1/messages`. Any other sink needs equivalent endpoints, and the client in `tests/support/mailpit.ts` must be adapted to match.

## App contract

The suite locates elements by `data-testid` and must work without changes to copy or styling:

- `signup-email`, `signup-password`, `signup-submit`, `signup-confirmation`
- `login-email`, `login-password`, `login-submit`, `login-error` (its text must mention verification when the account is unverified)
- `verification-success`
- `authenticated-area`

Routes are `/signup` and `/login`. The verification email must link to the app's public base URL, with a path containing `verif`.

## Credentials and logs

- Passwords are generated per run in memory. They are never logged, written to files, or included in error messages.
- Mail API errors report only the method and path, without the query string, so addresses do not appear in them.
- Cleanup warnings omit the email and password.
- Traces are kept only for failing runs (`retain-on-failure`). Traces record typed input, so treat `playwright-report/` and `test-results/` as sensitive. They are git-ignored, and the accounts exist only in the test environment.

## Cleanup

`afterAll` deletes the run's mail from the sink and, if `ACCOUNT_CLEANUP_URL` is set, deletes the account. Cleanup failures print a warning but do not change the test result. Without the cleanup endpoint, accounts persist until the environment resets.

## Status

These files were written without the ability to execute anything, so **the suite has not been run**. See the run report for what is still needed.
