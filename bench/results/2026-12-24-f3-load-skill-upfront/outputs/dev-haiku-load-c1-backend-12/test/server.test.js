import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createResetHttpHandler } from '../src/server.js';
import { createLogger } from '../src/logger.js';
import { createFixedWindowLimiter } from '../src/rateLimit.js';
import { setup, requestToken, NEW_PW } from './helpers.js';

async function start(ctx) {
  const handler = createResetHttpHandler({ service: ctx.service, logger: createLogger(() => {}) });
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function post(base, path, body, raw = false) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw ? body : JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, json: await res.json() };
}

test('HTTP: known and unknown emails return identical status and body', async () => {
  const ctx = await setup();
  const srv = await start(ctx);
  try {
    const known = await post(srv.base, '/password-reset/request', { email: 'alice@example.com' });
    const unknown = await post(srv.base, '/password-reset/request', { email: 'nobody@example.com' });
    assert.equal(known.status, 202);
    assert.equal(unknown.status, 202);
    assert.deepEqual(known.json, unknown.json);
    assert.equal(known.headers.get('cache-control'), 'no-store');
  } finally {
    await srv.close();
  }
});

test('HTTP: full flow works, then the same link returns 400 generic error', async () => {
  const ctx = await setup();
  const srv = await start(ctx);
  try {
    await post(srv.base, '/password-reset/request', { email: 'alice@example.com' });
    await ctx.service.drain();
    const token = ctx.transport.sent.at(-1).text.match(/token=([A-Za-z0-9_-]+)/)[1];

    const ok = await post(srv.base, '/password-reset/complete', { token, password: NEW_PW });
    assert.equal(ok.status, 200);

    const reused = await post(srv.base, '/password-reset/complete', { token, password: NEW_PW });
    assert.equal(reused.status, 400);
    assert.deepEqual(reused.json, {
      error: 'invalid_or_expired_token',
      message: 'This reset link is invalid or has expired. Request a new one.',
    });
  } finally {
    await srv.close();
  }
});

test('HTTP: garbage token and expired token get the same 400 body', async () => {
  const ctx = await setup();
  const srv = await start(ctx);
  try {
    const garbage = await post(srv.base, '/password-reset/complete', { token: 'nope', password: NEW_PW });
    const token = await requestToken(ctx);
    ctx.advance(30 * 60 * 1000);
    const expired = await post(srv.base, '/password-reset/complete', { token, password: NEW_PW });
    assert.equal(garbage.status, 400);
    assert.deepEqual(garbage.json, expired.json);
  } finally {
    await srv.close();
  }
});

test('HTTP: weak password returns 422 with rule messages', async () => {
  const ctx = await setup();
  const srv = await start(ctx);
  try {
    const res = await post(srv.base, '/password-reset/complete', { token: 'x'.repeat(43), password: 'short' });
    assert.equal(res.status, 422);
    assert.equal(res.json.error, 'weak_password');
    assert.ok(res.json.details.length > 0);
  } finally {
    await srv.close();
  }
});

test('HTTP: malformed bodies, wrong method, and unknown paths are handled without leaking internals', async () => {
  const ctx = await setup();
  const srv = await start(ctx);
  try {
    const badJson = await post(srv.base, '/password-reset/request', '{not json', true);
    assert.equal(badJson.status, 400);

    const array = await post(srv.base, '/password-reset/request', '[]', true);
    assert.equal(array.status, 400);

    const get = await fetch(srv.base + '/password-reset/request');
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('allow'), 'POST');

    const missing = await post(srv.base, '/nope', {});
    assert.equal(missing.status, 404);
  } finally {
    await srv.close();
  }
});

test('HTTP: oversized body is rejected with 413', async () => {
  const ctx = await setup();
  const srv = await start(ctx);
  try {
    const big = JSON.stringify({ email: 'a'.repeat(20000) });
    const res = await post(srv.base, '/password-reset/request', big, true);
    assert.equal(res.status, 413);
  } finally {
    await srv.close();
  }
});

test('HTTP: IP rate limit returns 429 with Retry-After', async () => {
  const ctx = await setup({
    limiters: { requestByIp: createFixedWindowLimiter({ windowMs: 15 * 60 * 1000, max: 1 }) },
  });
  const srv = await start(ctx);
  try {
    const first = await post(srv.base, '/password-reset/request', { email: 'alice@example.com' });
    const second = await post(srv.base, '/password-reset/request', { email: 'alice@example.com' });
    assert.equal(first.status, 202);
    assert.equal(second.status, 429);
    assert.equal(second.headers.get('retry-after'), '900');
  } finally {
    await srv.close();
  }
});
