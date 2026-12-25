/**
 * Minimal client for a Mailpit-compatible test mail sink. The sink receives all
 * mail from the isolated test environment, so the suite never touches a personal
 * inbox. Message bodies and links are returned to the test but never logged.
 */

export interface MailSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

interface MailSearchResponse {
  messages: MailSummary[] | null;
}

interface MailDetail {
  ID: string;
  Text: string;
  HTML: string;
}

export class MailSink {
  constructor(private readonly baseUrl: string) {}

  private async request<T>(method: string, path: string, body?: unknown): Promise<T | undefined> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    // Report only the path without its query string, so addresses stay out of errors.
    if (!res.ok) {
      throw new Error(`Mail API ${method} ${path.split('?')[0]} returned HTTP ${res.status}`);
    }
    const text = await res.text();
    return text ? (JSON.parse(text) as T) : undefined;
  }

  /** Lists messages addressed to the given address. */
  async messagesTo(address: string): Promise<MailSummary[]> {
    const query = encodeURIComponent(`to:"${address}"`);
    const data = await this.request<MailSearchResponse>('GET', `/api/v1/search?query=${query}`);
    return data?.messages ?? [];
  }

  async message(id: string): Promise<MailDetail> {
    const data = await this.request<MailDetail>('GET', `/api/v1/message/${encodeURIComponent(id)}`);
    if (!data) {
      throw new Error('Mail API returned an empty message body');
    }
    return data;
  }

  async deleteMessages(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.request('DELETE', '/api/v1/messages', { IDs: ids });
  }
}

/**
 * Polls until the probe returns a value other than undefined. Condition-based,
 * so it returns as soon as the mail arrives and fails with a clear timeout.
 */
export async function waitFor<T>(
  probe: () => Promise<T | undefined>,
  description: string,
  timeoutMs = 90_000,
  intervalMs = 1_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: string | undefined;

  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value !== undefined) return value;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  const suffix = lastError ? ` (last error: ${lastError})` : '';
  throw new Error(`Timed out after ${timeoutMs} ms waiting for ${description}${suffix}`);
}

export function waitForVerificationEmail(mail: MailSink, address: string): Promise<MailSummary> {
  return waitFor(async () => (await mail.messagesTo(address))[0], 'the verification email');
}

/**
 * Returns the verification link from the email. Only links on the app's own origin
 * whose path mentions "verif" are accepted, so tracking or footer links are ignored.
 */
export async function extractVerificationLink(
  mail: MailSink,
  messageId: string,
  appBaseUrl: string,
): Promise<URL> {
  const detail = await mail.message(messageId);
  const body = `${detail.HTML ?? ''}\n${detail.Text ?? ''}`.replace(/&amp;/g, '&');
  const appOrigin = new URL(appBaseUrl).origin;
  const candidates = body.match(/https?:\/\/[^\s"'<>()]+/g) ?? [];

  for (const candidate of candidates) {
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      continue;
    }
    if (url.origin === appOrigin && /verif/i.test(url.pathname)) {
      return url;
    }
  }

  throw new Error(
    `No verification link on ${appOrigin} found in the verification email. ` +
      'Check that the app sends links with its public base URL.',
  );
}
