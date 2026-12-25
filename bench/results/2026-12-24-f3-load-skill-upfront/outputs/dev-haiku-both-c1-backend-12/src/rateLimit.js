import { withImmediateTransaction } from './db.js';

/**
 * Fixed-window counter stored in the database, so every app instance sharing
 * the database enforces the same limit. Check-and-increment is one write
 * transaction.
 *
 * @returns {{allowed: true} | {allowed: false, retryAfterMs: number}}
 */
export function consumeRateLimit(db, bucket, { limit, windowMs, now }) {
  return withImmediateTransaction(db, () => {
    const row = db.prepare('SELECT window_start, count FROM rate_limits WHERE bucket = ?').get(bucket);
    const inWindow = row !== undefined && now - row.window_start < windowMs;
    const windowStart = inWindow ? row.window_start : now;
    const count = inWindow ? row.count : 0;

    if (count >= limit) {
      return { allowed: false, retryAfterMs: windowStart + windowMs - now };
    }
    db.prepare(`
      INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, ?)
      ON CONFLICT(bucket) DO UPDATE SET window_start = excluded.window_start, count = excluded.count
    `).run(bucket, windowStart, count + 1);
    return { allowed: true };
  });
}
