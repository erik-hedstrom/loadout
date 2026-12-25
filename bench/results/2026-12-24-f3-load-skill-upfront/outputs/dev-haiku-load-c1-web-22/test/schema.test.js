import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../shared/csv.js';
import { COLUMNS, LIMITS, rowsToCsv, validateRecords, validateRow, validateValue } from '../shared/schema.js';

const col = (key) => COLUMNS.find((c) => c.key === key);

function check(text) {
  const { records, errors } = parseCsv(text);
  return validateRecords(records, errors);
}

test('a valid file produces rows with no errors', () => {
  const result = check('name,email,quantity,start_date\n"Smith, Jane",jane@example.com,12,2026-01-15\nSeun,seun@example.co.uk,3,\n');
  assert.deepEqual(result.fatal, []);
  assert.equal(result.rows.length, 2);
  assert.ok(result.rows.every((row) => row.errors.every((e) => e === null)));
  assert.equal(result.rows[0].values[0], 'Smith, Jane');
});

test('cell-level problems are attached to rows, not treated as fatal', () => {
  const result = check('name,email,quantity,start_date\n,ok@example.com,0,\nA,bad@example,1001,2026-02-30\n');
  assert.deepEqual(result.fatal, []);
  assert.equal(result.rows[0].errors[0], 'This value is required.');
  assert.match(result.rows[0].errors[2], /from 1 to 1000/);
  assert.match(result.rows[1].errors[1], /valid email/);
  assert.match(result.rows[1].errors[3], /real date/);
});

test('a missing required column is fatal and names the column', () => {
  const result = check('name,email,start_date\nHana,hana@example.com,2026-07-01\n');
  assert.equal(result.rows.length, 0);
  assert.match(result.fatal[0].message, /Missing required column "quantity"/);
});

test('an optional column may be absent', () => {
  const result = check('name,email,quantity\nHana,hana@example.com,2\n');
  assert.deepEqual(result.fatal, []);
  assert.equal(result.rows[0].values[3], '');
});

test('header names are matched case-insensitively and ignoring spaces; unknown columns are reported', () => {
  const result = check(' Name ,EMAIL,Quantity,notes\nHana,hana@example.com,2,hi\n');
  assert.deepEqual(result.fatal, []);
  assert.deepEqual(result.ignored, ['notes']);
  assert.equal(result.rows[0].values[0], 'Hana');
});

test('a duplicated required column is fatal', () => {
  const result = check('name,email,quantity,email\nA,a@example.com,1,b@example.com\n');
  assert.match(result.fatal[0].message, /"email" appears 2 times/);
});

test('a row with the wrong number of fields is fatal with its line number', () => {
  const result = check('name,email,quantity,start_date\nKwame,kwame@example.com,9\n');
  assert.equal(result.rows.length, 0);
  assert.equal(result.fatal[0].line, 2);
  assert.match(result.fatal[0].message, /2 fields|3 fields/);
});

test('a parse error is fatal and returns no rows', () => {
  const result = check('name,email,quantity\n"Ben,ben@example.com,2\n');
  assert.equal(result.rows.length, 0);
  assert.equal(result.fatal[0].line, 2);
});

test('an empty file and a header-only file are both fatal', () => {
  assert.match(check('').fatal[0].message, /empty/);
  assert.match(check('name,email,quantity\n').fatal[0].message, /no data rows/);
});

test('more than 5,000 data rows is fatal', () => {
  const lines = ['name,email,quantity'];
  for (let i = 0; i <= LIMITS.maxDataRows; i++) lines.push(`P${i},p${i}@example.com,1`);
  const result = check(lines.join('\n'));
  assert.equal(result.rows.length, 0);
  assert.match(result.fatal[0].message, /data rows/);
});

test('exactly 5,000 data rows is accepted', () => {
  const lines = ['name,email,quantity'];
  for (let i = 0; i < LIMITS.maxDataRows; i++) lines.push(`P${i},p${i}@example.com,1`);
  const result = check(lines.join('\n'));
  assert.deepEqual(result.fatal, []);
  assert.equal(result.rows.length, LIMITS.maxDataRows);
});

test('validateValue: name length and control characters', () => {
  assert.equal(validateValue(col('name'), 'a'.repeat(120)), null);
  assert.match(validateValue(col('name'), 'a'.repeat(121)), /120 characters/);
  assert.match(validateValue(col('name'), 'Jane\nDoe'), /control characters/);
});

test('validateValue: email format', () => {
  assert.equal(validateValue(col('email'), ' jane@example.com '), null);
  assert.ok(validateValue(col('email'), 'jane@example'));
  assert.ok(validateValue(col('email'), 'jane example.com'));
  assert.ok(validateValue(col('email'), `${'a'.repeat(250)}@example.com`));
});

test('validateValue: quantity must be a whole number from 1 to 1000', () => {
  for (const ok of ['1', ' 1000 ', '500']) assert.equal(validateValue(col('quantity'), ok), null, ok);
  for (const bad of ['0', '1001', '1.5', '-3', 'ten', '1e3']) assert.ok(validateValue(col('quantity'), bad), bad);
});

test('validateValue: start_date must be a real YYYY-MM-DD date; empty is allowed', () => {
  assert.equal(validateValue(col('start_date'), ''), null);
  assert.equal(validateValue(col('start_date'), '2028-02-29'), null);
  for (const bad of ['2026-02-30', '2026-13-01', '26-01-01', '2026/01/01', 'tomorrow']) {
    assert.ok(validateValue(col('start_date'), bad), bad);
  }
});

test('correcting a value clears its error on revalidation', () => {
  const values = ['Jane', 'jane@example', '2', ''];
  assert.ok(validateRow(values)[1]);
  values[1] = 'jane@example.com';
  assert.deepEqual(validateRow(values), [null, null, null, null]);
});

test('rowsToCsv writes the canonical header and trims values', () => {
  const csv = rowsToCsv([{ values: ['  Jane  ', 'jane@example.com', '2', ''] }]);
  assert.equal(csv, 'name,email,quantity,start_date\r\nJane,jane@example.com,2,\r\n');
});
