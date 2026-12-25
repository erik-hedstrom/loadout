/*
 * Page controller. The URL query string is the source of truth for filter state:
 * - Discrete changes (checkbox, radio, chip removal, reset) and the rent "Apply" button push a history entry.
 * - Invalid values found on load are removed and the URL is rewritten to match.
 * - Back/forward (popstate) re-reads the URL.
 */
(function () {
  'use strict';

  var F = window.ListingFilters;
  var LISTINGS = window.LISTINGS;
  var OPTIONS = F.deriveOptions(LISTINGS);
  var FIELD_LABELS = {
    neighborhood: 'Neighborhood',
    bedrooms: 'Bedrooms',
    minRent: 'Minimum rent',
    maxRent: 'Maximum rent'
  };

  var el = {
    panel: document.getElementById('filters-panel'),
    panelCount: document.getElementById('filters-count'),
    form: document.getElementById('filter-form'),
    hoods: document.getElementById('neighborhood-options'),
    beds: document.getElementById('bedroom-options'),
    minRent: document.getElementById('min-rent'),
    maxRent: document.getElementById('max-rent'),
    rentError: document.getElementById('rent-error'),
    reset: document.getElementById('reset-filters'),
    notice: document.getElementById('saved-filter-notice'),
    chipsWrap: document.getElementById('active-filters-wrap'),
    chips: document.getElementById('active-filters'),
    count: document.getElementById('result-count'),
    results: document.getElementById('results'),
    heading: document.getElementById('results-heading')
  };

  var filters = F.emptyFilters();

  // Small DOM helper. The `text` attribute sets textContent, so no HTML is parsed.
  function make(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === 'text') node.textContent = attrs[key];
      else node.setAttribute(key, attrs[key]);
    });
    (children || []).forEach(function (child) { node.appendChild(child); });
    return node;
  }

  function optionLabel(type, name, value, id, text) {
    var input = make('input', { type: type, name: name, value: value, id: id });
    return make('label', { class: 'option', for: id }, [input, make('span', { text: text })]);
  }

  function buildControls() {
    OPTIONS.neighborhoods.forEach(function (name, i) {
      el.hoods.appendChild(optionLabel('checkbox', 'neighborhood', name, 'hood-' + i, name));
    });
    el.beds.appendChild(optionLabel('radio', 'bedrooms', '', 'beds-any', 'Any'));
    OPTIONS.bedrooms.forEach(function (n) {
      el.beds.appendChild(optionLabel('radio', 'bedrooms', String(n), 'beds-' + n, F.bedroomLabel(n)));
    });
  }

  // Empty or invalid text becomes null.
  function toRent(text) {
    var t = text.trim();
    if (t === '') return null;
    var n = Number(t);
    return isFinite(n) && n >= 0 ? Math.round(n) : null;
  }

  function rawRentIsInvalid() {
    return [el.minRent, el.maxRent].some(function (input) {
      return input.value.trim() !== '' && toRent(input.value) === null;
    });
  }

  function readForm() {
    var hoods = Array.from(el.hoods.querySelectorAll('input'))
      .filter(function (i) { return i.checked; })
      .map(function (i) { return i.value; });
    var checked = el.beds.querySelector('input:checked');
    return {
      neighborhoods: hoods,
      bedrooms: checked && checked.value !== '' ? Number(checked.value) : null,
      minRent: toRent(el.minRent.value),
      maxRent: toRent(el.maxRent.value)
    };
  }

  function syncForm(f) {
    Array.from(el.hoods.querySelectorAll('input')).forEach(function (i) {
      i.checked = f.neighborhoods.indexOf(i.value) !== -1;
    });
    Array.from(el.beds.querySelectorAll('input')).forEach(function (i) {
      i.checked = f.bedrooms === null ? i.value === '' : i.value === String(f.bedrooms);
    });
    el.minRent.value = f.minRent === null ? '' : String(f.minRent);
    el.maxRent.value = f.maxRent === null ? '' : String(f.maxRent);
  }

  function updateRentError() {
    var message;
    if (rawRentIsInvalid()) {
      message = 'Enter rent as whole dollars, 0 or more.';
    } else {
      message = F.rentRangeError(readForm()) || '';
    }
    el.rentError.textContent = message;
    el.minRent.setAttribute('aria-invalid', String(message !== ''));
    el.maxRent.setAttribute('aria-invalid', String(message !== ''));
  }

  // mode: 'push' adds a history entry, 'replace' rewrites the current one, 'none' skips the URL.
  function commit(next, mode) {
    filters = next;
    var query = F.serializeFilters(next);
    if (mode !== 'none' && query !== location.search) {
      var method = mode === 'replace' ? 'replaceState' : 'pushState';
      history[method](null, '', location.pathname + query + location.hash);
    }
    el.notice.hidden = true;
    render();
  }

  function resetAll() {
    var next = F.emptyFilters();
    syncForm(next);
    commit(next, 'push');
    el.heading.focus();
  }

  function removeChip(chip) {
    var next = F.removeFilter(filters, chip);
    syncForm(next);
    commit(next, 'push');
    el.heading.focus();
  }

  function renderChips() {
    var chips = F.activeChips(filters);
    el.chips.textContent = '';
    el.chipsWrap.hidden = chips.length === 0;
    el.panelCount.textContent = chips.length ? '(' + chips.length + ' active)' : '';
    chips.forEach(function (chip) {
      var button = make('button', {
        type: 'button',
        class: 'chip',
        'aria-label': 'Remove filter: ' + chip.label
      }, [
        make('span', { text: chip.label }),
        make('span', { 'aria-hidden': 'true', text: '\u00d7' })
      ]);
      button.addEventListener('click', function () { removeChip(chip); });
      el.chips.appendChild(make('li', {}, [button]));
    });
  }

  function listingCard(l) {
    return make('li', { class: 'listing-card' }, [
      make('h3', { text: l.title }),
      make('p', { class: 'meta', text: l.neighborhood + ' \u00b7 ' + F.bedroomLabel(l.bedrooms) }),
      make('p', { class: 'rent', text: F.formatRent(l.rent) + ' / month' })
    ]);
  }

  function emptyState() {
    var rangeError = F.rentRangeError(filters);
    var reason = rangeError
      ? rangeError + ' Adjust the rent range to see listings.'
      : 'No listing matches all of your selected filters. Try removing a neighborhood or choosing a different bedroom count.';
    var reset = make('button', { type: 'button', class: 'button', text: 'Reset filters' });
    reset.addEventListener('click', resetAll);
    return make('div', { class: 'empty-state' }, [
      make('h3', { text: 'No listings match these filters' }),
      make('p', { text: reason }),
      reset
    ]);
  }

  function renderResults(matches) {
    el.results.textContent = '';
    if (matches.length === 0) {
      el.results.appendChild(emptyState());
      return;
    }
    var list = make('ul', { class: 'listing-grid' });
    matches.forEach(function (l) { list.appendChild(listingCard(l)); });
    el.results.appendChild(list);
  }

  function render() {
    var matches = F.applyFilters(LISTINGS, filters);
    updateRentError();
    el.count.textContent = matches.length === LISTINGS.length
      ? 'Showing all ' + LISTINGS.length + ' listings'
      : 'Showing ' + matches.length + ' of ' + LISTINGS.length + ' listings';
    renderChips();
    renderResults(matches);
  }

  function init() {
    buildControls();

    var parsed = F.parseFilters(location.search, OPTIONS);
    filters = parsed.filters;
    syncForm(filters);

    if (parsed.ignored.length) {
      var described = parsed.ignored.map(function (i) {
        return FIELD_LABELS[i.key] + ' "' + i.value + '"';
      });
      el.notice.textContent = 'Some saved filters are no longer available and were removed: ' + described.join(', ') + '.';
      el.notice.hidden = false;
      history.replaceState(null, '', location.pathname + F.serializeFilters(filters) + location.hash);
    }

    // The filter panel is collapsible on small screens and always open on wide ones.
    var wide = window.matchMedia('(min-width: 52rem)');
    el.panel.open = wide.matches;
    wide.addEventListener('change', function (e) { if (e.matches) el.panel.open = true; });

    el.form.addEventListener('change', function () { commit(readForm(), 'push'); });
    el.form.addEventListener('submit', function (e) {
      e.preventDefault();
      commit(readForm(), 'push');
    });
    el.minRent.addEventListener('input', updateRentError);
    el.maxRent.addEventListener('input', updateRentError);
    el.reset.addEventListener('click', resetAll);

    window.addEventListener('popstate', function () {
      filters = F.parseFilters(location.search, OPTIONS).filters;
      syncForm(filters);
      el.notice.hidden = true;
      render();
    });

    render();
  }

  init();
})();
