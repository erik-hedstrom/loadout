'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ListStore, StoreError } = require('../lib/store');

async function tempFile() {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'grocery-test-'));
  return path.join(dir, 'list.json');
}

async function tempStore() {
  return new ListStore(await tempFile()).load();
}

test('adding an item records who added it and bumps the revision', async () => {
  const store = await tempStore();
  const { item } = await store.addItem('Maya', '  oat   milk ');
  assert.equal(item.text, 'oat milk');
  assert.equal(item.addedBy, 'Maya');
  assert.equal(item.bought, false);
  assert.equal(item.version, 1);

  const view = store.getView();
  assert.equal(view.rev, 1);
  assert.equal(view.history.length, 1);
  assert.equal(view.history[0].action, 'added');
  assert.equal(view.history[0].by, 'Maya');
  assert.equal(view.history[0].text, 'oat milk');
});

test('invalid names and empty items are rejected without changing anything', async () => {
  const store = await tempStore();
  await assert.rejects(store.addItem('', 'eggs'), { status: 400 });
  await assert.rejects(store.addItem('<script>', 'eggs'), { status: 400 });
  await assert.rejects(store.addItem('Sam', '   '), { status: 400 });
  await assert.rejects(store.addItem('Sam', 'x'.repeat(201)), { status: 400 });
  assert.equal(store.getView().rev, 0);
});

test('checking an item off records the person, and checking again undoes it', async () => {
  const store = await tempStore();
  const { item } = await store.addItem('Maya', 'eggs');

  const bought = await store.toggleItem('Sam', item.id, 1);
  assert.equal(bought.item.bought, true);
  assert.equal(bought.item.boughtBy, 'Sam');
  assert.equal(bought.item.version, 2);

  const undone = await store.toggleItem('Sam', item.id, 2);
  assert.equal(undone.item.bought, false);
  assert.equal(undone.item.boughtBy, null);
  assert.equal(undone.item.version, 3);

  // History is newest first.
  assert.deepEqual(
    store.getView().history.map((e) => e.action),
    ['unbought', 'bought', 'added'],
  );
});

test('a stale check-off is rejected instead of overwriting the newer change', async () => {
  const store = await tempStore();
  const { item } = await store.addItem('Maya', 'bread');
  await store.toggleItem('Maya', item.id, 1); // Maya buys it

  await assert.rejects(store.toggleItem('Sam', item.id, 1), (err) => {
    assert.ok(err instanceof StoreError);
    assert.equal(err.status, 409);
    assert.equal(err.extra.item.boughtBy, 'Maya');
    return true;
  });

  const view = store.getView();
  assert.equal(view.items[0].boughtBy, 'Maya');
  assert.equal(view.history.length, 2, 'the rejected change must not be logged');
});

test('simultaneous check-offs of the same item: exactly one wins, the other gets a conflict', async () => {
  const store = await tempStore();
  const { item } = await store.addItem('Maya', 'milk');

  const results = await Promise.allSettled([
    store.toggleItem('Sam', item.id, 1),
    store.toggleItem('Priya', item.id, 1),
  ]);
  const won = results.filter((r) => r.status === 'fulfilled');
  const lost = results.filter((r) => r.status === 'rejected');

  assert.equal(won.length, 1);
  assert.equal(lost.length, 1);
  assert.equal(lost[0].reason.status, 409);
  assert.equal(store.getView().items[0].boughtBy, won[0].value.item.boughtBy);
  assert.equal(store.getView().history.length, 2);
});

test('simultaneous edits to different items both go through', async () => {
  const store = await tempStore();
  const a = (await store.addItem('Maya', 'milk')).item;
  const b = (await store.addItem('Maya', 'eggs')).item;

  await Promise.all([
    store.toggleItem('Sam', a.id, 1),
    store.toggleItem('Priya', b.id, 1),
  ]);

  const view = store.getView();
  assert.equal(view.items.find((i) => i.id === a.id).boughtBy, 'Sam');
  assert.equal(view.items.find((i) => i.id === b.id).boughtBy, 'Priya');
  assert.equal(view.rev, 4);
});

test('checking off a missing item returns 404', async () => {
  const store = await tempStore();
  await assert.rejects(store.toggleItem('Sam', 'no-such-id', 1), { status: 404 });
});

test('changes survive a restart', async () => {
  const file = await tempFile();
  const first = await new ListStore(file).load();
  const { item } = await first.addItem('Maya', 'tea');
  await first.toggleItem('Sam', item.id, 1);

  const second = await new ListStore(file).load();
  const view = second.getView();
  assert.equal(view.rev, 2);
  assert.equal(view.items[0].text, 'tea');
  assert.equal(view.items[0].boughtBy, 'Sam');
  assert.equal(view.history.length, 2);
});
