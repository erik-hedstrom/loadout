import { randomBytes } from 'node:crypto';
import type { TestEnv } from './env';

export interface TestAccount {
  email: string;
  password: string;
  runId: string;
}

/**
 * Creates a unique account for one run. The password is generated in memory and is
 * never written to logs, reports or files. The account is only valid in the test environment.
 */
export function createTestAccount(emailDomain: string): TestAccount {
  const runId = `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
  const email = `qa-auth-${runId}@${emailDomain}`;
  // Includes upper, lower, digit and symbol to satisfy common password policies.
  const password = `Pw-${randomBytes(12).toString('base64url')}!1a`;
  return { email, password, runId };
}

/**
 * Deletes the test account through a test-only endpoint when one is configured.
 * Without it, the isolated environment must reset its own data. Errors never include the email.
 */
export async function deleteTestAccount(env: TestEnv, email: string): Promise<void> {
  if (!env.accountCleanupUrl) return;

  const res = await fetch(`${env.accountCleanupUrl.replace(/\/+$/, '')}/${encodeURIComponent(email)}`, {
    method: 'DELETE',
    headers: env.accountCleanupToken ? { Authorization: `Bearer ${env.accountCleanupToken}` } : {},
  });
  // 404 means the account is already gone, which is a successful cleanup.
  if (!res.ok && res.status !== 404) {
    throw new Error(`Account cleanup returned HTTP ${res.status}`);
  }
}
