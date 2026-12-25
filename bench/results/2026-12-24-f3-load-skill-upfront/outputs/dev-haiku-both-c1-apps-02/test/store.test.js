'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore } = require('../store');

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'groceries-store-'));
  return path.join(dir, 'list.json');
}

test('added items record who added them and when', () => {
  const store = createStore(tempFile());
  const { item, created } = store.addItem({ name: '  Oat   milk ', by: 'Sam' });
  assert.equal(created, true);
  assert.equal(item.name, 'Oat milk');
  assert.equal(item.addedBy, 'Sam');
  assert.equal(item.bought, false);
  assert.equal(item.version, 1);

  const state = store.getState();
  assert.equal(state.items.length, 1);
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].action, 'added');
  assert.equal(state.events[0].by, 'Sam');
  assert.ok(!Number.isNaN(Date.parse(state.events[0].at)));
});

test('retrying an add with the same client id does not duplicate the item', () => {
  const store = createStore(tempFile());
  const id = 'client-id-0001';
  const first = store.addItem({ name: 'Eggs', by: 'Priya', id });
  const retry = store.addItem({ name: 'Eggs', by: 'Priya', id });
  assert.equal(first.created, true);
  assert.equal(retry.created, false);
  assert.equal(store.getState().items.length, 1);
  assert.equal(store.getState().events.length, 1);
});

test('check-off with the current version succeeds and bumps the version', () => {
  const store = createStore(tempFile());
  const { item } = store.addItem({ name: 'Bread', by: 'Sam' });
  const result = store.setBought({ itemId: item.id, bought: true, by: 'Priya', expectedVersion: 1 });
  assert.equal(result.changed, true);
  assert.equal(result.item.bought, true);
  assert.equal(result.item.version, 2);
  assert.equal(result.item.updatedBy, 'Priya');

  const last = store.getState().events.at(-1);
  assert.equal(last.action, 'bought');
  assert.equal(last.by, 'Priya');
});

test('a stale check-off is rejected with 409 and does not overwrite a newer change', () => {
  const store = createStore(tempFile());
  const { item } = store.addItem({ name: 'Coffee', by: 'Sam' }); // v1
  store.setBought({ itemId: item.id, bought: true, by: 'Sam', expectedVersion: 1 }); // v2
  store.setBought({ itemId: item.id, bought: false, by: 'Sam', expectedVersion: 2 }); // v3

  // Priya still has the v1 view and tries to tick the item off.
  assert.throws(
    () => store.setBought({ itemId: item.id, bought: true, by: 'Priya', expectedVersion: 1 }),
    (err) => err.status === 409 && err.extra.item.version === 3 && err.extra.item.updatedBy === 'Sam'
  );
  const current = store.getState().items[0];
  assert.equal(current.bought, false);
  assert.equal(current.version, 3);
  assert.equal(current.updatedBy, 'Sam');
});

test('asking for the state an item already has is a harmless no-op', () => {
  const store = createStore(tempFile());
  const { item } = store.addItem({ name: 'Butter', by: 'Sam' });
  store.setBought({ itemId: item.id, bought: true, by: 'Sam', expectedVersion: 1 });
  const before = store.getState().events.length;

  const result = store.setBought({ itemId: item.id, bought: true, by: 'Priya', expectedVersion: 1 });
  assert.equal(result.changed, false);
  assert.equal(store.getState().events.length, before);
  assert.equal(store.getState().items[0].updatedBy, 'Sam');
});

test('unknown items return 404', () => {
  const store = createStore(tempFile());
  assert.throws(
    () => store.setBought({ itemId: 'does-not-exist', bought: true, by: 'Sam', expectedVersion: 1 }),
    (err) => err.status === 404
  );
});

test('invalid input is rejected with 400', () => {
  const store = createStore(tempFile());
  assert.throws(() => store.addItem({ name: '   ', by: 'Sam' }), (e) => e.status === 400);
  assert.throws(() => store.addItem({ name: 'Milk', by: '' }), (e) => e.status === 400);
  assert.throws(() => store.addItem({ name: 'x'.repeat(81), by: 'Sam' }), (e) => e.status === 400);
  assert.throws(() => store.addItem({ name: 'Milk', by: 'Sam', id: 'bad id!' }), (e) => e.status === 400);
  const { item } = store.addItem({ name: 'Milk', by: 'Sam' });
  assert.throws(
    () => store.setBought({ itemId: item.id, bought: 'yes', by: 'Sam', expectedVersion: 1 }),
    (e) => e.status === 400
  );
  assert.throws(
    () => store.setBought({ itemId: item.id, bought: true, by: 'Sam' }),
    (e) => e.status === 400
  );
  assert.equal(store.getState().items.length, 1);
});

test('items, history and versions survive a restart', () => {
  const file = tempFile();
  const first = createStore(file);
  const { item } = first.addItem({ name: 'Rice', by: 'Priya' });
  first.setBought({ itemId: item.id, bought: true, by: 'Sam', expectedVersion: 1 });

  const reopened = createStore(file);
  const state = reopened.getState();
  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].name, 'Rice');
  assert.equal(state.items[0].bought, true);
  assert.equal(state.items[0].version, 2);
  assert.deepEqual(state.events.map((e) => [e.by, e.action]), [
    ['Priya', 'added'],
    ['Sam', 'bought'],
  ]);
  assert.equal(state.rev, 2);
});
