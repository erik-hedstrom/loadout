import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCsv } from '../shared/import.js';
import { LIMITS } from '../shared/schema.js';
import {
  applyEdit,
  applyServerErrors,
  canSubmit,
  removeRow,
  summarize,
  toPayload,
} from '../shared/rows.js';

const fs = await import('node:fs/promises');
const path = await import('node:path');
const { fileURLToPath } = await import('node:url');
const SAMPLES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'samples');
const sample = (name) => fs.readFile(path.join(SAMPLES, name), 'utf8');

test('valid sample: every row passes and quoted values are unescaped', async () => {
  const result = analyzeCsv(await sample('valid.csv'));
  assert.equal(result.ok, true);
  assert.equal(result.rows.length, 3);
  assert.equal(canSubmit(result.rows), true);
  assert.equal(result.rows[0].values.notes, 'Fragile, handle with care');
  assert.equal(result.rows[2].values.notes, 'Gift wrap "yes"');
});

test('errors sample: field errors are reported per row and the file still loads', async () => {
  const result = analyzeCsv(await sample('errors.csv'));
  assert.equal(result.ok, true);
  // Rows: [ABC-100 (valid), bad sku!, missing sku (multi-line note), DEF-9, GHI-3 (valid)]
  const [, bad, missingSku, decimals, good] = result.rows;

  assert.ok(bad.clientErrors.sku, 'sku pattern');
  assert.ok(bad.clientErrors.quantity, 'quantity minimum');
  assert.ok(bad.clientErrors.unit_price, 'unit price format');
  assert.ok(bad.clientErrors.ship_date, 'impossible date');

  assert.equal(missingSku.clientErrors.sku, 'Required.');
  assert.ok(missingSku.clientErrors.ship_date, 'slash date format');
  assert.equal(missingSku.values.notes, 'Multi-line\nnote');
  assert.equal(missingSku.line, 4, 'record after the file line 3 starts at line 4');
  assert.equal(decimals.line, 6, 'the record after an embedded newline reports its real file line');

  assert.ok(decimals.clientErrors.quantity, 'fractional quantity');
  assert.ok(decimals.clientErrors.unit_price, 'three decimals');

  assert.equal(isValid(good), true);
  assert.equal(canSubmit(result.rows), false);
  assert.deepEqual(summarize(result.rows), { total: 5, valid: 2, invalid: 3 });
});

function isValid(row) {
  return Object.keys(row.clientErrors).length === 0 && !row.structuralError;
}

test('missing required column blocks the file with a clear message', async () => {
  const result = analyzeCsv(await sample('missing-column.csv'));
  assert.equal(result.ok, false);
  assert.deepEqual(result.fileErrors, ['Missing required column(s): unit_price.']);
  assert.deepEqual(result.rows, []);
});

test('malformed CSV blocks the file and names the line', async () => {
  const result = analyzeCsv(await sample('malformed.csv'));
  assert.equal(result.ok, false);
  assert.equal(result.fileErrors.length, 1);
  assert.match(result.fileErrors[0], /not valid CSV: Quoted field is never closed \(line 3\)/);
});

test('ragged row is kept with a structural error that blocks submission', async () => {
  const result = analyzeCsv(await sample('ragged.csv'));
  assert.equal(result.ok, true);
  assert.match(result.rows[1].structuralError, /Expected 3 fields but found 5/);
  assert.match(result.rows[2].structuralError, /found 2/);
  assert.equal(canSubmit(result.rows), false);
});

test('unknown columns are ignored with a warning, not an error', () => {
  const result = analyzeCsv('sku,quantity,unit_price,color\nA1,1,1,red\n');
  assert.equal(result.ok, true);
  assert.deepEqual(result.warnings, ['Ignored unknown column(s): color.']);
});

