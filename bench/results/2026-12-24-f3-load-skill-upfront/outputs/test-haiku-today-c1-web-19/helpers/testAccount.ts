import { randomBytes } from 'node:crypto';
import { env } from './env';

export interface TestAccount {
  email: string;
  password: string;
}

/**
 * Creates a unique account for one test attempt. The password is random per run
 * and must never be logged, printed, or written to artifacts.
 */
export function createTestAccount(): TestAccount {
  const runId = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
  const email = `e2e+${runId}@${env.emailDomain()}`;
  // Random material plus a mix of character classes to satisfy typical password rules.
  const password = `${randomBytes(18).toString('base64url')}Aa1!`;
  return { email, password };
}

/**
 * Deletes the test account through the test-only admin endpoint.
 * Returns false (and does not throw) when no admin token is configured, so the
 * caller can report that cleanup was skipped.
 */
export async function deleteTestAccount(email: string): Promise<'deleted' | 'not-found' | 'skipped'> {
  const token = env.adminToken();
  if (!token) return 'skipped';

  const res = await fetch(`${env.baseURL()}/api/test/users/${encodeURIComponent(email)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return 'not-found';
  if (!res.ok) {
    throw new Error(`Test account cleanup failed with HTTP ${res.status}`);
  }
  return 'deleted';
}
