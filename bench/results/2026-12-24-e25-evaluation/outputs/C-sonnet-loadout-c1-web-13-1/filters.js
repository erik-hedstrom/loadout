// Pure filter logic: no DOM access, so it can be tested on its own.
(function (root) {
  const PARAMS = { min: "min_rent", max: "max_rent", neighborhood: "neighborhood", beds: "beds" };
  const MAX_RENT = 1000000;

  function emptyFilters() {
    return { min: null, max: null, neighborhoods: [], beds: [] };
  }

  function getOptions(listings) {
    return {
      neighborhoods: [...new Set(listings.map((l) => l.neighborhood))].sort((a, b) => a.localeCompare(b)),
      beds: [...new Set(listings.map((l) => l.bedrooms))].sort((a, b) => a - b),
    };
  }

  // "" -> null (no limit); "$2,000" -> 2000; anything else invalid -> undefined.
  function parseRent(text) {
    const trimmed = String(text).trim();
    if (trimmed === "") return null;
    const match = /^\$?(\d{1,3}(,\d{3})+|\d+)$/.exec(trimmed);
    if (!match) return undefined;
    const value = Number(match[1].replace(/,/g, ""));
    return value <= MAX_RENT ? value : undefined;
  }

  function isReversed(min, max) {
    return min !== null && max !== null && min > max;
  }

  // Reads a query string. Unusable values are dropped and listed in `ignored`.
  function parseQuery(search, options) {
    const params = new URLSearchParams(search);
    const filters = emptyFilters();
    const ignored = [];

    for (const key of ["min", "max"]) {
      for (const raw of params.getAll(PARAMS[key])) {
        const value = parseRent(raw);
        if (value === undefined) ignored.push(`${PARAMS[key]}=${raw}`);
        else if (value !== null) filters[key] = value; // last valid value wins
      }
    }
    if (isReversed(filters.min, filters.max)) {
      ignored.push(`rent range ${filters.min} to ${filters.max} (minimum is above maximum)`);
      filters.min = filters.max = null;
    }

    const hoods = new Set();
    for (const raw of params.getAll(PARAMS.neighborhood)) {
      const found = options.neighborhoods.find((n) => n.toLowerCase() === raw.trim().toLowerCase());
      if (found) hoods.add(found);
      else if (raw !== "") ignored.push(`${PARAMS.neighborhood}=${raw}`);
    }

    const beds = new Set();
    for (const raw of params.getAll(PARAMS.beds)) {
      const found = options.beds.find((b) => String(b) === raw);
      if (found !== undefined) beds.add(found);
      else if (raw !== "") ignored.push(`${PARAMS.beds}=${raw}`);
    }

    // Keep a stable order so equal selections always produce the same URL.
    filters.neighborhoods = options.neighborhoods.filter((n) => hoods.has(n));
    filters.beds = options.beds.filter((b) => beds.has(b));
    return { filters, ignored };
  }

  // Rebuilds the query string, keeping unrelated parameters (e.g. utm_source).
  function toQuery(filters, currentSearch = "") {
    const params = new URLSearchParams(currentSearch);
    Object.values(PARAMS).forEach((name) => params.delete(name));
    if (filters.min !== null) params.set(PARAMS.min, filters.min);
    if (filters.max !== null) params.set(PARAMS.max, filters.max);
    filters.neighborhoods.forEach((n) => params.append(PARAMS.neighborhood, n));
    filters.beds.forEach((b) => params.append(PARAMS.beds, b));
    const query = params.toString();
    return query ? `?${query}` : "";
  }

  // Different filter types combine with AND; choices within one type with OR.
  function applyFilters(listings, f) {
    return listings.filter(
      (l) =>
        (f.min === null || l.rent >= f.min) &&
        (f.max === null || l.rent <= f.max) &&
        (f.neighborhoods.length === 0 || f.neighborhoods.includes(l.neighborhood)) &&
        (f.beds.length === 0 || f.beds.includes(l.bedrooms))
    );
  }

  const api = { emptyFilters, getOptions, parseRent, isReversed, parseQuery, toQuery, applyFilters };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Filters = api;
})(this);
