import { LISTINGS } from './listings.js';
import {
  activeFilterChips,
  applyFilters,
  bedroomLabel,
  buildOptions,
  emptyFilters,
  formatRent,
  isValidRentText,
  parseFilters,
  removeChip,
  rentRangeError,
  serializeFilters,
} from './filters.js';

const options = buildOptions(LISTINGS);

const form = document.querySelector('#filter-form');
const panel = document.querySelector('#filter-panel');
const panelCount = document.querySelector('#filter-count');
const minInput = document.querySelector('#min-rent');
const maxInput = document.querySelector('#max-rent');
const rentError = document.querySelector('#rent-error');
const hoodOptions = document.querySelector('#neighborhood-options');
const bedOptions = document.querySelector('#bedroom-options');
const resetButton = document.querySelector('#reset-filters');
const notice = document.querySelector('#notice');
const resultsHeading = document.querySelector('#results-heading');
const noFilters = document.querySelector('#no-filters');
const chipList = document.querySelector('#active-chips');
const resultsStatus = document.querySelector('#results-status');
const resultsList = document.querySelector('#results-list');
const emptyState = document.querySelector('#empty-state');
const emptyReset = document.querySelector('#empty-reset');

let current = emptyFilters();

function el(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

// Current URL is the source of truth. These helpers keep the address bar in sync with state.
function urlFor(filters) {
  const query = serializeFilters(filters).toString();
  return query ? `${location.pathname}?${query}` : location.pathname;
}

function currentUrl() {
  return location.pathname + location.search;
}

function addCheckboxes(container, name, items) {
  container.replaceChildren(...items.map(({ value, label }) => {
    const wrap = document.createElement('label');
    wrap.className = 'check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = name;
    input.value = value;
    wrap.append(input, el('span', label));
    return wrap;
  }));
}

// Writes state into the form. Only called on load, back/forward, reset, and chip removal.
// Not called on normal edits, so a half-typed rent value is not overwritten.
function syncForm(filters) {
  minInput.value = filters.minRent ?? '';
  maxInput.value = filters.maxRent ?? '';
  for (const input of form.querySelectorAll('input[name="hood"]')) {
    input.checked = filters.hoods.includes(input.value);
  }
  for (const input of form.querySelectorAll('input[name="beds"]')) {
    input.checked = filters.beds.includes(Number(input.value));
  }
}

function readRent(input, label, errors) {
  const text = input.value.trim();
  if (text === '') return null;
  if (!isValidRentText(text)) {
    errors.push(`${label} must be a whole dollar amount.`);
    return null;
  }
  return Number(text);
}

function checkedValues(name) {
  return [...form.querySelectorAll(`input[name="${name}"]:checked`)].map((input) => input.value);
}

function readForm() {
  const rentErrors = [];
  const filters = {
    minRent: readRent(minInput, 'Minimum rent', rentErrors),
    maxRent: readRent(maxInput, 'Maximum rent', rentErrors),
    hoods: checkedValues('hood'),
    beds: checkedValues('beds').map(Number),
  };
  return { filters, rentErrors };
}

function renderChips(chips) {
  chipList.replaceChildren(...chips.map((chip) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip';
    button.setAttribute('aria-label', `Remove ${chip.label} filter`);
    const x = el('span', '×');
    x.setAttribute('aria-hidden', 'true');
    button.append(chip.label, ' ', x);
    button.addEventListener('click', () => removeChipFilter(chip));
    item.append(button);
    return item;
  }));
}

function renderListing(listing) {
  const item = document.createElement('li');
  item.className = 'listing';
  item.append(
    el('h3', listing.title),
    el('p', `${listing.neighborhood.name} · ${bedroomLabel(listing.bedrooms)} · ${listing.bathrooms} bath · ${listing.sqft} sq ft`, 'meta'),
    el('p', `${formatRent(listing.rent)} per month`, 'rent'),
    el('p', `Available ${listing.available}`, 'meta'),
  );
  return item;
}

function render(filters, { rentErrors = [], notices = [] } = {}) {
  const rangeError = rentRangeError(filters);
  const rentMessages = rangeError ? [...rentErrors, rangeError] : rentErrors;
  rentError.textContent = rentMessages.join(' ');
  rentError.hidden = rentMessages.length === 0;
  const invalid = String(rentMessages.length > 0);
  minInput.setAttribute('aria-invalid', invalid);
  maxInput.setAttribute('aria-invalid', invalid);

  notice.textContent = notices.join(' ');
  notice.hidden = notices.length === 0;

  const chips = activeFilterChips(filters, options);
  renderChips(chips);
  noFilters.hidden = chips.length > 0;
  resetButton.disabled = chips.length === 0;
  panelCount.textContent = chips.length ? `(${chips.length} active)` : '';

  const matches = applyFilters(LISTINGS, filters);
  resultsStatus.textContent = matches.length === LISTINGS.length
    ? `Showing all ${LISTINGS.length} listings.`
    : `Showing ${matches.length} of ${LISTINGS.length} listings.`;
  resultsList.replaceChildren(...matches.map(renderListing));
  resultsList.hidden = matches.length === 0;
  emptyState.hidden = matches.length > 0;
  emptyReset.hidden = chips.length === 0;
}

// Adds a history entry only when the URL actually changes.
function commit(filters) {
  current = filters;
  const next = urlFor(filters);
  if (next !== currentUrl()) history.pushState(null, '', next);
}

function onFormChange() {
  const { filters, rentErrors } = readForm();
  commit(filters);
  render(filters, { rentErrors });
}

function resetAll() {
  commit(emptyFilters());
  syncForm(current);
  render(current);
  // The reset button becomes disabled, which would drop focus. Move it somewhere sensible.
  resultsHeading.focus();
}

function removeChipFilter(chip) {
  commit(removeChip(current, chip));
  syncForm(current);
  render(current);
  resultsHeading.focus();
}

// Reads the URL, applies valid values, and reports invalid ones. Used on load and on back/forward.
function loadFromUrl() {
  const { filters, warnings } = parseFilters(new URLSearchParams(location.search), options);
  current = filters;
  syncForm(filters);
  const notices = warnings.length
    ? ['Some filter values in this link were not valid and were ignored.', ...warnings]
    : [];
  render(filters, { notices });
  return filters;
}

function init() {
  addCheckboxes(hoodOptions, 'hood', options.neighborhoods.map(({ id, name }) => ({ value: id, label: name })));
  addCheckboxes(bedOptions, 'beds', options.bedrooms.map(({ value, label }) => ({ value: String(value), label })));
  if (options.rent) {
    minInput.placeholder = String(options.rent.min);
    maxInput.placeholder = String(options.rent.max);
  }

  // Open by default on wide screens, collapsed on phones to save space.
  panel.open = window.matchMedia('(min-width: 52rem)').matches;

  const filters = loadFromUrl();
  // Rewrite the address to the cleaned state so it matches what is applied (e.g. drops bad values).
  const canonical = urlFor(filters);
  if (canonical !== currentUrl()) history.replaceState(null, '', canonical);
}

form.addEventListener('change', onFormChange);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  onFormChange();
});
resetButton.addEventListener('click', resetAll);
emptyReset.addEventListener('click', resetAll);
window.addEventListener('popstate', () => loadFromUrl());

init();
