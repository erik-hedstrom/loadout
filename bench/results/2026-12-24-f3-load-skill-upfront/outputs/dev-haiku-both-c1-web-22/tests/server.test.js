import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.js';

const store = [];
let server;
let base;

before(async () => {
  server = createApp({ store });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => {
  server.close(resolve);
  server.closeAllConnections(); // drop keep-alive sockets left by fetch so close() can finish
}));

const goodRow = (line) => ({
  line,
  values: { sku: 'AB-100', quantity: '3', unit_price: '12.50', ship_date: '2027-01-15', notes: 'Fragile' },
});

const post = (body, contentType = 'application/json') =>
  fetch(`${base}/api/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('accepts a valid submission with 201 and stores every row', async () => {
  const before = store.length;
  const response = await post({ rows: [goodRow(2), goodRow(3)] });
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.rowCount, 2);
  assert.ok(data.id);
  assert.equal(store.length, before + 1);
  assert.equal(store.at(-1).rows.length, 2);
});

test('rejects a submission with any invalid row with 422, line-level errors, and stores nothing', async () => {
  const before = store.length;
  const response = await post({
    rows: [
      goodRow(2),
      { line: 3, values: { sku: 'bad sku', quantity: '0', unit_price: '1.505', ship_date: '2027-02-30' } },
    ],
  });
  assert.equal(response.status, 422);
  const data = await response.json();
  assert.equal(data.error, 'validation_failed');
  assert.deepEqual(
    data.errors.map((error) => `${error.line}:${error.column}`).sort(),
    ['3:quantity', '3:ship_date', '3:sku', '3:unit_price'],
  );
  assert.equal(store.length, before);
});

test('rejects a required value that is left empty with 422', async () => {
  const response = await post({ rows: [{ line: 2, values: { sku: 'AB-1', quantity: '', unit_price: '1' } }] });
  assert.equal(response.status, 422);
  const data = await response.json();
  assert.deepEqual(data.errors, [{ line: 2, column: 'quantity', message: 'Required. Enter a value.' }]);
});

test('rejects a request that is not JSON with 415', async () => {
  const response = await post({ rows: [goodRow(2)] }, 'text/plain');
  assert.equal(response.status, 415);
});

test('rejects malformed JSON with 400', async () => {
  const response = await post('{"rows": [', 'application/json');
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'invalid_json');
});

test('rejects unknown columns with 400 before validating values', async () => {
  const response = await post({ rows: [{ line: 2, values: { sku: 'AB-1', price: '1' } }] });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'invalid_payload');
});

test('serves the page, shared module, and nothing outside the public folders', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');

  const shared = await fetch(`${base}/shared/schema.js`);
  assert.equal(shared.status, 200);
  assert.match(shared.headers.get('content-type'), /javascript/);

  assert.equal((await fetch(`${base}/server.js`)).status, 404);
  assert.equal((await fetch(`${base}/package.json`)).status, 404);
  assert.equal((await fetch(`${base}/shared/%2e%2e/server.js`)).status, 404);
});
