import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, CsvParseError } from '../shared/csv.js';

const values = (text) => parseCsv(text).map((r) => r.fields);

test('parses simple rows and records their start line', () => {
  const records = parseCsv('a,b\n1,2\n');
  assert.deepEqual(records.map((r) => r.fields), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(records.map((r) => r.line), [1, 2]);
});

test('keeps commas inside quoted fields', () => {
  assert.deepEqual(values('x,"a, b",y\n'), [['x', 'a, b', 'y']]);
});

test('unescapes doubled quotes', () => {
  assert.deepEqual(values('"say ""hi""",2\n'), [['say "hi"', '2']]);
});

test('keeps newlines inside quoted fields and counts the lines after them', () => {
  const records = parseCsv('a,"line1\nline2"\nb,c\n');
  assert.deepEqual(records[0].fields, ['a', 'line1\nline2']);
  assert.equal(records[1].line, 3);
});

test('accepts CRLF, bare CR, and a UTF-8 BOM', () => {
  assert.deepEqual(values('\uFEFFa,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(values('a\rb\r'), [['a'], ['b']]);
});

test('keeps empty fields, including a trailing one', () => {
  assert.deepEqual(values(',x,\n'), [['', 'x', '']]);
  assert.deepEqual(values('a,\n'), [['a', '']]);
});

test('keeps a quoted empty value distinct from a blank line', () => {
  assert.deepEqual(values('""\n\n'), [['']]);
});

test('skips blank lines and handles a file without a trailing newline', () => {
  assert.deepEqual(values('a\n\n   \nb'), [['a'], ['b']]);
});

test('returns no records for empty input', () => {
  assert.deepEqual(parseCsv(''), []);
});

test('reports an unclosed quote at the line where it opened', () => {
  assert.throws(
    () => parseCsv('a,b\n1,"open\n2,3\n'),
    (err) => err instanceof CsvParseError && err.line === 2 && /never closed/.test(err.message),
  );
});

test('rejects a quote inside an unquoted field', () => {
  assert.throws(() => parseCsv('ab"c,d\n'), CsvParseError);
});

test('rejects text after a closing quote', () => {
  assert.throws(() => parseCsv('"ab"c,d\n'), /after a closing quote/);
});

test('rejects non-string input', () => {
  assert.throws(() => parseCsv(null), TypeError);
});
