# Apartment listing filters

No build step or dependencies. Open `index.html` in a browser.

The listings in `data.js` are **made-up samples**. Replace them with yours
(`id, title, neighborhood, bedrooms, bathrooms, rent`); the neighborhood and
bedroom options are generated from the data.

## Behavior

- Filters are stored in the URL: `?min_rent=1500&max_rent=2500&neighborhood=Old+Town&beds=1&beds=2`
- Filter types combine with AND. Several neighborhoods or bedroom counts combine with OR.
- Each change adds one history entry, so Back and Forward step through filter views.
- Unrecognized URL values are ignored, removed from the URL, and reported on the page.
- A typed minimum above the maximum shows an error and leaves the current results unchanged.
- Visiting the page without a query string starts unfiltered; nothing is stored on the device.

## Tests

`node tests.js`, or open `tests.html`. These cover filtering and URL parsing, not the page itself.

## Browser checklist

- [ ] Choose a range, two neighborhoods and a bedroom count, then refresh: all remain.
- [ ] Copy the URL into a new tab: same view.
- [ ] Back and Forward restore controls, chips and results together.
- [ ] Open `index.html?min_rent=abc&beds=9&neighborhood=Nowhere`: notice shown, URL cleaned, all listings shown.
- [ ] Select Elm Park and Studio: empty state appears and its reset button works.
- [ ] Type minimum 3000 and maximum 1000: error shown, results unchanged.
- [ ] Using only the keyboard: reach every control, remove a chip, reset. Focus stays visible.
- [ ] With a screen reader: result count, errors and ignored-value notice are announced.
- [ ] At 320px wide: no sideways scroll, the Filters panel opens and closes.
- [ ] At 768px and 1440px: filters sit beside the results.
