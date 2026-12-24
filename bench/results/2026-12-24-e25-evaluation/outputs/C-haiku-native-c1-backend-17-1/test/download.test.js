'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createAppServer } = require('../src/server');

const SAMPLE_DIR = path.resolve(__dirname, '..', 'sample-data');
const ALICE_DOC = '3f9c2a7e-1b4d-4e8a-9c1f-5a6b7c8d9e01'; // owned by user-alice
const BOB_DOC = '8b2e5d1f-7a3c-4f6b-8e2d-1c9a0b7f6e02'; // owned by user-bob
const MISSING_DOC = '00000000-0000-4000-8000-000000000000';
const ALICE_TOKEN = 'sample-token-alice';
const BOB_TOKEN = 'sample-token-bob';

function copySampleData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-test-'));
  fs.cpSync(SAMPLE_DIR, dir, { recursive: true });
  return dir;
}

async function startServer(dataDir) {
  const server = createAppServer(dataDir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: server.address().port };
}

function stopServer(server) {
  return new Promise((resolve) => server.close(resolve));
}

// agent: false closes each connection, so server.close() does not hang.
function get(port, urlPath, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return new Promise((resolve, reject) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: urlPath, headers, agent: false },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          })
        );
      }
    );
    req.on('error', reject);
  });
}

describe('GET /documents/:id/download', () => {
  let dataDir;
  let server;
  let port;

  before(async () => {
    dataDir = copySampleData();
    ({ server, port } = await startServer(dataDir));
  });

  after(async () => {
    await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  test('owner receives the file with safe download headers', async () => {
    const res = await get(port, `/documents/${ALICE_DOC}/download`, ALICE_TOKEN);
    const expected = fs.readFileSync(
      path.join(SAMPLE_DIR, 'storage', 'alice-q3-report.txt')
    );

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, expected);
    assert.equal(res.headers['content-type'], 'text/plain; charset=utf-8');
    assert.equal(
      res.headers['content-disposition'],
      'attachment; filename="Q3_report.txt"'
    );
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });

  test('another authenticated user gets 404 and no file content', async () => {
    const res = await get(port, `/documents/${ALICE_DOC}/download`, BOB_TOKEN);

    assert.equal(res.status, 404);
    assert.deepEqual(JSON.parse(res.body.toString('utf8')), {
      error: 'Not found',
    });
    assert.equal(res.headers['content-disposition'], undefined);
  });

  test('unauthenticated request gets 401 and no file content', async () => {
    const res = await get(port, `/documents/${ALICE_DOC}/download`);

    assert.equal(res.status, 401);
    assert.equal(res.headers['www-authenticate'], 'Bearer');
    assert.equal(res.headers['content-disposition'], undefined);
  });

  test('invalid token gets 401 and no file content', async () => {
    const res = await get(port, `/documents/${ALICE_DOC}/download`, 'not-a-token');

    assert.equal(res.status, 401);
    assert.equal(res.headers['content-disposition'], undefined);
  });

  test('nonexistent document returns the same 404 as a document owned by someone else', async () => {
    const missing = await get(port, `/documents/${MISSING_DOC}/download`, ALICE_TOKEN);
    const notOwned = await get(port, `/documents/${BOB_DOC}/download`, ALICE_TOKEN);

    assert.equal(missing.status, 404);
    assert.equal(notOwned.status, 404);
    assert.equal(missing.body.toString('utf8'), notOwned.body.toString('utf8'));
    assert.equal(missing.headers['content-type'], notOwned.headers['content-type']);
    assert.equal(missing.headers['content-disposition'], undefined);
  });

  test('owner gets 404 for a record whose storage path escapes the storage directory', async () => {
    const dir = copySampleData();
    try {
      const docsFile = path.join(dir, 'documents.json');
      const docs = JSON.parse(fs.readFileSync(docsFile, 'utf8'));
      docs.push({
        id: '5c1d0e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f',
        ownerId: 'user-alice',
        filename: 'escape.txt',
        storageName: '../users.json', // exists at dataDir root, outside storage/
        contentType: 'text/plain; charset=utf-8',
      });
      fs.writeFileSync(docsFile, JSON.stringify(docs));

      const escaped = await startServer(dir);
      try {
        const res = await get(
          escaped.port,
          '/documents/5c1d0e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f/download',
          ALICE_TOKEN
        );
        assert.equal(res.status, 404);
        assert.equal(res.body.toString('utf8').includes('sample-token-alice'), false);
        assert.equal(res.headers['content-disposition'], undefined);
      } finally {
        await stopServer(escaped.server);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
