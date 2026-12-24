// Email delivery. `transport` is any object with an async sendMail({ from, to, subject, text })
// method, which matches nodemailer's transport API, so you can pass your configured SMTP or
// provider transport directly.
export function createResetMailer({ transport, from }) {
  return {
    async sendPasswordReset({ to, resetUrl }) {
      await transport.sendMail({
        from,
        to,
        subject: 'Reset your password',
        text: [
          'We received a request to reset your password.',
          '',
          'Use this link to choose a new password. It expires in 30 minutes and works only once:',
          resetUrl,
          '',
          'If you did not request this, ignore this email. Your password will not change.',
        ].join('\n'),
      });
    },
  };
}
