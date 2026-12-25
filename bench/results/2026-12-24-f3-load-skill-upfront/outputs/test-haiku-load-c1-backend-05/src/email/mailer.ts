/**
 * Mail port and an adapter for Resend (https://resend.com). The adapter sends an
 * Idempotency-Key header so that a retry of the same reminder is deduplicated by the
 * provider. Verify the header name and the dedupe window against your provider's
 * current docs before relying on it. If your provider does not support idempotency
 * keys, see the duplicate-risk notes in OPERATIONS.md.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  /** Stable per reminder, e.g. 'overdue-reminder:<invoiceId>'. Never changes across retries. */
  idempotencyKey: string;
}

export interface SendResult {
  messageId: string;
}

export interface Mailer {
  send(email: OutgoingEmail): Promise<SendResult>;
}

export class MailerError extends Error {
  constructor(
    message: string,
    /** true = transient (retry later); false = permanent (e.g. invalid address). */
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'MailerError';
  }
}

export interface ResendMailerOptions {
  apiKey: string;
  from: string;
  /** Must be well below the job's lease duration. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class ResendMailer implements Mailer {
  constructor(private readonly opts: ResendMailerOptions) {}

  async send(email: OutgoingEmail): Promise<SendResult> {
    const doFetch = this.opts.fetchImpl ?? fetch;

    let res: Response;
    try {
      res = await doFetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.opts.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': email.idempotencyKey,
        },
        body: JSON.stringify({
          from: this.opts.from,
          to: [email.to],
          subject: email.subject,
          text: email.text,
        }),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 20_000),
      });
    } catch (err) {
      // Timeout or network failure: the provider may or may not have accepted the email.
      // Treat as retryable; the idempotency key makes the retry safe if it was accepted.
      throw new MailerError(`network error: ${describe(err)}`, true);
    }

    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500;
      throw new MailerError(`resend responded ${res.status}`, retryable);
    }

    const body = (await res.json()) as { id?: string };
    if (!body.id) throw new MailerError('resend response had no message id', true);
    return { messageId: body.id };
  }
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
