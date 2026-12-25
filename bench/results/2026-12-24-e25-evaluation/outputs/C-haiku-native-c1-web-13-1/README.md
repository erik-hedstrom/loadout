# Apartment listings: filters that survive refresh

A dependency-free static page. Filters live in the URL, so a refresh, a shared link, or Back/Forward all restore the same view.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page markup: filter panel, active-filter chips, results, empty state |
| `app.js` | DOM wiring: reads the URL, writes history, renders |
| `filters.js` | Pure logic: parsing, validation, serialization, filtering, chips (no DOM) |
| `listings.js` | **Sample data** (17 listings). Replace with your real source |
| `styles.css` | Layout, focus styles, 44px touch targets |
| `tests/filters.test.js` | `node:test` unit tests for the pure logic |
| `package.json` | `npm test` and `npm start` |

Sample data is illustrative. The neighborhoods (Riverside, Old Town, Eastgate, Hillcrest, Maple Park), rents ($950 to $3,200), and bedroom counts (Studio to 3) are all derived from `listings.js`. Nothing is hard-coded in the UI.

## URL contract

```
?min_rent=1000&max_rent=2000&hood=riverside&hood=old-town&beds=1
```

- `min_rent` / `max_rent`: whole dollars, inclusive.
- `hood`: repeatable, neighborhood ids.
- `beds`: repeatable, bedroom counts (`0` = studio). Matches exact counts.

Empty params are ignored. The URL is rewritten to a canonical form (sorted values, duplicates removed) so the address bar always matches what is applied.

## Behavior decisions

- **Rent is a min/max range.** Either bound may be blank.
- **Neighborhood and bedrooms are multi-select.** Empty means "any." Within one filter, values are OR-ed. Across filters, they are AND-ed.
- **Invalid saved values are dropped, not trusted.** Non-numeric, negative, or fractional rent, unknown neighborhoods, and unavailable bedroom counts are ignored. A notice says so, and the URL is cleaned.
- **Inverted rent range (min > max):** the range is not applied, and an error explains why. The URL keeps the values so the user can fix them.
- **Each filter change adds one history entry**, so Back returns to the previous filter state.
- **Mobile:** the filter panel is collapsed below 52rem (about 832px) and open on wider screens. The summary shows the active count.
- **Results:** a polite live region announces "Showing N of 17 listings." Removing a chip or resetting moves focus to the results heading, because the focused control disappears.
- **Empty state:** explains the situation and offers "Clear all filters."
- **Security:** all text is set with `textContent`, never `innerHTML`.

## Run it

Modules need an HTTP server (browsers block `file://` module imports):

```bash
npm start            # python -m http.server 8000, then open http://localhost:8000
# Windows without `python` on PATH: py -m http.server 8000
```

Run the unit tests (Node 18+):

```bash
npm test
```

## Verification status

**Not run in this session.** Bash was unavailable, so neither `npm test` nor a browser ran. What I did:

- Read through all modules for import/export consistency, unused imports, and event wiring.
- Hand-checked the expected results in the unit tests against `listings.js` (for example, `min_rent=1000&max_rent=2000&hood=riverside&hood=old-town&beds=1` gives `L-102` and `L-105`).

Before shipping, please run:

1. `npm test`. All tests should pass.
2. Start the server and check the scenarios below in a browser, at 375px width and at desktop width.

### Manual checklist

- [ ] **Combined filters:** set rent 1000–2000, Riverside + Old Town, 1 bed. Results should be `Riverside` 1625 and `Old Town` 1450 only.
- [ ] **Refresh persistence:** apply filters, press F5. Inputs, checkboxes, chips, and results should match.
- [ ] **Direct link:** open the same URL in a new tab. Same result.
- [ ] **Back/Forward:** change a filter, then press Back. The previous filter state should return, including form inputs.
- [ ] **Invalid saved values:** open `?min_rent=abc&hood=nope&beds=9&beds=2`. Only `beds=2` should apply, a notice should explain the rest, and the address bar should clean up.
- [ ] **Inverted range:** `?min_rent=2000&max_rent=1000`. The error should show, both inputs should have `aria-invalid="true"`, and rent should not filter.
- [ ] **Chip removal:** each `×` removes only its filter, and focus lands on the results heading.
- [ ] **Reset:** "Clear all filters" empties the URL, the form, and the chips. The button is disabled when nothing is active.
- [ ] **Empty state:** `?max_rent=2000&hood=maple-park&beds=2` should show the empty state with a working reset.
- [ ] **Keyboard:** Tab through the summary, inputs, checkboxes, chips, and reset. Focus rings should be visible, and Space toggles checkboxes.
- [ ] **Screen reader:** the result count and rent errors should be announced. Each chip should read "Remove … filter". Checkbox labels should read as their neighborhood or bedroom name.
- [ ] **Mobile (375px):** the panel starts collapsed, expands on tap, and all controls are at least 44px tall. Number inputs show the numeric keypad (`inputmode="numeric"`).
- [ ] **Enter in a rent field:** confirm it commits. Browsers differ on whether `change` fires on Enter, so test in Chrome, Firefox, and Safari.

## Known limits and follow-ups

- Bedroom and neighborhood counts are not faceted. An option shows even when it would produce zero results under the other filters. Facet counts are a reasonable next step.
- Currency is USD (`en-US`), as a placeholder.
- No sorting, pagination, or server-side filtering. For a larger catalog, move `applyFilters` to the server and keep the same URL contract.
- Your real project may already use a framework or router (React, Next.js, etc.). This is a standalone version: the URL contract and `filters.js` logic port directly.
