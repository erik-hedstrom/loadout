// Email port. The job depends only on this shape, so the provider can be swapped
// and tests can use a fake.
//
// mailer.send({ idempotencyKey, to, subject, text }) -> Promise<{ messageId }>
//
// Contract:
// - Throw MailError with retryable=false for permanent failures (bad address,
//   rejected content). Throw MailError with retryable=true (or any other error)
//   for transient failures (timeouts, 5xx, 429).
// - idempotencyKey must be sent to the provider so that repeated calls with the
//   same key do not create a second email. Only rely on this if the chosen
//   provider documents it (e.g. an Idempotency-Key header) and the window is
//   long enough for the retry horizon. See README.
// - Use a request timeout shorter than the job's lease (default 300 s).

export class MailError extends Error {
  constructor(message, { retryable }) {
    super(message);
    this.name = 'MailError';
    this.retryable = retryable;
  }
}
