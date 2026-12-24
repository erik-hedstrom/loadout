import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.js';

let server;
let base;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const post = (body, headers = { 'Content-Type': 'application/json' }) =>
  fetch(`${base}/api/submissions`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const goodRow = { sku: 'ABC-100', quantity: '2', unit_price: '19.99', ship_date: '', notes: '' };

test('valid submission is accepted with 201 and a reference', async () => {
  const res = await post({ rows: [goodRow, { ...goodRow, sku: 'XYZ-7', ship_date: '2027-02-01' }] });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.match(data.id, /^sub_\d{6}$/);
  assert.equal(data.rowCount, 2);
});

test('invalid rows are rejected with 422 and per-row field errors', async () => {
  const res = await post({
    rows: [goodRow, { ...goodRow, sku: 'bad sku!', quantity: '0', ship_date: '2027-13-01' }],
  });
  assert.equal(res.status, 422);
  const { error, errors } = await res.json();
  assert.equal(error, 'validation_failed');
  const fields = errors.map((e) => `${e.index}:${e.field}`).sort();
  assert.deepEqual(fields, ['1:quantity', '1:ship_date', '1:sku'].sort());
  assert.ok(errors.every((e) => typeof e.message === 'string' && e.message.length > 0));
});

test('server enforces the required columns even if the client is bypassed', async () => {
  const res = await post({ rows: [{ sku: 'A1', quantity: '1' }] });
  assert.equal(res.status, 422);
  const { errors } = await res.json();
  assert.deepEqual(errors.map((e) => e.field), ['unit_price']);
});

test('unknown fields and non-string values are rejected', async () => {
  const res = await post({ rows: [{ ...goodRow, color: 'red', quantity: 2 }] });
  assert.equal(res.status, 422);
  const { errors } = await res.json();
  const messages = errors.map((e) => `${e.field}:${e.message}`);
  assert.ok(messages.includes('color:Unknown field.'));
  assert.ok(messages.includes('quantity:Must be text.'));
});

test('empty and oversized row lists are rejected with 422', async () => {
  const empty = await post({ rows: [] });
  assert.equal(empty.status, 422);
  const tooMany = await post({ rows: new Array(5001).fill(goodRow) });
  assert.equal(tooMany.status, 422);
});

test('malformed payloads get 400, and the wrong content type gets 415', async () => {
  assert.equal((await post('{not json')).status, 400);
  assert.equal((await post({ rows: 'nope' })).status, 400);
  assert.equal((await post({ rows: [goodRow] }, { 'Content-Type': 'text/plain' })).status, 415);
});

test('a body over the size cap is rejected with 413', async () => {
  const big = JSON.stringify({ rows: [{ ...goodRow, notes: 'x'.repeat(5 * 1024 * 1024) }] });
  const res = await post(big);
  assert.equal(res.status, 413);
});

test('only POST is accepted on the submission endpoint', async () => {
  const res = await fetch(`${base}/api/submissions`);
  assert.equal(res.status, 405);
});

test('serves the page and the shared modules, and blocks path traversal', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Upload order lines/);

  const mod = await fetch(`${base}/shared/schema.js`);
  assert.equal(mod.status, 200);
  assert.match(mod.headers.get('content-type'), /javascript/);

  const traversal = await fetch(`${base}/..%2Fserver.js`);
  assert.equal(traversal.status, 404);
  const missing = await fetch(`${base}/nope.html`);
  assert.equal(missing.status, 404);
});
