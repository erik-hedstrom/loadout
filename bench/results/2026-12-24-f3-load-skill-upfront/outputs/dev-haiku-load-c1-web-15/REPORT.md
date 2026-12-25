# Signup modal cannot be dismissed (Safari) — investigation and fix

## Read this first: what was and wasn't verified

- **No project was attached.** The work folder was empty, so the modal below is a
  reconstruction I wrote to represent the pattern described. It is not your code.
  The causes map onto common patterns; confirm them against your real modal.
- **Nothing was executed.** Shell access was disabled in this session, so I could not
  install Playwright, launch WebKit, or run the tests. Every "fails before / passes
  after" statement below comes from reading the code, not from a run.
- **Real Safari was not tested.** Safari does not run on Windows. The closest proxy is
  Playwright's WebKit engine. iOS-specific click behaviour (taps on non-clickable
  elements) cannot be reproduced in Playwright; it needs a real iPhone or iOS Simulator.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Sample page and modal markup (fixed version) |
| `modal.js` | Open/close, dismissal, and Escape handling (fixed version) |
| `tests/signup-modal.spec.js` | Dismissal and keyboard regression tests |
| `playwright.config.js` | Desktop Safari (WebKit), iPhone (WebKit), Chromium, Firefox |
| `package.json` | Playwright dependency and scripts |

## Root cause (in the reconstructed modal)

1. **Close control is a `<span>`.** It is not focusable and has no keyboard activation.
   Keyboard users cannot reach or operate it. On iOS Safari, `click` is generally not
   dispatched to non-interactive elements, so a tap on the span does nothing.
2. **Backdrop dismissal relies on a delegated `document` click listener.** On iOS Safari,
   taps on a non-clickable backdrop `div` may not dispatch a `click` that reaches
   `document`, so backdrop taps do nothing. This is the most likely iOS-specific cause.
3. **Escape is bound to the dialog element.** `keydown` only reaches the listener when
   focus is inside the dialog. Clicking dialog content (e.g. the heading) moves focus to
   `<body>` in every browser, and then Escape does nothing.

## Changes

- `index.html`: close control changed from `<span>` to `<button type="button">`
  (keeps `aria-label`). Added `cursor: pointer` to `.modal-backdrop`.
- `modal.js`:
  - Close button gets a direct `click` listener.
  - Backdrop gets a direct `click` listener, which still checks `event.target === backdrop`
    so clicks inside the dialog do not close it.
  - Escape is handled on `document` while the modal is open (`Esc` is also accepted for
    legacy engines).
  - Unchanged on purpose: focus moves to the first input on open and returns to the opener
    on close; `body.modal-open` controls scroll lock.

## Expected test results (not executed)

| Test | Before fix (expected) | After fix (expected) |
| --- | --- | --- |
| Close control click | Pass on desktop; **fails on real iOS** (not testable in Playwright) | Pass |
| Backdrop click | Pass on desktop; **fails on real iOS** (not testable in Playwright) | Pass |
| Click inside dialog does not close | Pass | Pass |
| Escape after focus leaves dialog | **Fail** in all engines | Pass |
| Close control keyboard operable | **Fail** in all engines (span not focusable) | Pass |

The Playwright failures above are the reproducible ones. The iOS tap failures are
inferred from the code and known iOS behaviour, and need a manual check.

## How to run

```
npm install
npx playwright install webkit chromium firefox
npm test                 # all four projects
npm run test:safari      # WebKit desktop + iPhone only
```

To establish the failure first, run the tests against the pre-fix version (restore the
`<span>` markup and the document-level backdrop listener), then against the current files.

## Manual checks still needed (real devices)

- iPhone Safari (iOS 16+): tap ×, tap backdrop, tap inside the dialog, and confirm the
  page does not scroll behind the modal while it is open.
- macOS Safari: Tab to ×, press Enter/Space; press Escape after clicking the heading.
- Confirm the same behaviour in your production modal, since the reconstruction may
  differ from it.

## Known limitations left as-is

- Body scroll lock via `overflow: hidden` is not fully honoured by iOS Safari when touch
  scrolling. It was not changed, to keep the fix narrow. If background scrolling is still
  observed on iOS, it needs a separate fix (e.g. position-fixed body locking).
- No focus trap was added. Tab can leave the dialog. This is existing behaviour, not part
  of this bug.
