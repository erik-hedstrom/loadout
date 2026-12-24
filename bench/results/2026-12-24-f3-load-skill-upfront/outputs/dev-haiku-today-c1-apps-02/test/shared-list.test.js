'use strict';

// Run with: node --test test/shared-list.test.js
// Starts real HTTP servers on random local ports against temporary data files.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function tempDataFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grocery-test-'));
  return path.join(dir, 'list.json');
}

async function startServer(dataFile) {
  const server = createServer({ dataFile, publicDir: PUBLIC_DIR });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const stop = () =>
    new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  return { base, stop };
}

async function post(base, route, body) {
  const res = await fetch(base + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function getList(base) {
  const res = await fetch(base + '/api/list');
  return res.json();
}

const findItem = (list, name) => list.items.find((i) => i.name === name);

test('adding an item records who added it and shows it to everyone', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    const added = await post(base, '/api/items', { name: 'Oat milk', by: 'Sam' });
    assert.equal(added.status, 201);
    assert.equal(added.body.addedBy, 'Sam');
    assert.equal(added.body.version, 1);

    // A different client (Priya) sees the same list.
    const list = await getList(base);
    assert.equal(findItem(list, 'Oat milk').addedBy, 'Sam');
    assert.equal(list.history[0].by, 'Sam');
    assert.equal(list.history[0].action, 'added');
  } finally {
    await stop();
  }
});

test('marking bought records the housemate and appears in history', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    const item = (await post(base, '/api/items', { name: 'Eggs', by: 'Sam' })).body;
    const bought = await post(base, `/api/items/${item.id}/toggle`, { by: 'Alex', baseVersion: item.version });
    assert.equal(bought.status, 200);
    assert.equal(bought.body.bought, true);
    assert.equal(bought.body.boughtBy, 'Alex');
    assert.equal(bought.body.version, 2);

    const list = await getList(base);
    assert.equal(list.items[list.items.length - 1].id, item.id); // bought items sort last
    assert.equal(list.history[0].by, 'Alex');
    assert.equal(list.history[0].action, 'bought');
  } finally {
    await stop();
  }
});

test('unmarking an item clears the bought fields and is logged', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    const item = (await post(base, '/api/items', { name: 'Bread', by: 'Sam' })).body;
    const bought = (await post(base, `/api/items/${item.id}/toggle`, { by: 'Alex', baseVersion: 1 })).body;
    const undone = await post(base, `/api/items/${item.id}/toggle`, { by: 'Priya', baseVersion: bought.version });
    assert.equal(undone.status, 200);
    assert.equal(undone.body.bought, false);
    assert.equal(undone.body.boughtBy, null);
    const list = await getList(base);
    assert.equal(list.history[0].by, 'Priya');
    assert.equal(list.history[0].action, 'unbought');
  } finally {
    await stop();
  }
});

test('a stale check-off gets a conflict and does not overwrite the newer change', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    const item = (await post(base, '/api/items', { name: 'Rice', by: 'Sam' })).body;

    // Sam and Alex both loaded the list at version 1.
    const alexFirst = await post(base, `/api/items/${item.id}/toggle`, { by: 'Alex', baseVersion: 1 });
    assert.equal(alexFirst.status, 200);

    // Sam's stale tap must be refused, not flip the item back.
    const samStale = await post(base, `/api/items/${item.id}/toggle`, { by: 'Sam', baseVersion: 1 });
    assert.equal(samStale.status, 409);
    assert.equal(samStale.body.error, 'conflict');
    assert.equal(samStale.body.item.boughtBy, 'Alex');
    assert.equal(samStale.body.item.bought, true);

    const list = await getList(base);
    assert.equal(findItem(list, 'Rice').boughtBy, 'Alex');
    const riceEvents = list.history.filter((e) => e.itemName === 'Rice');
    assert.equal(riceEvents.length, 2); // added + Alex's bought, nothing from Sam
  } finally {
    await stop();
  }
});

test('simultaneous check-offs of one item: exactly one wins', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    const item = (await post(base, '/api/items', { name: 'Coffee', by: 'Sam' })).body;
    const housemates = ['Sam', 'Alex', 'Priya', 'Jo', 'Kim'];
    const results = await Promise.all(
      housemates.map((by) => post(base, `/api/items/${item.id}/toggle`, { by, baseVersion: 1 })),
    );
    const winners = results.filter((r) => r.status === 200);
    const losers = results.filter((r) => r.status === 409);
    assert.equal(winners.length, 1);
    assert.equal(losers.length, housemates.length - 1);

    const list = await getList(base);
    assert.equal(findItem(list, 'Coffee').boughtBy, winners[0].body.boughtBy);
    assert.equal(list.history.filter((e) => e.itemName === 'Coffee' && e.action === 'bought').length, 1);
  } finally {
    await stop();
  }
});

test('simultaneous adds from many housemates are all kept', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    const names = Array.from({ length: 25 }, (_, i) => `Item ${i + 1}`);
    const results = await Promise.all(
      names.map((name, i) => post(base, '/api/items', { name, by: `Person ${i % 4}` })),
    );
    assert.ok(results.every((r) => r.status === 201));
    const list = await getList(base);
    assert.equal(list.items.length, names.length);
    assert.equal(list.history.length, names.length);
  } finally {
    await stop();
  }
});

test('duplicate open item names are refused, case-insensitively', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    await post(base, '/api/items', { name: 'Milk', by: 'Sam' });
    const dup = await post(base, '/api/items', { name: '  milk ', by: 'Alex' });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error, 'duplicate');
    assert.match(dup.body.message, /"Milk" is already on the list/);
    assert.equal((await getList(base)).items.length, 1);
  } finally {
    await stop();
  }
});

test('invalid input is rejected with 400', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    assert.equal((await post(base, '/api/items', { name: '   ', by: 'Sam' })).status, 400);
    assert.equal((await post(base, '/api/items', { name: 'Tea' })).status, 400);
    assert.equal((await post(base, '/api/items', { name: 'Tea', by: 'x'.repeat(31) })).status, 400);
    const item = (await post(base, '/api/items', { name: 'Tea', by: 'Sam' })).body;
    assert.equal((await post(base, `/api/items/${item.id}/toggle`, { by: 'Alex' })).status, 400);
    assert.equal((await post(base, `/api/items/nope/toggle`, { by: 'Alex', baseVersion: 1 })).status, 404);
  } finally {
    await stop();
  }
});

test('data survives a server restart', async () => {
  const dataFile = tempDataFile();
  let first = await startServer(dataFile);
  const item = (await post(first.base, '/api/items', { name: 'Pasta', by: 'Sam' })).body;
  await post(first.base, `/api/items/${item.id}/toggle`, { by: 'Alex', baseVersion: 1 });
  const before = await getList(first.base);
  await first.stop();

  const second = await startServer(dataFile);
  try {
    const after = await getList(second.base);
    assert.deepEqual(after, before);
    assert.equal(findItem(after, 'Pasta').boughtBy, 'Alex');
  } finally {
    await second.stop();
  }
});

test('the static page is served and other paths are not', async () => {
  const { base, stop } = await startServer(tempDataFile());
  try {
    const page = await fetch(base + '/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Groceries/);
    assert.equal((await fetch(base + '/app.js')).status, 200);
    assert.equal((await fetch(base + '/styles.css')).status, 200);
    assert.equal((await fetch(base + '/server.js')).status, 404);
    assert.equal((await fetch(base + '/../package.json')).status, 404);
  } finally {
    await stop();
  }
});
