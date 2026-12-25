'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { createSampleDb } = require('../src/data');

const CONTENT = 'private report contents';
let storageDir;
let server;
let baseUrl;
let opened;

before(async () => {
  storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'docs-'));
  await fs.writeFile(path.join(storageDir, 'a1.bin'), CONTENT);
  server = createApp({
    db: createSampleDb(),
    storageDir,
    openFile: (p) => {
      opened.push(p);
      return fs.open(p, 'r');
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  opened = [];
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(storageDir, { recursive: true, force: true });
});

async function get(url, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(baseUrl + url, { headers });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

const NOT_FOUND = JSON.stringify({ error: { code: 'not_found', message: 'Not found' } });
const UNAUTHORIZED = JSON.stringify({
  error: { code: 'unauthorized', message: 'Authentication required' },
});

function assertDenied(res, status, body) {
  assert.equal(res.status, status);
  assert.equal(res.body, body);
  assert.equal(res.headers.get('content-disposition'), null);
  assert.deepEqual(opened, [], 'storage must not be touched');
}

for (const action of ['download', 'preview']) {
  const url = `/api/documents/1/${action}`;

  test(`${action}: owner gets the file`, async () => {
    const res = await get(url, 'owner-token');
    assert.equal(res.status, 200);
    assert.equal(res.body, CONTENT);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  });

  test(`${action}: another authenticated user is refused`, async () => {
    assertDenied(await get(url, 'other-token'), 404, NOT_FOUND);
  });

  test(`${action}: unauthenticated requests are refused`, async () => {
    assertDenied(await get(url), 401, UNAUTHORIZED);
    assertDenied(await get(url, 'bogus-token'), 401, UNAUTHORIZED);
    assertDenied(await get(url, 'expired-token'), 401, UNAUTHORIZED);
  });

  test(`${action}: nonexistent document looks the same as a forbidden one`, async () => {
    for (const id of ['999', 'constructor', '__proto__']) {
      assertDenied(await get(`/api/documents/${id}/${action}`, 'owner-token'), 404, NOT_FOUND);
    }
  });

  test(`${action}: unauthenticated callers cannot probe which IDs exist`, async () => {
    assertDenied(await get(`/api/documents/999/${action}`), 401, UNAUTHORIZED);
  });

  test(`${action}: explicit share and admin access still work`, async () => {
    for (const token of ['shared-token', 'admin-token']) {
      const res = await get(url, token);
      assert.equal(res.status, 200);
      assert.equal(res.body, CONTENT);
    }
  });
}

test('raw storage path is not served to anyone', async () => {
  for (const token of [undefined, 'owner-token', 'admin-token']) {
    assertDenied(await get('/files/a1.bin', token), 404, NOT_FOUND);
  }
});

test('share link: a live link works without signing in', async () => {
  const res = await get('/api/share/link-live');
  assert.equal(res.status, 200);
  assert.equal(res.body, CONTENT);
});

test('share link: expired, revoked and unknown links are refused', async () => {
  for (const token of ['link-expired', 'link-revoked', 'nope']) {
    assertDenied(await get(`/api/share/${token}`), 404, NOT_FOUND);
  }
});
