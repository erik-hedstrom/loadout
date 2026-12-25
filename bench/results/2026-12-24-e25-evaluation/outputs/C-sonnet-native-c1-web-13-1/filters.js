// Pure filtering and URL logic (no DOM), shared by the page and the tests.
(function (root) {
  const KEYS = ["min", "max", "neighborhood", "beds"];

  function emptyState() {
    return { min: null, max: null, neighborhoods: [], beds: [] };
  }

  // Options come from the data, so new neighborhoods or sizes appear on their own.
  function deriveOptions(listings) {
    return {
      neighborhoods: [...new Set(listings.map((l) => l.neighborhood))].sort((a, b) => a.localeCompare(b)),
      beds: [...new Set(listings.map((l) => l.bedrooms))].sort((a, b) => a - b),
    };
  }

  // Digits only. Returns null for anything else, including negatives and decimals.
  function parseWhole(text) {
    if (!/^\d+$/.test(text)) return null;
    const n = Number(text);
    return Number.isSafeInteger(n) ? n : null;
  }

  // Typed input may include "$", commas, or spaces.
  function parseRentInput(text) {
    const cleaned = String(text).replace(/[$,\s]/g, "");
    if (cleaned === "") return { value: null, valid: true };
    const value = parseWhole(cleaned);
    return { value, valid: value !== null };
  }

  function quote(key, value) {
    const short = value.length > 40 ? value.slice(0, 40) + "…" : value;
    return `${key} “${short}”`;
  }

  // Reads a query string. Unusable values are dropped and listed in `ignored`.
  function parseQuery(search, options) {
    const params = new URLSearchParams(search);
    const state = emptyState();
    const ignored = [];

    for (const key of ["min", "max"]) {
      const raw = params.get(key);
      if (raw === null || raw === "") continue;
      const value = parseWhole(raw);
      if (value === null) ignored.push(quote(key, raw));
      else state[key] = value;
    }
    if (state.min !== null && state.max !== null && state.min > state.max) {
      ignored.push(`rent range (minimum ${state.min} is above maximum ${state.max})`);
      state.min = null;
      state.max = null;
    }

    const hoods = new Set();
    for (const raw of params.getAll("neighborhood")) {
      if (raw === "") continue;
      const match = options.neighborhoods.find((n) => n.toLowerCase() === raw.toLowerCase());
      if (match === undefined) ignored.push(quote("neighborhood", raw));
      else hoods.add(match);
    }

    const beds = new Set();
    for (const raw of params.getAll("beds")) {
      if (raw === "") continue;
      const value = parseWhole(raw);
      if (value === null || !options.beds.includes(value)) ignored.push(quote("beds", raw));
      else beds.add(value);
    }

    // Keep a stable order so equal selections always produce the same URL.
    state.neighborhoods = options.neighborhoods.filter((n) => hoods.has(n));
    state.beds = options.beds.filter((b) => beds.has(b));
    return { state, ignored };
  }

  // Writes state into a query string, keeping unrelated parameters.
  function buildQuery(state, currentSearch) {
    const params = new URLSearchParams(currentSearch);
    KEYS.forEach((key) => params.delete(key));
    if (state.min !== null) params.append("min", state.min);
    if (state.max !== null) params.append("max", state.max);
    state.neighborhoods.forEach((n) => params.append("neighborhood", n));
    state.beds.forEach((b) => params.append("beds", b));
    const text = params.toString();
    return text ? "?" + text : "";
  }

  // AND across categories, OR within one. Rent bounds are inclusive.
  function applyFilters(listings, state) {
    return listings.filter(
      (l) =>
        (state.min === null || l.rent >= state.min) &&
        (state.max === null || l.rent <= state.max) &&
        (state.neighborhoods.length === 0 || state.neighborhoods.includes(l.neighborhood)) &&
        (state.beds.length === 0 || state.beds.includes(l.bedrooms))
    );
  }

  function formatRent(n) {
    return "$" + n.toLocaleString("en-US");
  }

  function bedLabel(n) {
    if (n === 0) return "Studio";
    return n === 1 ? "1 bedroom" : `${n} bedrooms`;
  }

  // One entry per removable chip.
  function activeFilters(state) {
    const chips = [];
    const { min, max } = state;
    if (min !== null || max !== null) {
      let label;
      if (min !== null && max !== null) label = `Rent ${formatRent(min)}–${formatRent(max)}`;
      else if (min !== null) label = `Rent at least ${formatRent(min)}`;
      else label = `Rent up to ${formatRent(max)}`;
      chips.push({ type: "rent", label });
    }
    state.neighborhoods.forEach((value) => chips.push({ type: "neighborhood", value, label: value }));
    state.beds.forEach((value) => chips.push({ type: "beds", value, label: bedLabel(value) }));
    return chips;
  }

  function removeFilter(state, chip) {
    if (chip.type === "rent") return { ...state, min: null, max: null };
    if (chip.type === "neighborhood") {
      return { ...state, neighborhoods: state.neighborhoods.filter((n) => n !== chip.value) };
    }
    return { ...state, beds: state.beds.filter((b) => b !== chip.value) };
  }

  const api = {
    emptyState,
    deriveOptions,
    parseRentInput,
    parseQuery,
    buildQuery,
    applyFilters,
    formatRent,
    bedLabel,
    activeFilters,
    removeFilter,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Filters = api;
})(this);
