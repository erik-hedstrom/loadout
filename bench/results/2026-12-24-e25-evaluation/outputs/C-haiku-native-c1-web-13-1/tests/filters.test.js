import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LISTINGS } from '../listings.js';
import {
  activeFilterChips,
  applyFilters,
  buildOptions,
  emptyFilters,
  parseFilters,
  removeChip,
  rentRangeError,
  serializeFilters,
} from '../filters.js';

const options = buildOptions(LISTINGS);
const ids = (list) => list.map((listing) => listing.id);
const parse = (query) => parseFilters(new URLSearchParams(query), options);

test('filter options are derived from the data', () => {
  assert.deepEqual(
    options.neighborhoods.map((n) => n.id),
    ['eastgate', 'hillcrest', 'maple-park', 'old-town', 'riverside'],
  );
  assert.deepEqual(options.bedrooms.map((b) => b.value), [0, 1, 2, 3]);
  assert.deepEqual(options.rent, { min: 950, max: 3200 });
});

test('valid params parse with no warnings', () => {
  const { filters, warnings } = parse('min_rent=1000&max_rent=2000&hood=riverside&hood=old-town&beds=1');
  assert.deepEqual(filters, { minRent: 1000, maxRent: 2000, hoods: ['riverside', 'old-town'], beds: [1] });
  assert.deepEqual(warnings, []);
});

test('invalid saved values are dropped and reported; duplicates are removed', () => {
  const { filters, warnings } = parse('min_rent=abc&max_rent=-5&hood=nope&hood=riverside&beds=9&beds=2&beds=2');
  assert.equal(filters.minRent, null);
  assert.equal(filters.maxRent, null);
  assert.deepEqual(filters.hoods, ['riverside']);
  assert.deepEqual(filters.beds, [2]);
  assert.equal(warnings.length, 4); // min_rent, max_rent, neighborhood "nope", bedroom "9"
});

test('non-whole rent values are rejected', () => {
  const { filters, warnings } = parse('min_rent=1.5&max_rent=1e3');
  assert.equal(filters.minRent, null);
  assert.equal(filters.maxRent, null);
  assert.equal(warnings.length, 2);
});

test('empty values are skipped silently', () => {
  const { filters, warnings } = parse('min_rent=&max_rent=&hood=&beds=');
  assert.deepEqual(filters, emptyFilters());
  assert.deepEqual(warnings, []);
});

test('an inverted rent range is flagged and not applied', () => {
  const { filters } = parse('min_rent=2000&max_rent=1000');
  assert.ok(rentRangeError(filters));
  assert.equal(applyFilters(LISTINGS, filters).length, LISTINGS.length);
});

test('rent bounds are inclusive', () => {
  const { filters } = parse('min_rent=1150&max_rent=1150');
  assert.deepEqual(ids(applyFilters(LISTINGS, filters)), ['L-101']);
});

test('combined filters intersect', () => {
  const { filters } = parse('min_rent=1000&max_rent=2000&hood=riverside&hood=old-town&beds=1');
  assert.deepEqual(ids(applyFilters(LISTINGS, filters)), ['L-102', 'L-105']);
});

test('an impossible combination returns no listings', () => {
  const { filters } = parse('max_rent=2000&hood=maple-park&beds=2');
  assert.deepEqual(ids(applyFilters(LISTINGS, filters)), []);
});

test('no filters returns every listing', () => {
  assert.equal(applyFilters(LISTINGS, emptyFilters()).length, LISTINGS.length);
});

test('serialize writes a stable, canonical query and parse reverses it', () => {
  const filters = { minRent: 1200, maxRent: null, hoods: ['old-town', 'eastgate'], beds: [3, 1] };
  const query = serializeFilters(filters).toString();
  assert.equal(query, 'min_rent=1200&hood=eastgate&hood=old-town&beds=1&beds=3');
  assert.deepEqual(parse(query).filters, {
    minRent: 1200,
    maxRent: null,
    hoods: ['eastgate', 'old-town'],
    beds: [1, 3],
  });
});

test('empty filters serialize to an empty query', () => {
  assert.equal(serializeFilters(emptyFilters()).toString(), '');
});

test('chips describe active filters and remove one at a time', () => {
  const { filters } = parse('min_rent=1000&hood=riverside&beds=0');
  const chips = activeFilterChips(filters, options);
  assert.deepEqual(chips.map((c) => c.label), ['Rent from $1,000', 'Riverside', 'Studio']);

  const hoodChip = chips.find((c) => c.kind === 'hood');
  const afterHood = removeChip(filters, hoodChip);
  assert.deepEqual(afterHood.hoods, []);
  assert.equal(afterHood.minRent, 1000);
  assert.deepEqual(afterHood.beds, [0]);
  assert.deepEqual(filters.hoods, ['riverside'], 'removeChip must not mutate its input');

  assert.equal(removeChip(filters, chips[0]).minRent, null);
});

test('round trip: a URL built from filters parses back to the same filters', () => {
  const { filters } = parse('min_rent=950&max_rent=1800&hood=maple-park&beds=1&beds=2');
  const again = parse(serializeFilters(filters).toString()).filters;
  assert.deepEqual(again, filters);
});
