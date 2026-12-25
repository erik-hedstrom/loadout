// Email delivery. The reset service calls sendPasswordReset(); the transport is swappable.

export const RESET_EMAIL_SUBJECT = 'Reset your password';

export function createResetMailer({ transport, from }) {
  return {
    async sendPasswordReset({ to, link, expiresMinutes }) {
      const text = [
        'Hello,',
        '',
        'We received a request to reset the password for your account.',
        `Use the link below to choose a new password. The link expires in ${expiresMinutes} minutes and can be used once.`,
        '',
        link,
        '',
        'If you did not request this, you can ignore this email. Your password will not change.',
      ].join('\n');
      await transport.send({ from, to, subject: RESET_EMAIL_SUBJECT, text });
    },
  };
}

// Test transport: records messages in memory.
export function createMemoryTransport() {
  const sent = [];
  return {
    sent,
    async send(message) {
      sent.push({ ...message });
    },
  };
}

// SMTP transport via nodemailer (listed in optionalDependencies). Settings come from env:
// SMTP_HOST, SMTP_PORT, SMTP_SECURE ("true"/"false"), SMTP_USER, SMTP_PASS.
export async function createSmtpTransport(env = process.env) {
  const { default: nodemailer } = await import('nodemailer');
  const transporter = nodemailer.createTransport({
    host: required(env, 'SMTP_HOST'),
    port: Number(env.SMTP_PORT ?? 587),
    secure: env.SMTP_SECURE === 'true',
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return {
    async send(message) {
      await transporter.sendMail(message);
    },
  };
}

function required(env, name) {
  if (!env[name]) throw new Error(`${name} is required`);
  return env[name];
}
