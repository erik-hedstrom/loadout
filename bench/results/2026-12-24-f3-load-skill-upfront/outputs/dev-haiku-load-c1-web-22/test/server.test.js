import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server.js';
import { parseCsv } from '../shared/csv.js';
import { LIMITS, rowsToCsv, validateRecords, validateRow } from '../shared/schema.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sample = (name) => fs.readFile(path.join(HERE, '..', 'samples', name), 'utf8');

let server;
let base;
let dataDir;

before(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'csv-upload-test-'));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(dataDir, { recursive: true, force: true });
});

function submit(body, contentType = 'text/csv; charset=utf-8') {
  return fetch(`${base}/api/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });
}

async function savedFiles() {
  try {
    return await fs.readdir(dataDir);
  } catch {
    return [];
  }
}

test('a valid file is accepted and stored in canonical form', async () => {
  const countBefore = (await savedFiles()).length;
  const response = await submit(await sample('valid.csv'));
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.rowCount, 3);
  assert.match(data.id, /^[0-9a-f-]{36}$/);

  const files = await savedFiles();
  assert.equal(files.length, countBefore + 1);
  const stored = await fs.readFile(path.join(dataDir, `${data.id}.csv`), 'utf8');
  const { records } = parseCsv(stored);
  assert.deepEqual(records[1].fields, ['Smith, Jane', 'jane.smith@example.com', '12', '2026-01-15']);
  assert.deepEqual(records[3].fields, ['Lin "Lucy" Chen', 'lucy.chen@example.org', '250', '2026-03-01']);
});

test('invalid values are rejected with row and column detail; nothing is stored', async () => {
  const countBefore = (await savedFiles()).length;
  const response = await submit(await sample('invalid.csv'));
  assert.equal(response.status, 422);
  const data = await response.json();
  assert.equal(data.ok, false);
  assert.deepEqual(data.errors.fatal, []);
  assert.equal(data.errors.rows.length, 5);
  assert.ok(data.errors.rows.find((e) => e.row === 2 && e.column === 'email')?.message);
  assert.ok(data.errors.rows.some((e) => e.row === 3 && e.column === 'name'));
  assert.ok(data.errors.rows.some((e) => e.row === 4 && e.column === 'quantity'));
  assert.equal((await savedFiles()).length, countBefore);
});

test('a malformed file is rejected with the line number of the problem', async () => {
  const response = await submit(await sample('malformed.csv'));
  assert.equal(response.status, 422);
  const data = await response.json();
  assert.equal(data.errors.fatal[0].line, 3);
  assert.match(data.errors.fatal[0].message, /never closed/);
  assert.deepEqual(data.errors.rows, []);
});

test('ragged rows and missing columns are rejected', async () => {
  const ragged = await (await submit(await sample('ragged.csv'))).json();
  assert.equal(ragged.errors.fatal[0].line, 2);

  const missing = await (await submit(await sample('missing-column.csv'))).json();
  assert.match(missing.errors.fatal[0].message, /quantity/);
});

test('corrected rows are accepted: fix the invalid sample, serialise it, and submit', async () => {
  const { records, errors } = parseCsv(await sample('invalid.csv'));
  const result = validateRecords(records, errors);
  assert.ok(result.rows.some((row) => row.errors.some(Boolean)), 'precondition: sample has errors');

  // Simulate the customer's corrections in the browser, then revalidate.
  const [row2, row3, row4] = [result.rows[1], result.rows[2], result.rows[3]];
  row2.values = ['Tomasz Nowak', 'tomasz.nowak@example.com', '5', ''];
  row3.values = ['Omar Haddad', 'omar.haddad@example.com', '7', ''];
  row4.values = ['Mei Tanaka', 'mei.tanaka@example.jp', '900', '2026-06-01'];
  for (const row of result.rows) row.errors = validateRow(row.values);
  assert.ok(result.rows.every((row) => row.errors.every((e) => e === null)));

  const response = await submit(rowsToCsv(result.rows));
  assert.equal(response.status, 201);
  assert.equal((await response.json()).rowCount, 4);
});

test('a wrong content type is refused', async () => {
  const response = await submit(await sample('valid.csv'), 'text/plain');
  assert.equal(response.status, 415);
});

test('bytes that are not UTF-8 are refused', async () => {
  const response = await submit(Buffer.from([0x6e, 0x61, 0x6d, 0x65, 0x0a, 0xff, 0xfe]));
  assert.equal(response.status, 400);
});

// Sends raw bytes with node:http so the test controls Content-Length and
// chunking. Resolves with the status as soon as headers arrive, because the
// server may close the socket after answering 413.
function rawPost(chunks, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request(`${base}/api/submissions`, { method: 'POST', headers }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    for (const chunk of chunks) req.write(chunk);
    req.end();
  });
}

test('a body declared over the size limit is refused with 413', async () => {
  const size = LIMITS.maxFileBytes + 1;
  const status = await rawPost([Buffer.alloc(size, 0x61)], {
    'Content-Type': 'text/csv',
    'Content-Length': String(size),
  });
  assert.equal(status, 413);
});

test('a chunked body (no declared length) that exceeds the limit is refused with 413', async () => {
  const chunk = Buffer.alloc(1024 * 1024, 0x61);
  const chunks = Array.from({ length: 6 }, () => chunk);
  const status = await rawPost(chunks, { 'Content-Type': 'text/csv', 'Transfer-Encoding': 'chunked' });
  assert.equal(status, 413);
});

test('GET serves the page and the shared modules; other methods and traversal are refused', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);

  const module = await fetch(`${base}/shared/schema.js`);
  assert.equal(module.status, 200);
  assert.match(module.headers.get('content-type'), /javascript/);

  const traversal = await fetch(`${base}/shared/..%2F..%2Fserver.js`);
  assert.equal(traversal.status, 404);

  const other = await fetch(`${base}/api/submissions`);
  assert.equal(other.status, 405);
});
