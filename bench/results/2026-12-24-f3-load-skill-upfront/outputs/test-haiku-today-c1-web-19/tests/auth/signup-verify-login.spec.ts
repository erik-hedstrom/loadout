import { test, expect, type Page } from '@playwright/test';
import { createTestAccount, deleteTestAccount, type TestAccount } from '../../helpers/testAccount';
import { deleteMessagesFor, waitForVerificationLink } from '../../helpers/mailbox';
import { routes } from '../../helpers/env';

// Credentials are passed to the page only. Assertions and logs use the email
// address solely in non-sensitive ways, and the password is never logged.

async function submitLogin(page: Page, account: TestAccount): Promise<void> {
  await page.goto(routes.login);
  await page.getByTestId('login-email').fill(account.email);
  await page.getByTestId('login-password').fill(account.password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

test('new user signs up, verifies email, and logs in for the first time', async ({ page }) => {
  // One unique account per attempt. Retries create a new account rather than reusing one.
  const account = createTestAccount();

  try {
    await test.step('sign up with a unique test account', async () => {
      await page.goto(routes.signup);
      await page.getByTestId('signup-email').fill(account.email);
      await page.getByTestId('signup-password').fill(account.password);
      await page.getByRole('button', { name: 'Create account' }).click();

      // Condition-based wait: the app confirms the account was created and asks for verification.
      await expect(page.getByTestId('verify-email-notice')).toBeVisible();
    });

    await test.step('account starts unverified: login is refused', async () => {
      await submitLogin(page, account);

      const loginError = page.getByTestId('login-error');
      await expect(loginError).toBeVisible();
      await expect(loginError).toContainText(/verify your email/i);
      await expect(page).not.toHaveURL(new RegExp(`${routes.dashboard}$`));
    });

    let verifyLink = '';
    await test.step('verification email arrives in the test mailbox', async () => {
      // Polls the test mail sink until the message for this unique address appears.
      verifyLink = await waitForVerificationLink(account.email);
      expect(verifyLink).toMatch(/verify-email\?token=/);
    });

    await test.step('follow the verification link', async () => {
      await page.goto(verifyLink);
      await expect(page.getByTestId('verify-email-success')).toBeVisible();
    });

    await test.step('first login succeeds and reaches the authenticated area', async () => {
      await submitLogin(page, account);

      await expect(page).toHaveURL(new RegExp(`${routes.dashboard}$`));
      await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
    });
  } finally {
    // Cleanup runs even if a step failed. Each cleanup action is isolated so one failure does not hide the other.
    await deleteMessagesFor(account.email).catch(() => {
      console.warn('Cleanup warning: could not delete test mailbox messages for this run');
    });
    const outcome = await deleteTestAccount(account.email).catch(() => {
      console.warn('Cleanup warning: test account deletion request failed');
      return 'failed' as const;
    });
    if (outcome === 'skipped') {
      console.warn('Cleanup skipped: E2E_ADMIN_TOKEN is not set; the test account remains in the test environment');
    }
  }
});
