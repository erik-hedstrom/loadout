# Apartment listing filters

Plain HTML, CSS and JavaScript with no dependencies or build step. Open `index.html` in a browser.
The listings in `listings.js` are fictional samples.

## Behavior

- **Rent:** inclusive minimum and maximum; either can be left blank. Applies on Enter, on leaving the field, or with "Apply rent".
- **Neighborhood and bedrooms:** multi-select, with options generated from the data. Any choice within a group matches; all groups must match.
- **Persistence:** filters live in the URL, for example `?min=1500&max=2500&neighborhood=Riverside&beds=1&beds=2`. This covers refresh, shared links and Back/Forward. Opening the page without the query string starts unfiltered.
- **Invalid URL values:** ignored, reported in a notice, and removed from the URL. A reversed rent range drops both bounds.

## Tests

With Node 18 or later, from this folder:

    node --test

The tests cover filtering and URL logic only. **They have not been run yet**, and the page has not been opened in a browser.

## Browser checklist (not yet performed)

Run at a desktop width and at about 375px wide.

1. Select a rent range, two neighborhoods and a bedroom count. Check the results, count and chips.
2. Refresh. The controls and results should be unchanged.
3. Press Back and Forward. The controls should follow the URL.
4. Open `index.html?min=abc&beds=99&neighborhood=Nowhere`. Expect a notice, all listings, and a cleaned URL.
5. Enter a minimum above the maximum. Expect an error and unchanged results.
6. Choose Elm Park and 2 bedrooms. Expect the empty state; its reset button should restore everything.
7. Using only the keyboard, operate every control and remove chips. Focus should stay visible and not jump to the top.
8. With a screen reader, check that the result count and rent errors are announced.
9. On mobile, open and close "Filters", and check there is no horizontal scrolling at 320px.
