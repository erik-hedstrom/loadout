import { RESET_TOKEN_TTL_MS } from './tokens.js';

/** In-memory sender for tests. Records messages instead of sending them. */
export class MemoryEmailSender {
  constructor() {
    this.sent = [];
  }

  async send(message) {
    this.sent.push(message);
  }
}

export function buildPasswordResetEmail({ from, to, resetUrl }) {
  const minutes = RESET_TOKEN_TTL_MS / 60_000;
  return {
    from,
    to,
    subject: 'Reset your password',
    text: [
      'We received a request to reset the password for your account.',
      '',
      `Reset your password here. The link expires in ${minutes} minutes and can be used once:`,
      resetUrl,
      '',
      "If you didn't ask for this, you can ignore this email. Your password will not change.",
    ].join('\n'),
  };
}

/**
 * NOT IMPLEMENTED. No email provider was found in the project, so this fails
 * closed at startup. Add an adapter with `async send({from, to, subject, text})`
 * for your provider (SMTP, SES, Postmark, Cloudflare Email Sending, etc.).
 */
export function createEmailSender(_config) {
  throw new Error(
    'No email provider configured. Implement an adapter in src/email.js with an async send({from, to, subject, text}) method.',
  );
}
