'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sum } = require('../src/sum');

test('sums an array of numbers', () => {
  assert.equal(sum([1, 2, 3]), 6);
});

test('empty array sums to zero', () => {
  assert.equal(sum([]), 0);
});

test('rejects non-array input', () => {
  assert.throws(() => sum('nope'), TypeError);
});

test('rejects non-numeric values', () => {
  assert.throws(() => sum([1, 'two']), TypeError);
});
