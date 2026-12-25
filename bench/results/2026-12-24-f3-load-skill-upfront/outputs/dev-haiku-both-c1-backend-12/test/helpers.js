import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db.js';
import { MemoryEmailSender } from '../src/email.js';
import { createResetService } from '../src/resetService.js';

export const ORIGIN = 'https://app.example.test';
export const OLD_PW = 'original passphrase 1';
export const NEW_PW = 'correct horse battery staple';
export const IP = '203.0.113.7';
export const MINUTE = 60_000;

/** Fresh file-backed database (needed for the multi-connection test), fixed clock, captured logs. */
export function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'pwreset-'));
  const dbPath = join(dir, 'app.sqlite');
  const db = openDatabase(dbPath);
  const sender = new MemoryEmailSender();
  const logs = [];
  const clock = { t: Date.parse('2026-12-24T12:00:00Z') };
  const service = createResetService({
    db,
    sender,
    appBaseUrl: ORIGIN,
    emailFrom: 'no-reply@example.test',
    now: () => clock.t,
    log: (event, fields = {}) => logs.push({ event, ...fields }),
  });
  return {
    dir,
    dbPath,
    db,
    sender,
    logs,
    clock,
    service,
    close() {
      db.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

/** Pulls the raw token out of the most recent reset email. */
export function tokenFrom(sender) {
  const match = sender.sent.at(-1).text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match) throw new Error('no reset link in last email');
  return match[1];
}
