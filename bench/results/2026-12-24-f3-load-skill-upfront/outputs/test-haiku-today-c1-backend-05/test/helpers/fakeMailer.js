import { MailError } from '../../src/mailer.js';

/**
 * Fake email provider.
 *
 * plan(msg, callNumberForThisKey) returns one of:
 *   'ok'                    accepted and delivered
 *   'fail-retryable'        rejected before delivery (timeout / 5xx)
 *   'fail-permanent'        rejected, will never succeed
 *   'delivered-then-fail'   delivered, but the response is lost (client sees an error)
 *
 * dedupe=true models a provider that honours idempotency keys: a repeat call with
 * a key it has already accepted returns the original message and sends nothing.
 * dedupe=false models a provider with no idempotency support.
 *
 * `attempts` records every call. `deliveries` records only real sends.
 */
export function createFakeMailer({ plan = () => 'ok', dedupe = true } = {}) {
  const attempts = [];
  const deliveries = [];
  const acceptedByKey = new Map();
  const callsByKey = new Map();
  let counter = 0;

  return {
    attempts,
    deliveries,
    async send(msg) {
      attempts.push(msg);
      const n = (callsByKey.get(msg.idempotencyKey) ?? 0) + 1;
      callsByKey.set(msg.idempotencyKey, n);
      const step = plan(msg, n);

      if (step === 'fail-retryable') throw new MailError('timeout', { retryable: true });
      if (step === 'fail-permanent') throw new MailError('address rejected', { retryable: false });

      if (dedupe && acceptedByKey.has(msg.idempotencyKey)) {
        return { messageId: acceptedByKey.get(msg.idempotencyKey) };
      }

      const messageId = `msg_${++counter}`;
      deliveries.push({ ...msg, messageId });
      acceptedByKey.set(msg.idempotencyKey, messageId);

      if (step === 'delivered-then-fail') throw new MailError('response lost', { retryable: true });
      return { messageId };
    },
  };
}
