import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLUMNS,
  PayloadError,
  analyzeCsv,
  mapHeader,
  validateSubmission,
  validateValue,
  validateValues,
} from '../shared/schema.js';

const column = (key) => COLUMNS.find((entry) => entry.key === key);

test('validateValue applies required, integer, decimal, string and date rules', () => {
  assert.equal(validateValue(column('sku'), ''), 'Required. Enter a value.');
  assert.equal(validateValue(column('notes'), ''), null);
  assert.equal(validateValue(column('sku'), 'AB-1'), null);
  assert.ok(validateValue(column('sku'), 'AB 1'));
  assert.ok(validateValue(column('sku'), 'x'.repeat(41)));
  assert.equal(validateValue(column('quantity'), '12'), null);
  assert.ok(validateValue(column('quantity'), '1,000'));
  assert.ok(validateValue(column('quantity'), '0'));
  assert.ok(validateValue(column('quantity'), '10001'));
  assert.equal(validateValue(column('unit_price'), '12.5'), null);
  assert.equal(validateValue(column('unit_price'), '0'), null);
  assert.ok(validateValue(column('unit_price'), '12.505'));
  assert.ok(validateValue(column('unit_price'), '$12'));
  assert.equal(validateValue(column('ship_date'), '2028-02-29'), null);
  assert.ok(validateValue(column('ship_date'), '2027-02-29'));
  assert.ok(validateValue(column('ship_date'), '15/01/2027'));
  assert.ok(validateValue(column('notes'), 'line one\nline two'));
});

test('validateValues trims input and returns only invalid columns', () => {
  assert.deepEqual(
    validateValues({ sku: '  AB-1  ', quantity: ' 2 ', unit_price: '1.00', ship_date: '', notes: '' }),
    {},
  );
  const errors = validateValues({ sku: '', quantity: 'abc', unit_price: '1.00' });
  assert.deepEqual(Object.keys(errors).sort(), ['quantity', 'sku']);
});

test('mapHeader normalizes names and reports missing or duplicate columns', () => {
  const ok = mapHeader([' SKU ', 'Quantity', 'Unit Price', 'Ship-Date', 'Notes', 'Comment']);
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.index.unit_price, 2);
  assert.equal(ok.index.ship_date, 3);
  assert.deepEqual(ok.ignored, ['Comment']);

  const bad = mapHeader(['sku', 'sku', 'quantity']);
  assert.ok(bad.problems.some((problem) => /appears more than once/.test(problem)));
  assert.ok(bad.problems.includes('Missing required column: Unit price.'));
});

test('analyzeCsv returns file problems that stop the preview', () => {
  assert.deepEqual(analyzeCsv('').fileProblems, ['The file is empty.']);
  assert.deepEqual(analyzeCsv('SKU,Quantity\n').fileProblems, ['Missing required column: Unit price.']);
  assert.match(analyzeCsv('SKU,Quantity,Unit Price\n').fileProblems[0], /no data rows/);

  const fatal = analyzeCsv('SKU,Quantity,Unit Price\n"AB-1,2,3\n');
  assert.equal(fatal.rows.length, 0);
  assert.match(fatal.fileProblems[0], /never closed/);
});

test('analyzeCsv treats a row with the wrong number of values as a blocker and keeps cell errors', () => {
  const csv = [
    'SKU,Quantity,Unit Price,Ship Date,Notes',
    'AB-1,2,3.00,2027-01-01,ok',
    'AB-2,2,3.00',
    'AB 3,0,1,2027-01-01,"x"',
  ].join('\n');
  const { fileProblems, rows, ignored } = analyzeCsv(csv);
  assert.deepEqual(fileProblems, []);
  assert.deepEqual(ignored, []);
  assert.equal(rows[0].blocker, null);
  assert.deepEqual(rows[0].cellErrors, {});
  assert.match(rows[1].blocker, /has 3 values, but the header has 5/);
  assert.equal(rows[1].values.notes, '');
  assert.ok(rows[2].cellErrors.sku);
  assert.ok(rows[2].cellErrors.quantity);
  assert.equal(rows[2].blocker, null);
});

test('analyzeCsv reports unknown columns as ignored and keeps line numbers', () => {
  const { rows, ignored } = analyzeCsv('SKU,Quantity,Unit Price,Internal\nAB-1,2,3,x\n\nAB-2,1,1,y\n');
  assert.deepEqual(ignored, ['Internal']);
  assert.deepEqual(rows.map((row) => row.line), [2, 4]);
});

test('validateSubmission returns normalized rows when everything is valid', () => {
  const { errors, rows } = validateSubmission({
    rows: [{ line: 2, values: { sku: ' AB-1 ', quantity: '1', unit_price: '2' } }],
  });
  assert.deepEqual(errors, []);
  assert.equal(rows[0].values.sku, 'AB-1');
  assert.equal(rows[0].values.notes, '');
  assert.equal(rows[0].values.ship_date, '');
});

test('validateSubmission returns line and column for each invalid value', () => {
  const { errors } = validateSubmission({
    rows: [
      { line: 2, values: { sku: 'AB-1', quantity: '1', unit_price: '2' } },
      { line: 3, values: { sku: 'bad sku', quantity: '0', unit_price: '1.505', ship_date: '2027-02-30' } },
    ],
  });
  assert.deepEqual(
    errors.map((error) => `${error.line}:${error.column}`).sort(),
    ['3:quantity', '3:ship_date', '3:sku', '3:unit_price'],
  );
});

test('validateSubmission rejects malformed payloads with PayloadError', () => {
  assert.throws(() => validateSubmission({}), PayloadError);
  assert.throws(() => validateSubmission({ rows: [] }), PayloadError);
  assert.throws(() => validateSubmission({ rows: [{ line: 0, values: {} }] }), PayloadError);
  assert.throws(() => validateSubmission({ rows: [{ line: 2, values: { price: '1' } }] }), PayloadError);
  assert.throws(() => validateSubmission({ rows: [{ line: 2, values: { quantity: 3 } }] }), PayloadError);
  assert.throws(
    () => validateSubmission({ rows: [{ line: 2, values: {} }, { line: 2, values: {} }] }),
    PayloadError,
  );
});
