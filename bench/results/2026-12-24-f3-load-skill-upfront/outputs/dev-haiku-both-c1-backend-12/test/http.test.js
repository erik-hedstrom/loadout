import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUser } from '../src/auth.js';
import { createAppServer } from '../src/server.js';
import { IP, OLD_PW, setup, tokenFrom } from './helpers.js';

test('HTTP: known and unknown emails get byte-identical responses; bad tokens get the generic 400', async () => {
  const h = setup();
  const server = createAppServer({ service: h.service });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, headers = { 'content-type': 'application/json' }) =>
    fetch(base + path, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  try {
    await createUser(h.db, 'ada@example.test', OLD_PW);

    const known = await post('/password-reset', { email: 'ada@example.test' });
    const unknown = await post('/password-reset', { email: 'nobody@example.test' });
    assert.equal(known.status, 202);
    assert.equal(unknown.status, 202);
    assert.equal(await known.text(), await unknown.text());
    await h.service.flush();
    assert.equal(h.sender.sent.length, 1);

    const token = tokenFrom(h.sender);
    const bad = await post('/password-reset/complete', { token: 'A'.repeat(43), password: 'a new long passphrase' });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error, 'invalid_or_expired_token');

    const good = await post('/password-reset/complete', { token, password: 'a new long passphrase' });
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(good.headers.get('cache-control'), 'no-store');

    const reused = await post('/password-reset/complete', { token, password: 'yet another passphrase' });
    assert.equal(reused.status, 400);

    assert.equal((await post('/password-reset', 'not json', { 'content-type': 'application/json' })).status, 400);
    assert.equal((await post('/password-reset', { email: 'x@example.test' }, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await post('/password-reset', { email: 'x'.repeat(5000) })).status, 413);
    assert.equal((await fetch(base + '/nope', { method: 'POST' })).status, 404);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    h.close();
  }
});
