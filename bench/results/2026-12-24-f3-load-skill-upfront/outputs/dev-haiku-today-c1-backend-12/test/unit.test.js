import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateToken, hashToken, isWellFormedToken } from '../src/tokens.js';
import { hashPassword, verifyPassword, validatePassword } from '../src/passwords.js';
import { loadConfig, buildResetUrl } from '../src/config.js';
import { createRateLimiter } from '../src/rate-limit.js';
import { createLogger } from '../src/logger.js';

describe('tokens', () => {
  it('generates 43-character URL-safe tokens that are unique across many samples', () => {
    const seen = new Set();
    for (let i = 0; i < 1000; i++) {
      const t = generateToken();
      assert.equal(t.length, 43);
      assert.ok(isWellFormedToken(t));
      seen.add(t);
    }
    assert.equal(seen.size, 1000);
  });

  it('hashes deterministically to 64 hex characters and never equals the token', () => {
    const t = generateToken();
    const h = hashToken(t);
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.equal(h, hashToken(t));
    assert.notEqual(h, t);
  });

  it('rejects malformed token values', () => {
    for (const v of ['', 'short', 'a'.repeat(44), 'a'.repeat(42) + '+', null, 123, undefined]) {
      assert.equal(isWellFormedToken(v), false, `should reject ${String(v)}`);
    }
  });
});

describe('passwords', () => {
  it('enforces length and email-match rules', () => {
    assert.deepEqual(validatePassword('short'), [
      'Password must be at least 12 characters.',
    ]);
    assert.deepEqual(validatePassword('a'.repeat(129)), ['Password must be at most 128 characters.']);
    assert.deepEqual(validatePassword('Alice@Example.com', { email: 'alice@example.com' }), [
      'Password must not match your email address.',
    ]);
    assert.deepEqual(validatePassword('correct horse battery'), []);
    assert.deepEqual(validatePassword(undefined), ['Password is required.']);
  });

  it('hashes with scrypt, never stores plaintext, and verifies only the right password', async () => {
    const stored = await hashPassword('correct horse battery');
    assert.match(stored, /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    assert.ok(!stored.includes('correct horse battery'));
    assert.equal(await verifyPassword('correct horse battery', stored), true);
    assert.equal(await verifyPassword('wrong horse battery', stored), false);
    assert.equal(await verifyPassword('anything', 'not-a-hash'), false);
  });
});

describe('config', () => {
  it('accepts https and strips a trailing slash', () => {
    const cfg = loadConfig({ APP_PUBLIC_URL: 'https://app.example.com/', MAIL_FROM: 'no-reply@example.com' });
    assert.equal(cfg.appBaseUrl, 'https://app.example.com');
    assert.equal(buildResetUrl(cfg.appBaseUrl, 'tok_en'), 'https://app.example.com/reset-password?token=tok_en');
  });

  it('allows http only for localhost', () => {
    assert.doesNotThrow(() =>
      loadConfig({ APP_PUBLIC_URL: 'http://localhost:3000', MAIL_FROM: 'a@b.co' }),
    );
    assert.throws(
      () => loadConfig({ APP_PUBLIC_URL: 'http://app.example.com', MAIL_FROM: 'a@b.co' }),
      /must use https/,
    );
  });

  it('rejects missing, invalid, or query-bearing URLs and a missing sender', () => {
    assert.throws(() => loadConfig({ MAIL_FROM: 'a@b.co' }), /APP_PUBLIC_URL is required/);
    assert.throws(() => loadConfig({ APP_PUBLIC_URL: 'not a url', MAIL_FROM: 'a@b.co' }), /not a valid URL/);
    assert.throws(
      () => loadConfig({ APP_PUBLIC_URL: 'https://app.example.com/?x=1', MAIL_FROM: 'a@b.co' }),
      /query, fragment/,
    );
    assert.throws(() => loadConfig({ APP_PUBLIC_URL: 'https://app.example.com' }), /MAIL_FROM is required/);
  });
});

describe('rate limiter', () => {
  it('allows max events per window and resets when the window ends', () => {
    let t = 0;
    const limiter = createRateLimiter({ max: 2, windowMs: 1000, now: () => t });
    assert.equal(limiter.consume('k'), true);
    assert.equal(limiter.consume('k'), true);
    assert.equal(limiter.consume('k'), false);
    assert.equal(limiter.consume('other'), true);
    t = 1000;
    assert.equal(limiter.consume('k'), true);
  });
});

describe('logger', () => {
  it('redacts fields whose names suggest secrets, emails, URLs, or IPs', () => {
    const lines = [];
    const log = createLogger({ log: (l) => lines.push(l) });
    log.info('evt', { userId: 7, token: 'abc', resetUrl: 'https://x', email: 'a@b.co', ip: '1.2.3.4' });
    const entry = JSON.parse(lines[0]);
    assert.equal(entry.event, 'evt');
    assert.equal(entry.userId, 7);
    assert.equal(entry.token, '[redacted]');
    assert.equal(entry.resetUrl, '[redacted]');
    assert.equal(entry.email, '[redacted]');
    assert.equal(entry.ip, '[redacted]');
  });
});
