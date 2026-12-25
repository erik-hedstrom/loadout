const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../filters.js");
const listings = require("../listings.js");

const options = F.deriveOptions(listings);
const ids = (state) => F.applyFilters(listings, state).map((l) => l.id);
const parse = (query) => F.parseQuery(query, options);

test("options come from the data", () => {
  assert.deepEqual(options.neighborhoods, ["Elm Park", "Harbor District", "Maple Heights", "Old Town", "Riverside"]);
  assert.deepEqual(options.beds, [0, 1, 2, 3]);
});

test("filters combine: OR within a category, AND across", () => {
  const { state } = parse("?min=2000&max=2500&neighborhood=Riverside&neighborhood=Old+Town&beds=1&beds=2");
  assert.deepEqual(ids(state), [3, 4]);
});

test("rent bounds are inclusive", () => {
  assert.deepEqual(ids(parse("?min=1850&max=1950").state), [2, 10]);
});

test("a valid combination can match nothing", () => {
  const { state, ignored } = parse("?neighborhood=Elm+Park&beds=2");
  assert.deepEqual(ids(state), []);
  assert.deepEqual(ignored, []);
});

test("state survives a round trip through the URL (refresh)", () => {
  const state = { min: 0, max: 3000, neighborhoods: ["Elm Park", "Old Town"], beds: [0, 3] };
  assert.deepEqual(parse(F.buildQuery(state, "")).state, state);
});

test("invalid values are dropped and reported; valid ones are kept", () => {
  const { state, ignored } = parse("?min=abc&max=-5&neighborhood=Atlantis&neighborhood=riverside&beds=9&beds=1.5&beds=2");
  assert.deepEqual(state, { min: null, max: null, neighborhoods: ["Riverside"], beds: [2] });
  assert.equal(ignored.length, 5);
});

test("a reversed range is dropped", () => {
  const { state, ignored } = parse("?min=3000&max=1000&beds=1");
  assert.deepEqual(state, { min: null, max: null, neighborhoods: [], beds: [1] });
  assert.equal(ignored.length, 1);
});

test("empty values and duplicates are harmless", () => {
  const { state, ignored } = parse("?min=&beds=&beds=1&beds=1");
  assert.deepEqual(state, { min: null, max: null, neighborhoods: [], beds: [1] });
  assert.deepEqual(ignored, []);
});

test("reset keeps unrelated parameters", () => {
  assert.equal(F.buildQuery(F.emptyState(), "?utm_source=mail&min=100&beds=1"), "?utm_source=mail");
});

test("typed rent accepts $ and commas, rejects other text", () => {
  assert.deepEqual(F.parseRentInput("$2,500"), { value: 2500, valid: true });
  assert.deepEqual(F.parseRentInput("  "), { value: null, valid: true });
  assert.equal(F.parseRentInput("cheap").valid, false);
  assert.equal(F.parseRentInput("-1").valid, false);
});

test("removing a chip clears only that filter", () => {
  const { state } = parse("?min=1000&beds=1&beds=2");
  const [rent, oneBed] = F.activeFilters(state);
  assert.equal(rent.label, "Rent at least $1,000");
  assert.deepEqual(F.removeFilter(state, oneBed).beds, [2]);
  assert.equal(F.removeFilter(state, rent).min, null);
});
