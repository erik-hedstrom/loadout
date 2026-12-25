'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server');

async function startApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'groceries-http-'));
  const app = createApp({ dataFile: path.join(dir, 'list.json') });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const stop = () =>
    new Promise((resolve) => {
      if (app.server.closeAllConnections) app.server.closeAllConnections();
      app.server.close(resolve);
    });
  return { base, stop };
}

async function call(base, method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

test('one housemate adds an item and another sees it and checks it off', async () => {
  const { base, stop } = await startApp();
  try {
    // Sam adds from their phone.
    const added = await call(base, 'POST', '/api/items', {
      name: 'Oat milk',
      by: 'Sam',
      id: 'item-0001-aaaa',
    });
    assert.equal(added.status, 201);

    // Priya's phone polls and sees it.
    const seen = await call(base, 'GET', '/api/state');
    assert.equal(seen.data.items.length, 1);
    assert.equal(seen.data.items[0].name, 'Oat milk');
    assert.equal(seen.data.events[0].by, 'Sam');

    // Priya checks it off using the version she saw.
    const bought = await call(base, 'POST', `/api/items/${seen.data.items[0].id}/bought`, {
      bought: true,
      by: 'Priya',
      expectedVersion: seen.data.items[0].version,
    });
    assert.equal(bought.status, 200);

    // Sam's next poll shows the check-off and who did it.
    const after = await call(base, 'GET', '/api/state');
    assert.equal(after.data.items[0].bought, true);
    assert.equal(after.data.items[0].updatedBy, 'Priya');
    assert.deepEqual(
      after.data.events.map((e) => [e.by, e.action]),
      [
        ['Sam', 'added'],
        ['Priya', 'bought'],
      ]
    );
  } finally {
    await stop();
  }
});

test('two phones acting on the same old view: the second gets 409 and nothing is overwritten', async () => {
  const { base, stop } = await startApp();
  try {
    const added = await call(base, 'POST', '/api/items', { name: 'Eggs', by: 'Sam' });
    const id = added.data.item.id; // version 1

    // Sam ticks it off, then un-ticks it: version 3, not bought.
    await call(base, 'POST', `/api/items/${id}/bought`, { bought: true, by: 'Sam', expectedVersion: 1 });
    await call(base, 'POST', `/api/items/${id}/bought`, { bought: false, by: 'Sam', expectedVersion: 2 });

    // Priya's phone still shows version 1 and tries to tick it off.
    const stale = await call(base, 'POST', `/api/items/${id}/bought`, {
      bought: true,
      by: 'Priya',
      expectedVersion: 1,
    });
    assert.equal(stale.status, 409);
    assert.match(stale.data.error, /Sam just changed "Eggs"/);
    assert.equal(stale.data.item.version, 3);

    const state = await call(base, 'GET', '/api/state');
    assert.equal(state.data.items[0].bought, false);
    assert.equal(state.data.items[0].updatedBy, 'Sam');
  } finally {
    await stop();
  }
});

test('retried add does not create a duplicate over HTTP', async () => {
  const { base, stop } = await startApp();
  try {
    const body = { name: 'Bananas', by: 'Priya', id: 'item-retry-0001' };
    const first = await call(base, 'POST', '/api/items', body);
    const retry = await call(base, 'POST', '/api/items', body);
    assert.equal(first.status, 201);
    assert.equal(retry.status, 200);
    const state = await call(base, 'GET', '/api/state');
    assert.equal(state.data.items.length, 1);
  } finally {
    await stop();
  }
});

test('bad requests return clear errors', async () => {
  const { base, stop } = await startApp();
  try {
    const noName = await call(base, 'POST', '/api/items', { by: 'Sam' });
    assert.equal(noName.status, 400);
    assert.match(noName.data.error, /Item name is required/);

    const missing = await call(base, 'POST', '/api/items/nope-nope-nope/bought', {
      bought: true,
      by: 'Sam',
      expectedVersion: 1,
    });
    assert.equal(missing.status, 404);

    const unknownRoute = await call(base, 'POST', '/api/unknown', {});
    assert.equal(unknownRoute.status, 404);
  } finally {
    await stop();
  }
});

test('the phone page and script are served', async () => {
  const { base, stop } = await startApp();
  try {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /name="viewport"/);
    assert.match(html, /<script src="app.js">/);

    const script = await fetch(`${base}/app.js`);
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /javascript/);

    const missing = await fetch(`${base}/nope.js`);
    assert.equal(missing.status, 404);
  } finally {
    await stop();
  }
});
