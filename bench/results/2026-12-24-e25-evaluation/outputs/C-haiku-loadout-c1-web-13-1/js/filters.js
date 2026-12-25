/*
 * Pure filter logic: no DOM. Used by the page (app.js) and by the Node tests.
 *
 * URL format (query string):
 *   ?neighborhood=Old+Town&neighborhood=Riverside&bedrooms=1&minRent=1200&maxRent=1800
 * - neighborhood: repeatable, must match a neighborhood in the data
 * - bedrooms: a single whole number that appears in the data (0 = studio)
 * - minRent / maxRent: whole dollars, 0 or more
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.ListingFilters = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var PARAM = {
    neighborhoods: 'neighborhood',
    bedrooms: 'bedrooms',
    minRent: 'minRent',
    maxRent: 'maxRent'
  };
  var DIGITS = /^\d+$/;

  function emptyFilters() {
    return { neighborhoods: [], bedrooms: null, minRent: null, maxRent: null };
  }

  // Build the option lists from the listing data itself.
  function deriveOptions(listings) {
    var neighborhoods = [];
    var bedrooms = [];
    listings.forEach(function (l) {
      if (neighborhoods.indexOf(l.neighborhood) === -1) neighborhoods.push(l.neighborhood);
      if (bedrooms.indexOf(l.bedrooms) === -1) bedrooms.push(l.bedrooms);
    });
    neighborhoods.sort(function (a, b) { return a.localeCompare(b); });
    bedrooms.sort(function (a, b) { return a - b; });

    var rents = listings.map(function (l) { return l.rent; });
    var rentMin = rents.length ? Math.floor(Math.min.apply(null, rents) / 100) * 100 : 0;
    var rentMax = rents.length ? Math.ceil(Math.max.apply(null, rents) / 100) * 100 : 0;
    return { neighborhoods: neighborhoods, bedrooms: bedrooms, rentMin: rentMin, rentMax: rentMax };
  }

  function bedroomLabel(n) {
    if (n === 0) return 'Studio';
    return n === 1 ? '1 bedroom' : n + ' bedrooms';
  }

  function formatRent(n) {
    return '$' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /*
   * Parse a query string into filters. Values that are unknown or malformed are
   * dropped and reported in `ignored`, so the page can tell the user and fix the URL.
   */
  function parseFilters(search, options) {
    var params = new URLSearchParams(search);
    var filters = emptyFilters();
    var ignored = [];

    params.getAll(PARAM.neighborhoods).forEach(function (hood) {
      if (options.neighborhoods.indexOf(hood) !== -1) {
        if (filters.neighborhoods.indexOf(hood) === -1) filters.neighborhoods.push(hood);
      } else {
        ignored.push({ key: 'neighborhood', value: hood });
      }
    });

    var beds = params.get(PARAM.bedrooms);
    if (beds !== null && beds !== '') {
      var n = DIGITS.test(beds) ? Number(beds) : NaN;
      if (options.bedrooms.indexOf(n) !== -1) {
        filters.bedrooms = n;
      } else {
        ignored.push({ key: 'bedrooms', value: beds });
      }
    }

    ['minRent', 'maxRent'].forEach(function (field) {
      var raw = params.get(PARAM[field]);
      if (raw === null || raw === '') return;
      if (DIGITS.test(raw)) {
        filters[field] = Number(raw);
      } else {
        ignored.push({ key: field, value: raw });
      }
    });

    return { filters: filters, ignored: ignored };
  }

  // Returns a query string with a leading '?', or '' when no filters are set.
  function serializeFilters(filters) {
    var params = new URLSearchParams();
    filters.neighborhoods.forEach(function (hood) {
      params.append(PARAM.neighborhoods, hood);
    });
    if (filters.bedrooms !== null) params.set(PARAM.bedrooms, String(filters.bedrooms));
    if (filters.minRent !== null) params.set(PARAM.minRent, String(filters.minRent));
    if (filters.maxRent !== null) params.set(PARAM.maxRent, String(filters.maxRent));
    var s = params.toString();
    return s ? '?' + s : '';
  }

  // Returns a message if the rent range is inverted, otherwise null.
  function rentRangeError(filters) {
    if (filters.minRent !== null && filters.maxRent !== null && filters.minRent > filters.maxRent) {
      return 'Minimum rent is higher than maximum rent.';
    }
    return null;
  }

  // All conditions are combined with AND. Rent bounds are inclusive.
  function applyFilters(listings, filters) {
    return listings.filter(function (l) {
      if (filters.neighborhoods.length && filters.neighborhoods.indexOf(l.neighborhood) === -1) return false;
      if (filters.bedrooms !== null && l.bedrooms !== filters.bedrooms) return false;
      if (filters.minRent !== null && l.rent < filters.minRent) return false;
      if (filters.maxRent !== null && l.rent > filters.maxRent) return false;
      return true;
    });
  }

  // One chip per active filter, used for the "active filters" list.
  function activeChips(filters) {
    var chips = filters.neighborhoods.map(function (hood) {
      return { field: 'neighborhoods', value: hood, label: 'Neighborhood: ' + hood };
    });
    if (filters.bedrooms !== null) {
      chips.push({ field: 'bedrooms', label: bedroomLabel(filters.bedrooms) });
    }
    if (filters.minRent !== null) {
      chips.push({ field: 'minRent', label: 'Min rent: ' + formatRent(filters.minRent) });
    }
    if (filters.maxRent !== null) {
      chips.push({ field: 'maxRent', label: 'Max rent: ' + formatRent(filters.maxRent) });
    }
    return chips;
  }

  // Returns new filters with one chip removed. The input is not changed.
  function removeFilter(filters, chip) {
    var next = {
      neighborhoods: filters.neighborhoods.slice(),
      bedrooms: filters.bedrooms,
      minRent: filters.minRent,
      maxRent: filters.maxRent
    };
    if (chip.field === 'neighborhoods') {
      next.neighborhoods = next.neighborhoods.filter(function (h) { return h !== chip.value; });
    } else {
      next[chip.field] = null;
    }
    return next;
  }

  return {
    emptyFilters: emptyFilters,
    deriveOptions: deriveOptions,
    bedroomLabel: bedroomLabel,
    formatRent: formatRent,
    parseFilters: parseFilters,
    serializeFilters: serializeFilters,
    rentRangeError: rentRangeError,
    applyFilters: applyFilters,
    activeChips: activeChips,
    removeFilter: removeFilter
  };
});
