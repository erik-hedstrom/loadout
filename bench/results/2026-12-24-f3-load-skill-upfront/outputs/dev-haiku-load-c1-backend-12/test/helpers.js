import { createMemoryStore } from '../src/store/memory.js';
import { createResetService } from '../src/resetService.js';
import { createResetMailer, createMemoryTransport } from '../src/mailer.js';
import { createLogger } from '../src/logger.js';
import { hashPassword } from '../src/passwords.js';

export const SECRET = 'test-secret-that-is-at-least-32-bytes-long-0123';
export const OLD_PW = 'correct horse battery staple';
export const NEW_PW = 'an-entirely-new-passphrase-2026';
export const TTL_MS = 30 * 60 * 1000;
export const IP = '203.0.113.5';

export async function setup({ limiters = {}, store = createMemoryStore() } = {}) {
  const clock = { t: new Date('2026-12-24T12:00:00.000Z') };
  const transport = createMemoryTransport();
  const logLines = [];
  const logger = createLogger((line) => logLines.push(line), () => new Date(clock.t));
  const config = {
    appOrigin: 'https://app.example.com',
    resetTokenSecret: SECRET,
    resetTokenTtlMs: TTL_MS,
  };
  const user = await store.addUser({ email: 'alice@example.com', passwordHash: await hashPassword(OLD_PW) });
  const service = createResetService({
    store,
    mailer: createResetMailer({ transport, from: 'no-reply@example.com' }),
    config,
    logger,
    limiters,
    now: () => new Date(clock.t),
  });
  const advance = (ms) => {
    clock.t = new Date(clock.t.getTime() + ms);
  };
  return { clock, advance, store, transport, logLines, service, user, config };
}

// Requests a reset, waits for background delivery, and returns the token from the email.
export async function requestToken(ctx, email = 'alice@example.com') {
  const before = ctx.transport.sent.length;
  await ctx.service.requestPasswordReset({ email, ip: IP });
  await ctx.service.drain();
  if (ctx.transport.sent.length === before) throw new Error('no email was sent');
  return tokenFromMessage(ctx.transport.sent.at(-1));
}

export function tokenFromMessage(message) {
  const link = message.text.match(/https?:\/\/\S+/)[0];
  return new URL(link).searchParams.get('token');
}
