// Pure filter logic for the listings page. No DOM access, so it can be unit-tested in Node.
//
// URL contract (the URL is the source of truth for filter state):
//   min_rent=1000        whole dollars, inclusive lower bound
//   max_rent=2000        whole dollars, inclusive upper bound
//   hood=riverside       repeatable, neighborhood ids
//   beds=0&beds=2        repeatable, bedroom counts (0 = studio)

export const PARAMS = Object.freeze({
  minRent: 'min_rent',
  maxRent: 'max_rent',
  hood: 'hood',
  beds: 'beds',
});

const RENT_PATTERN = /^\d{1,7}$/;
const COUNT_PATTERN = /^\d+$/;

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

export function formatRent(amount) {
  return money.format(amount);
}

export function isValidRentText(text) {
  return RENT_PATTERN.test(text);
}

export function bedroomLabel(count) {
  if (count === 0) return 'Studio';
  return count === 1 ? '1 bed' : `${count} beds`;
}

export function emptyFilters() {
  return { minRent: null, maxRent: null, hoods: [], beds: [] };
}

// Derive the filter choices from the data so the options can never drift from the listings.
export function buildOptions(listings) {
  const hoods = new Map();
  const bedCounts = new Set();
  for (const listing of listings) {
    hoods.set(listing.neighborhood.id, listing.neighborhood.name);
    bedCounts.add(listing.bedrooms);
  }
  const rents = listings.map((listing) => listing.rent);
  return {
    neighborhoods: [...hoods.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    bedrooms: [...bedCounts]
      .sort((a, b) => a - b)
      .map((value) => ({ value, label: bedroomLabel(value) })),
    rent: rents.length ? { min: Math.min(...rents), max: Math.max(...rents) } : null,
  };
}

function parseRent(raw, label, warnings) {
  if (raw === null || raw.trim() === '') return null;
  const text = raw.trim();
  if (!isValidRentText(text)) {
    warnings.push(`${label} "${raw}" must be a whole dollar amount, so it was ignored.`);
    return null;
  }
  return Number(text);
}

// Parses URL params into filters. Invalid values are dropped (never trusted) and reported
// in `warnings`. Duplicates are removed. Empty values are skipped silently.
export function parseFilters(params, options) {
  const warnings = [];
  const filters = emptyFilters();

  filters.minRent = parseRent(params.get(PARAMS.minRent), 'Minimum rent', warnings);
  filters.maxRent = parseRent(params.get(PARAMS.maxRent), 'Maximum rent', warnings);

  const knownHoods = new Set(options.neighborhoods.map((n) => n.id));
  for (const id of new Set(params.getAll(PARAMS.hood))) {
    if (id === '') continue;
    if (knownHoods.has(id)) filters.hoods.push(id);
    else warnings.push(`Neighborhood "${id}" is not one we list, so it was ignored.`);
  }

  const knownBeds = new Set(options.bedrooms.map((b) => b.value));
  for (const raw of new Set(params.getAll(PARAMS.beds))) {
    if (raw === '') continue;
    const count = COUNT_PATTERN.test(raw) ? Number(raw) : NaN;
    if (knownBeds.has(count)) filters.beds.push(count);
    else warnings.push(`Bedroom count "${raw}" is not available, so it was ignored.`);
  }

  filters.hoods.sort();
  filters.beds.sort((a, b) => a - b);
  return { filters, warnings };
}

// Returns a message when min > max. Such a range is not applied, and the UI shows the message.
export function rentRangeError(filters) {
  if (filters.minRent != null && filters.maxRent != null && filters.minRent > filters.maxRent) {
    return 'Minimum rent is higher than maximum rent. Rent is not being filtered until the range is fixed.';
  }
  return null;
}

export function serializeFilters(filters) {
  const params = new URLSearchParams();
  if (filters.minRent != null) params.set(PARAMS.minRent, String(filters.minRent));
  if (filters.maxRent != null) params.set(PARAMS.maxRent, String(filters.maxRent));
  for (const id of [...filters.hoods].sort()) params.append(PARAMS.hood, id);
  for (const count of [...filters.beds].sort((a, b) => a - b)) params.append(PARAMS.beds, String(count));
  return params;
}

export function applyFilters(listings, filters) {
  const useRent = rentRangeError(filters) === null;
  return listings.filter((listing) => {
    if (useRent) {
      if (filters.minRent != null && listing.rent < filters.minRent) return false;
      if (filters.maxRent != null && listing.rent > filters.maxRent) return false;
    }
    if (filters.hoods.length > 0 && !filters.hoods.includes(listing.neighborhood.id)) return false;
    if (filters.beds.length > 0 && !filters.beds.includes(listing.bedrooms)) return false;
    return true;
  });
}

function rentLabel(filters) {
  if (filters.minRent != null && filters.maxRent != null) {
    return `Rent ${formatRent(filters.minRent)}–${formatRent(filters.maxRent)}`;
  }
  if (filters.minRent != null) return `Rent from ${formatRent(filters.minRent)}`;
  return `Rent up to ${formatRent(filters.maxRent)}`;
}

// One chip per active filter value. The rent range is a single chip.
export function activeFilterChips(filters, options) {
  const chips = [];
  if (filters.minRent != null || filters.maxRent != null) {
    chips.push({ kind: 'rent', value: '', label: rentLabel(filters) });
  }
  for (const id of filters.hoods) {
    const hood = options.neighborhoods.find((n) => n.id === id);
    chips.push({ kind: 'hood', value: id, label: hood ? hood.name : id });
  }
  for (const count of filters.beds) {
    chips.push({ kind: 'beds', value: String(count), label: bedroomLabel(count) });
  }
  return chips;
}

// Returns new filters with one chip's filter removed. The input is not mutated.
export function removeChip(filters, chip) {
  const next = { ...filters, hoods: [...filters.hoods], beds: [...filters.beds] };
  if (chip.kind === 'rent') {
    next.minRent = null;
    next.maxRent = null;
  } else if (chip.kind === 'hood') {
    next.hoods = next.hoods.filter((id) => id !== chip.value);
  } else if (chip.kind === 'beds') {
    next.beds = next.beds.filter((count) => String(count) !== chip.value);
  }
  return next;
}
