import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, toCsv } from '../shared/csv.js';

test('parses LF, CRLF and CR line endings', () => {
  const { records, errors } = parseCsv('a,b\r\n1,2\n3,4\r5,6');
  assert.deepEqual(errors, []);
  assert.deepEqual(records.map((r) => r.fields), [['a', 'b'], ['1', '2'], ['3', '4'], ['5', '6']]);
});

test('quoted fields keep embedded commas, doubled quotes and newlines', () => {
  const { records, errors } = parseCsv('name,note\n"Smith, Jane","She said ""hi""\nthen left"\n');
  assert.deepEqual(errors, []);
  assert.deepEqual(records[1].fields, ['Smith, Jane', 'She said "hi"\nthen left']);
});

test('empty values, including empty quoted values, are preserved', () => {
  const { records, errors } = parseCsv(',,\n"",x,\n');
  assert.deepEqual(errors, []);
  assert.deepEqual(records.map((r) => r.fields), [['', '', ''], ['', 'x', '']]);
});

test('ignores a leading UTF-8 byte-order mark', () => {
  const { records } = parseCsv('\uFEFFname,email\nJane,j@example.com\n');
  assert.deepEqual(records[0].fields, ['name', 'email']);
});

test('skips blank lines', () => {
  const { records } = parseCsv('a\n\n1\n\n');
  assert.deepEqual(records.map((r) => r.fields), [['a'], ['1']]);
});

test('reports an unterminated quote at the line where it opened', () => {
  const { errors } = parseCsv('a,b\n1,"open\n2,3\n');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].line, 2);
  assert.match(errors[0].message, /never closed/);
});

test('reports a stray quote inside an unquoted value', () => {
  const { errors } = parseCsv('a,b\n1,x"y\n');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].line, 2);
});

test('reports text after a closing quote', () => {
  const { errors } = parseCsv('"a"b,c\n');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].line, 1);
});

test('keeps physical line numbers across multi-line quoted fields', () => {
  const { records } = parseCsv('a,b\n"x\ny",2\n3,4\n');
  assert.deepEqual(records.map((r) => r.line), [1, 2, 4]);
});

test('a final record without a trailing newline is kept', () => {
  const { records } = parseCsv('a,b\n1,2');
  assert.deepEqual(records[1].fields, ['1', '2']);
});

test('toCsv output parses back to the same values', () => {
  const rows = [
    ['name', 'note'],
    ['Smith, Jane', 'say "x"'],
    ['multi', 'line\nbreak'],
    ['', ''],
  ];
  const { records, errors } = parseCsv(toCsv(rows));
  assert.deepEqual(errors, []);
  assert.deepEqual(records.map((r) => r.fields), rows);
});
