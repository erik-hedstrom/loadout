import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../shared/csv.js';

const fieldsOf = (text) => parseCsv(text).records.map((record) => record.fields);

test('parses rows with LF, CRLF and no trailing newline', () => {
  assert.deepEqual(fieldsOf('a,b\n1,2\n'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(fieldsOf('a,b\r\n1,2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(fieldsOf('a,b\r1,2\r'), [['a', 'b'], ['1', '2']]);
});

test('handles embedded commas, doubled quotes and line breaks inside quotes', () => {
  assert.deepEqual(
    fieldsOf('x,"Widget, large","say ""hi""","line1\nline2"\n'),
    [['x', 'Widget, large', 'say "hi"', 'line1\nline2']],
  );
});

test('keeps empty values, including trailing and quoted empties', () => {
  assert.deepEqual(fieldsOf('a,,c\n,\n'), [['a', '', 'c'], ['', '']]);
  assert.deepEqual(fieldsOf('a,b,\n'), [['a', 'b', '']]);
  assert.deepEqual(fieldsOf('"",x\n'), [['', 'x']]);
});

test('skips blank lines and strips a UTF-8 BOM', () => {
  assert.deepEqual(fieldsOf('\uFEFFa,b\n\n1,2\n\n'), [['a', 'b'], ['1', '2']]);
});

test('returns no records for empty input', () => {
  assert.deepEqual(parseCsv(''), { records: [], fatal: null });
});

test('reports start lines, including records that span several physical lines', () => {
  const { records } = parseCsv('h\n"a\nb"\nc\n');
  assert.deepEqual(records.map((record) => record.line), [1, 2, 4]);
});

test('reports an unterminated quote as fatal with the line where it opened', () => {
  const { fatal } = parseCsv('a,b\n"oops,2\n3,4\n');
  assert.equal(fatal.line, 2);
  assert.match(fatal.message, /never closed/);
});

test('flags stray quotes as row problems and keeps the text', () => {
  const { records } = parseCsv('a,b\n5" tall,"x"y\n');
  assert.equal(records[1].fields[0], '5" tall');
  assert.equal(records[1].fields[1], 'xy');
  assert.equal(records[1].problems.length, 2);
});

test('rejects an invalid delimiter', () => {
  assert.throws(() => parseCsv('a', { delimiter: '"' }), RangeError);
  assert.throws(() => parseCsv('a', { delimiter: 'ab' }), RangeError);
});

test('supports a semicolon delimiter when asked', () => {
  assert.deepEqual(
    parseCsv('a;"b;c"\n1;2\n', { delimiter: ';' }).records.map((record) => record.fields),
    [['a', 'b;c'], ['1', '2']],
  );
});
