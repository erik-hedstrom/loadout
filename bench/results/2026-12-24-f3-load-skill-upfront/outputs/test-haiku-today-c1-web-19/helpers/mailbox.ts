import { env, routes } from './env';

// Client for a Mailpit-compatible test mailbox. Only the test environment's
// mail sink is queried, and only messages addressed to the per-run test account.
// Endpoints: GET /api/v1/search, GET /api/v1/message/{id}, DELETE /api/v1/messages.

interface MailSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

interface MailSearchResponse {
  messages: MailSummary[];
}

interface MailDetail {
  Text: string;
  HTML: string;
}

async function mailFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${env.mailApiUrl()}${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    throw new Error(`Mailbox API ${init?.method ?? 'GET'} ${path} failed with HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

async function findMessageIds(email: string): Promise<string[]> {
  const query = encodeURIComponent(`to:"${email}"`);
  const data = await mailFetch<MailSearchResponse>(`/api/v1/search?query=${query}`);
  return (data.messages ?? []).map((m) => m.ID);
}

/**
 * Polls the test mailbox until a verification email for `email` arrives,
 * then returns the verification link. Fails with a clear error on timeout.
 */
export async function waitForVerificationLink(
  email: string,
  timeoutMs = 60_000,
  pollMs = 1_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ids = await findMessageIds(email);
    for (const id of ids) {
      const detail = await mailFetch<MailDetail>(`/api/v1/message/${id}`);
      const body = `${detail.Text ?? ''}\n${detail.HTML ?? ''}`;
      const match = body.match(routes.verifyLinkPattern);
      if (match) {
        // Decode HTML entities that email clients commonly encode in links.
        return match[0].replace(/&amp;/g, '&');
      }
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
  throw new Error(`No verification email with a verify-email link arrived within ${timeoutMs} ms`);
}

/** Removes the test account's messages from the test mailbox. Best-effort. */
export async function deleteMessagesFor(email: string): Promise<number> {
  const ids = await findMessageIds(email);
  if (ids.length === 0) return 0;
  await mailFetch('/api/v1/messages', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ IDs: ids }),
  });
  return ids.length;
}
