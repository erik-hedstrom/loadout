// Run with: npm test   (Node 18+, no dependencies)
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../js/filters.js');
const LISTINGS = require('../js/listings-data.js');

const OPTIONS = F.deriveOptions(LISTINGS);
const ids = (list) => list.map((l) => l.id);

test('options are derived from the data', () => {
  assert.deepEqual(OPTIONS.neighborhoods, [
    'Eastgate', 'Harbor View', 'Maple Heights', 'Old Town', 'Riverside',
  ]);
  assert.deepEqual(OPTIONS.bedrooms, [0, 1, 2, 3]);
  assert.equal(OPTIONS.rentMin, 1100);
  assert.equal(OPTIONS.rentMax, 3400);
});

test('empty query gives empty filters and nothing ignored', () => {
  const { filters, ignored } = F.parseFilters('', OPTIONS);
  assert.deepEqual(filters, F.emptyFilters());
  assert.deepEqual(ignored, []);
});

test('serialize then parse round-trips combined filters', () => {
  const filters = {
    neighborhoods: ['Old Town', 'Harbor View'],
    bedrooms: 0,
    minRent: 1200,
    maxRent: 2500,
  };
  const query = F.serializeFilters(filters);
  assert.equal(query, '?neighborhood=Old+Town&neighborhood=Harbor+View&bedrooms=0&minRent=1200&maxRent=2500');
  const parsed = F.parseFilters(query, OPTIONS);
  assert.deepEqual(parsed.filters, filters);
  assert.deepEqual(parsed.ignored, []);
});

test('serialize returns empty string when nothing is set', () => {
  assert.equal(F.serializeFilters(F.emptyFilters()), '');
});

test('unknown or malformed values are dropped and reported', () => {
  const { filters, ignored } = F.parseFilters(
    '?neighborhood=Atlantis&neighborhood=Old+Town&bedrooms=9&minRent=abc&maxRent=-5',
    OPTIONS,
  );
  assert.deepEqual(filters.neighborhoods, ['Old Town']);
  assert.equal(filters.bedrooms, null);
  assert.equal(filters.minRent, null);
  assert.equal(filters.maxRent, null);
  assert.deepEqual(ignored, [
    { key: 'neighborhood', value: 'Atlantis' },
    { key: 'bedrooms', value: '9' },
    { key: 'minRent', value: 'abc' },
    { key: 'maxRent', value: '-5' },
  ]);
});

test('non-integer bedrooms and empty bedrooms are handled', () => {
  assert.equal(F.parseFilters('?bedrooms=2.5', OPTIONS).ignored.length, 1);
  assert.equal(F.parseFilters('?bedrooms=', OPTIONS).ignored.length, 0);
  assert.equal(F.parseFilters('?bedrooms=', OPTIONS).filters.bedrooms, null);
});

test('duplicate neighborhoods are collapsed', () => {
  const { filters } = F.parseFilters('?neighborhood=Old+Town&neighborhood=Old+Town', OPTIONS);
  assert.deepEqual(filters.neighborhoods, ['Old Town']);
});

test('combined filters are ANDed together', () => {
  const filters = { neighborhoods: ['Riverside', 'Maple Heights'], bedrooms: 1, minRent: 1200, maxRent: 1500 };
  // l4 Riverside 1-bed 1480 and l8 Maple Heights 1-bed 1390 match. l11 Eastgate is excluded by neighborhood.
  assert.deepEqual(ids(F.applyFilters(LISTINGS, filters)), ['l4', 'l8']);
});

test('rent bounds are inclusive', () => {
  const filters = { neighborhoods: [], bedrooms: null, minRent: 1100, maxRent: 1100 };
  assert.deepEqual(ids(F.applyFilters(LISTINGS, filters)), ['l7']);
});

test('no filters returns every listing', () => {
  assert.equal(F.applyFilters(LISTINGS, F.emptyFilters()).length, LISTINGS.length);
});

test('combination with no matches returns an empty list', () => {
  // Eastgate has no 3-bedroom listing.
  const filters = { neighborhoods: ['Eastgate'], bedrooms: 3, minRent: null, maxRent: null };
  assert.deepEqual(F.applyFilters(LISTINGS, filters), []);
});

test('inverted rent range reports an error and matches nothing', () => {
  const filters = { neighborhoods: [], bedrooms: null, minRent: 2000, maxRent: 1000 };
  assert.equal(F.rentRangeError(filters), 'Minimum rent is higher than maximum rent.');
  assert.deepEqual(F.applyFilters(LISTINGS, filters), []);
  assert.equal(F.rentRangeError({ ...filters, maxRent: 2000 }), null);
});

test('activeChips lists one chip per active filter', () => {
  const chips = F.activeChips({
    neighborhoods: ['Old Town', 'Riverside'], bedrooms: 0, minRent: 1000, maxRent: 2000,
  });
  assert.deepEqual(chips.map((c) => c.label), [
    'Neighborhood: Old Town',
    'Neighborhood: Riverside',
    'Studio',
    'Min rent: $1,000',
    'Max rent: $2,000',
  ]);
});

test('removeFilter removes only the chosen filter and does not mutate input', () => {
  const original = { neighborhoods: ['Old Town', 'Riverside'], bedrooms: 2, minRent: 1000, maxRent: 2000 };
  const snapshot = JSON.parse(JSON.stringify(original));

  const noHood = F.removeFilter(original, { field: 'neighborhoods', value: 'Old Town' });
  assert.deepEqual(noHood.neighborhoods, ['Riverside']);
  assert.equal(noHood.bedrooms, 2);

  const noBeds = F.removeFilter(original, { field: 'bedrooms' });
  assert.equal(noBeds.bedrooms, null);
  assert.deepEqual(noBeds.neighborhoods, ['Old Town', 'Riverside']);

  const noMin = F.removeFilter(original, { field: 'minRent' });
  assert.equal(noMin.minRent, null);
  assert.equal(noMin.maxRent, 2000);

  assert.deepEqual(original, snapshot);
});

test('formatRent adds thousands separators', () => {
  assert.equal(F.formatRent(1250), '$1,250');
  assert.equal(F.formatRent(999), '$999');
  assert.equal(F.formatRent(1000000), '$1,000,000');
});

test('bedroomLabel handles studio, singular and plural', () => {
  assert.equal(F.bedroomLabel(0), 'Studio');
  assert.equal(F.bedroomLabel(1), '1 bedroom');
  assert.equal(F.bedroomLabel(3), '3 bedrooms');
});
