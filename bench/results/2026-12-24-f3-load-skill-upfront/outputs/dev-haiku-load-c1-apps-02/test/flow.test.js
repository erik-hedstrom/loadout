'use strict';

// End-to-end check over real HTTP: two housemates, one shared list.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('../server');
const { ListStore } = require('../lib/store');

async function startServer() {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'grocery-flow-'));
  const store = await new ListStore(path.join(dir, 'list.json')).load();
  const server = createServer(store);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    dataFile: path.join(dir, 'list.json'),
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}

async function call(base, method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

test('the home page and scripts are served', async () => {
  const srv = await startServer();
  try {
    const page = await fetch(srv.base + '/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Groceries/);

    const js = await fetch(srv.base + '/app.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
  } finally {
    await srv.close();
  }
});

test('two housemates share one list: add, see it, check off, and conflict handling', async () => {
  const srv = await startServer();
  try {
    // Maya adds an item from her phone.
    const add = await call(srv.base, 'POST', '/api/items', { actor: 'Maya', text: 'Oat milk' });
    assert.equal(add.status, 201);
    const id = add.data.item.id;

    // Sam's phone sees it on its next poll.
    const samView = await call(srv.base, 'GET', '/api/state');
    assert.equal(samView.status, 200);
    assert.equal(samView.data.items[0].text, 'Oat milk');
    assert.equal(samView.data.history[0].by, 'Maya');
    assert.equal(samView.data.history[0].action, 'added');

    // Sam buys it, using the version he saw.
    const buy = await call(srv.base, 'POST', `/api/items/${id}/toggle`, {
      actor: 'Sam',
      expectedVersion: 1,
    });
    assert.equal(buy.status, 200);
    assert.equal(buy.data.item.bought, true);
    assert.equal(buy.data.item.boughtBy, 'Sam');

    // Maya's phone still shows the item as open (version 1) and taps it: conflict, no overwrite.
    const stale = await call(srv.base, 'POST', `/api/items/${id}/toggle`, {
      actor: 'Maya',
      expectedVersion: 1,
    });
    assert.equal(stale.status, 409);
    assert.match(stale.data.error, /changed by someone else/);
    assert.equal(stale.data.item.boughtBy, 'Sam');

    // After refresh, Maya sees Sam's change and the full readable history.
    const mayaView = await call(srv.base, 'GET', '/api/state');
    assert.equal(mayaView.data.items[0].bought, true);
    assert.deepEqual(
      mayaView.data.history.map((e) => `${e.by}:${e.action}`),
      ['Sam:bought', 'Maya:added'],
    );
  } finally {
    await srv.close();
  }
});

test('invalid requests get clear errors', async () => {
  const srv = await startServer();
  try {
    const noName = await call(srv.base, 'POST', '/api/items', { actor: '', text: 'Bread' });
    assert.equal(noName.status, 400);
    assert.match(noName.data.error, /Name must be/);

    const noText = await call(srv.base, 'POST', '/api/items', { actor: 'Sam', text: '  ' });
    assert.equal(noText.status, 400);

    const missing = await call(srv.base, 'POST', '/api/items/does-not-exist/toggle', {
      actor: 'Sam',
      expectedVersion: 1,
    });
    assert.equal(missing.status, 404);

    const unknown = await call(srv.base, 'GET', '/api/nope');
    assert.equal(unknown.status, 404);
  } finally {
    await srv.close();
  }
});
