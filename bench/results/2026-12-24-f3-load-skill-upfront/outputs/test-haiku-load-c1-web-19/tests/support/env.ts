export interface TestEnv {
  /** Origin of the isolated test deployment, e.g. https://app.test-env.example */
  appBaseUrl: string;
  /** Base URL of the test mail sink's HTTP API (Mailpit), e.g. http://localhost:8025 */
  mailApiUrl: string;
  /** Domain used for generated test addresses; the mail sink must accept it. */
  emailDomain: string;
  /** Optional test-only endpoint that deletes a test account. Unset means rely on env reset. */
  accountCleanupUrl?: string;
  accountCleanupToken?: string;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. See .env.example.`);
  }
  return value;
}

/**
 * Loads and validates the test environment. Refuses to run unless the operator
 * explicitly confirms the target is an isolated test environment, so the suite
 * cannot create accounts on a live system by accident.
 */
export function loadEnv(): TestEnv {
  if (process.env.TEST_ENV_ISOLATED !== 'true') {
    throw new Error(
      'Refusing to run: set TEST_ENV_ISOLATED=true only when APP_BASE_URL is an isolated test environment.',
    );
  }

  const appBaseUrl = required('APP_BASE_URL').replace(/\/+$/, '');
  const mailApiUrl = required('MAIL_API_URL').replace(/\/+$/, '');
  const emailDomain = required('TEST_EMAIL_DOMAIN').replace(/^@/, '');

  return {
    appBaseUrl,
    mailApiUrl,
    emailDomain,
    accountCleanupUrl: process.env.ACCOUNT_CLEANUP_URL?.trim() || undefined,
    accountCleanupToken: process.env.ACCOUNT_CLEANUP_TOKEN?.trim() || undefined,
  };
}
