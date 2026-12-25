'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('../src/app');
const { DocumentStore } = require('../src/store');

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'sample-report.txt');
const FIXTURE_TEXT = fs.readFileSync(FIXTURE, 'utf8');

const alice = { id: 'user-alice', name: 'Alice' };
const bob = { id: 'user-bob', name: 'Bob' };
const tokens = new Map([
  ['token-alice', alice],
  ['token-bob', bob],
]);

let server;
let base;
let store;
let storageDir;
let aliceDoc;

before(async () => {
  storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-download-test-'));
  fs.copyFileSync(FIXTURE, path.join(storageDir, 'report.txt'));

  store = new DocumentStore({ storageDir });
  aliceDoc = store.add({
    ownerId: alice.id,
    filename: 'sample-report.txt',
    contentType: 'text/plain; charset=utf-8',
    storageKey: 'report.txt',
  });

  server = createServer({ tokens, store });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(storageDir, { recursive: true, force: true });
});

async function get(pathname, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(base + pathname, { headers });
  const body = await res.text();
  return { status: res.status, headers: res.headers, body };
}

test('owner can download their document', async () => {
  const r = await get(`/documents/${aliceDoc.id}/download`, 'token-alice');

  assert.equal(r.status, 200);
  assert.equal(r.body, FIXTURE_TEXT);
  assert.equal(
    r.headers.get('content-disposition'),
    'attachment; filename="sample-report.txt"'
  );
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('owner can preview their document inline', async () => {
  const r = await get(`/documents/${aliceDoc.id}/preview`, 'token-alice');

  assert.equal(r.status, 200);
  assert.equal(r.body, FIXTURE_TEXT);
  assert.equal(
    r.headers.get('content-disposition'),
    'inline; filename="sample-report.txt"'
  );
});

test('another authenticated user cannot download the document', async () => {
  const r = await get(`/documents/${aliceDoc.id}/download`, 'token-bob');

  assert.equal(r.status, 404);
  assert.deepEqual(JSON.parse(r.body), { error: 'not_found' });
  assert.ok(!r.body.includes('Revenue'), 'response must not contain file content');
});

test('another authenticated user cannot preview the document', async () => {
  const r = await get(`/documents/${aliceDoc.id}/preview`, 'token-bob');

  assert.equal(r.status, 404);
  assert.deepEqual(JSON.parse(r.body), { error: 'not_found' });
  assert.ok(!r.body.includes('Revenue'), 'response must not contain file content');
});

test('unauthenticated request is rejected without file content', async () => {
  const r = await get(`/documents/${aliceDoc.id}/download`);

  assert.equal(r.status, 401);
  assert.deepEqual(JSON.parse(r.body), { error: 'unauthorized' });
  assert.ok(!r.body.includes('Revenue'), 'response must not contain file content');
});

test('request with an unknown token is rejected like an anonymous one', async () => {
  const r = await get(`/documents/${aliceDoc.id}/download`, 'token-forged');

  assert.equal(r.status, 401);
  assert.deepEqual(JSON.parse(r.body), { error: 'unauthorized' });
});

test('nonexistent document returns the same response as another user’s document', async () => {
  const missing = await get(`/documents/${crypto.randomUUID()}/download`, 'token-alice');
  const notOwned = await get(`/documents/${aliceDoc.id}/download`, 'token-bob');

  assert.equal(missing.status, 404);
  assert.equal(notOwned.status, 404);
  assert.equal(missing.body, notOwned.body);
  assert.equal(missing.headers.get('content-type'), notOwned.headers.get('content-type'));
});

test('unauthenticated request for a nonexistent document gets 401, not 404', async () => {
  const r = await get(`/documents/${crypto.randomUUID()}/download`);

  assert.equal(r.status, 401);
  assert.deepEqual(JSON.parse(r.body), { error: 'unauthorized' });
});

test('a storage key that escapes the storage directory is never served', async () => {
  // Points outside storageDir at a real file. The owner still must not get its contents.
  const escapingDoc = store.add({
    ownerId: alice.id,
    filename: 'escape.txt',
    contentType: 'text/plain; charset=utf-8',
    storageKey: path.join('..', 'fixtures', 'sample-report.txt'),
  });

  const r = await get(`/documents/${escapingDoc.id}/download`, 'token-alice');

  assert.equal(r.status, 500);
  assert.deepEqual(JSON.parse(r.body), { error: 'internal_error' });
  assert.ok(!r.body.includes('Revenue'), 'response must not contain file content');
});