test('duplicate headers block the file', () => {
  const result = analyzeCsv('sku,SKU,quantity,unit_price\nA1,A1,1,1\n');
  assert.equal(result.ok, false);
  assert.match(result.fileErrors[0], /Duplicate column names: sku/);
});

test('header only and empty files are rejected', () => {
  assert.match(analyzeCsv('sku,quantity,unit_price\n').fileErrors[0], /no data rows/);
  assert.match(analyzeCsv('').fileErrors[0], /empty/);
});

test('row limit is enforced at the contract maximum', () => {
  const header = 'sku,quantity,unit_price\n';
  const body = 'A1,1,1\n'.repeat(LIMITS.maxRows + 1);
  const result = analyzeCsv(header + body);
  assert.equal(result.ok, false);
  assert.match(result.fileErrors[0], /limit is 5000/);
  assert.equal(analyzeCsv(header + 'A1,1,1\n'.repeat(LIMITS.maxRows)).ok, true);
});

test('editing one row revalidates only that row and keeps ids stable', () => {
  const { rows } = analyzeCsv('sku,quantity,unit_price\nbad!,1,1\nA1,1,1\n');
  const fixed = applyEdit(rows, 1, 'sku', 'GOOD-1');
  assert.equal(fixed[0].id, 1);
  assert.deepEqual(fixed[0].clientErrors, {});
  assert.equal(fixed[1], rows[1], 'untouched row is the same object');
  assert.equal(canSubmit(fixed), true);
});

test('an edit that is still invalid keeps the row blocked', () => {
  const { rows } = analyzeCsv('sku,quantity,unit_price\nA1,0,1\n');
  const edited = applyEdit(rows, 1, 'quantity', '0');
  assert.ok(edited[0].clientErrors.quantity);
  assert.equal(canSubmit(edited), false);
});

test('removing a row unblocks submission when it was the only invalid row', () => {
  const { rows } = analyzeCsv('sku,quantity,unit_price\nA1,1,1\nbad!,1,1\n');
  assert.equal(canSubmit(rows), false);
  const remaining = removeRow(rows, 2);
  assert.equal(canSubmit(remaining), true);
  assert.deepEqual(remaining.map((r) => r.id), [1]);
});

test('toPayload refuses to build a body while any row is invalid', () => {
  const { rows } = analyzeCsv('sku,quantity,unit_price\nA1,1,1\nbad!,1,1\n');
  assert.throws(() => toPayload(rows), /cannot be submitted/);
});

test('toPayload trims values and emits every column in contract order', () => {
  const { rows } = analyzeCsv('unit_price, Quantity ,SKU\n 2.50 , 3 ,  A1 \n');
  const { body, ids } = toPayload(rows);
  assert.deepEqual(body.rows, [{ sku: 'A1', quantity: '3', unit_price: '2.50', ship_date: '', notes: '' }]);
  assert.deepEqual(ids, [1]);
});

test('server errors are mapped back by submitted position, then cleared when the field is edited', () => {
  const { rows } = analyzeCsv('sku,quantity,unit_price\nA1,1,1\nB2,2,2\nC3,3,3\n');
  const { ids } = toPayload(rows);
  const rejected = applyServerErrors(rows, ids, [
    { index: 1, field: 'quantity', message: 'Must be between 1 and 1.' },
  ]);
  assert.deepEqual(rejected.map((r) => Object.keys(r.serverErrors).length), [0, 1, 0]);
  assert.equal(canSubmit(rejected), false);

  const edited = applyEdit(rejected, 2, 'quantity', '1');
  assert.equal(canSubmit(edited), true, 'stale server error clears when that field changes');
});

test('server errors with an unknown index are ignored by the mapper', () => {
  const { rows } = analyzeCsv('sku,quantity,unit_price\nA1,1,1\n');
  const { ids } = toPayload(rows);
  const result = applyServerErrors(rows, ids, [{ index: 9, field: 'sku', message: 'x' }]);
  assert.equal(canSubmit(result), true);
});
