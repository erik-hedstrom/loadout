'use strict';

function sum(values) {
  if (!Array.isArray(values)) {
    throw new TypeError('sum expects an array of numbers');
  }
  return values.reduce((total, value) => {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new TypeError(`non-numeric value: ${value}`);
    }
    return total + value;
  }, 0);
}

module.exports = { sum };
