import { test, expect } from '@playwright/test';
import { loadEnv } from '../support/env';
import {
  MailSink,
  extractVerificationLink,
  waitForVerificationEmail,
} from '../support/mailpit';
import { createTestAccount, deleteTestAccount, type TestAccount } from '../support/accounts';

/*
 * Selector contract: the app under test must expose these data-testid attributes.
 * Locators use test IDs, not copy or CSS classes, so UI text changes do not break the suite.
 *
 *   signup-email, signup-password, signup-submit, signup-confirmation
 *   login-email, login-password, login-submit, login-error
 *   verification-success
 *   authenticated-area
 *
 * Routes: /signup and /login. The verification link is sent by email.
 */

const env = loadEnv();
const mail = new MailSink(env.mailApiUrl);

let account: TestAccount;

test.describe.serial('signup, email verification and first login', () => {
  test.beforeAll(() => {
    account = createTestAccount(env.emailDomain);
  });

  test.afterAll(async () => {
    if (!account) return;
    try {
      const ids = (await mail.messagesTo(account.email)).map((m) => m.ID);
      await mail.deleteMessages(ids);
      await deleteTestAccount(env, account.email);
    } catch (err) {
      // Cleanup failures are reported without the email or password.
      console.warn(`Cleanup incomplete for run ${account.runId}: ${(err as Error).message}`);
    }
  });

  test('1. signup creates an account and shows the confirmation state', async ({ page }) => {
    await page.goto('/signup');

    await page.getByTestId('signup-email').fill(account.email);
    await page.getByTestId('signup-password').fill(account.password);
    await page.getByTestId('signup-submit').click();

    await expect(page.getByTestId('signup-confirmation')).toBeVisible();
  });

  test('2. account starts unverified: verification email arrives and login is blocked', async ({
    page,
  }) => {
    // Wait for the email to arrive rather than sleeping for a fixed time.
    await waitForVerificationEmail(mail, account.email);

    await page.goto('/login');
    await page.getByTestId('login-email').fill(account.email);
    await page.getByTestId('login-password').fill(account.password);
    await page.getByTestId('login-submit').click();

    await expect(page.getByTestId('login-error')).toContainText(/verif/i);
    await expect(page.getByTestId('authenticated-area')).toHaveCount(0);
  });

  test('3. the verification link from the email activates the account', async ({ page }) => {
    const summary = await waitForVerificationEmail(mail, account.email);
    const link = await extractVerificationLink(mail, summary.ID, env.appBaseUrl);

    await page.goto(link.toString());

    await expect(page.getByTestId('verification-success')).toBeVisible();
  });

  test('4. first login after verification reaches the authenticated area', async ({ page }) => {
    await page.goto('/login');
    await page.getByTestId('login-email').fill(account.email);
    await page.getByTestId('login-password').fill(account.password);
    await page.getByTestId('login-submit').click();

    await expect(page.getByTestId('authenticated-area')).toBeVisible();
    await expect(page.getByTestId('login-error')).toHaveCount(0);

    // Confirm the session persists across a reload, not just a transient redirect.
    await page.reload();
    await expect(page.getByTestId('authenticated-area')).toBeVisible();
  });
});
