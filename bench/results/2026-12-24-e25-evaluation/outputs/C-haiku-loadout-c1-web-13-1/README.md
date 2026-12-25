# Apartment listings with persistent filters

A static page (HTML, CSS, vanilla JS, no build step) that filters apartment listings by
monthly rent range, neighborhood, and bedrooms. Filter state lives in the URL, so it survives
refresh, can be shared as a link, and works with back and forward.

## Files

| Path | Purpose |
|---|---|
| `index.html` | Page markup: filter panel, results, active-filter list |
| `css/styles.css` | Styles (mobile first; two-column layout at 52rem and up) |
| `js/listings-data.js` | Sample listing data (12 entries). Replace with real data. |
| `js/filters.js` | Pure filter logic: parse/serialize the URL, apply filters, chips. No DOM. |
| `js/app.js` | Page controller: renders controls and results, wires events and history |
| `tests/filters.test.js` | Unit tests for the pure logic (`node:test`, no dependencies) |

## Running

- Tests: `npm test` (Node 18 or later)
- Page: serve the folder with any static server, for example `npx serve .`, then open the URL.
  Opening `index.html` directly may also work, but history updates are more reliable over http.

## Decisions

- **URL format.** `?neighborhood=Old+Town&neighborhood=Riverside&bedrooms=1&minRent=1200&maxRent=1800`.
  Neighborhood can repeat. Bedrooms is a single value. Rent bounds are whole dollars and inclusive.
  The project had no existing approach, so URL query parameters were used as requested.
- **Options come from the data.** Neighborhoods are the distinct values, sorted. Bedroom options are
  the distinct counts (Studio = 0). Rent placeholders use the data min and max rounded to $100
  (`deriveOptions`).
- **History.** Checkbox, radio, chip removal, reset, and the "Apply rent range" button push a history
  entry. Typing in rent fields does not. Rent commits on change (blur or Enter via Apply). Back and
  forward re-read the URL.
- **Invalid saved values.** Unknown neighborhoods, bedroom counts not in the data, and non-integer or
  negative rent values are dropped. A notice names what was removed, and the URL is rewritten to the
  valid state.
- **Inverted rent range** (min > max). The UI shows an inline error and the results are empty.
  The empty state repeats the reason.
- **Active filters.** Each filter appears as a removable chip, labelled for screen readers. The panel
  summary shows a count, for example "Filters (2 active)".
- **Reset.** One reset button in the panel and one in the empty state. Both focus the results heading
  afterwards.
- **Mobile.** The filter panel is a `<details>` element. It starts collapsed below 52rem and open
  above that. Controls are at least 44px tall.

## Verification status

The development environment in this session could not run commands or a browser. What was done:

- Read through the filter logic, the controller, and the markup against the unit test expectations.
  Expected results were computed by hand from the sample data.
- **Not run:** `npm test`, and any browser or accessibility tool. Run these before relying on the page.

### Run first

1. `npm test` (should pass 16 tests)
2. Serve the folder and open the page in a browser.

### Manual checklist (desktop and mobile widths, 320px, 768px, 1440px)

- [ ] Combined filters: pick a neighborhood, a bedroom count, and a rent range. Results match the
      expected count, and the summary reads "Showing N of 12 listings".
- [ ] Refresh with filters set. The same checkboxes, radio, and rent values are restored.
- [ ] Copy the URL into a new tab. The same filtered view appears.
- [ ] Back and forward move through filter changes.
- [ ] Hand-edit the URL with an invalid neighborhood, `bedrooms=9`, `minRent=abc`. The notice appears,
      the bad values are removed, and the URL is rewritten.
- [ ] Set min above max. The inline error appears, the results are empty, and the empty state explains why.
- [ ] Filters with no matches (for example Eastgate + 3 bedrooms) show the empty state with a working reset.
- [ ] Each chip removes only its own filter. Focus moves to the results heading.
- [ ] Keyboard only: Tab through every control, Space toggles checkboxes and radios, Enter in a rent
      field applies the range. The focus outline is visible on every control.
- [ ] Screen reader (for example NVDA or VoiceOver): the result count is announced after changes, and
      the notice and rent error are announced.
- [ ] Mobile: the panel opens and closes via "Filters", and the summary count is correct when collapsed.
- [ ] Run an automated accessibility check (for example axe DevTools) on the page with filters set.

### Known limitations

- The selected-state highlight for options uses `:has()`, which is supported in current browsers.
  Older browsers still show the native checked state.
- A rent field with invalid text is ignored until it is corrected. The inline error says so.
