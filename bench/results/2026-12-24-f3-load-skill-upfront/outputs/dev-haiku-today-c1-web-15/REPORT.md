# Signup modal: Safari dismissal fix

## Important limitations (read first)

- **The folder was empty.** No project, modal code, or bug report was attached. I built a small sample modal (`before.html` / `signup-modal.before.js`) and fixed that. The root causes below are the ones this sample exhibits. If your real modal differs, check each cause against your code.
- **No Safari, WebKit, or browser was run.** Bash is disabled in this session, so I could not install Playwright or launch a browser. The fix is verified by reading the code only. The reproduction script is written and ready, but I have not executed it.
- **Safari version and device are unknown.** No user agent, analytics, or ticket data was available.
- **iOS click behaviour cannot be reproduced in desktop WebKit.** The iPhone profile in the script uses Playwright's emulation, which may not match real iOS Safari's tap-to-click rules.

## Likely causes (in the sample)

1. **Close control is not a real button.** `<span role="button" tabindex="0">` has no key handler, so Enter/Space do nothing. It also has no `cursor` hint, and iOS Safari only dispatches `click` to elements it treats as clickable. A real `<button>` avoids both problems.
2. **Backdrop has no cursor hint.** A `click` listener on a plain `div` is not enough on iOS Safari. Without `cursor: pointer`, taps on the backdrop may never produce a click.
3. **Escape is bound to the modal element.** `open()` never moves focus into the dialog, so the keydown is dispatched to the page body or the opener and never reaches the listener. Escape fails in every browser, so it is not Safari-specific.
4. **Focus is not managed.** Focus is not moved in on open, not returned on close, and not trapped.

## Changes

| File | Change |
|---|---|
| `index.html` | Close control is now `<button type="button" aria-label="Close">`. |
| `signup-modal.js` | Escape handled at `document` level while open. Focus moves into the dialog on open and returns to the opener on close. Tab is trapped in the dialog. Scroll lock restores the previous `overflow` value instead of clearing it. |
| `styles.css` | `.modal__backdrop { cursor: pointer; }`. Added `.modal[hidden] { display: none; }` so `hidden` works with `display: flex`. |
| `before.html` | Original markup, using `signup-modal.before.js`. A small style override keeps the backdrop cursor at its original `auto` for a faithful baseline. |
| `repro/dismiss-check.mjs` | Playwright WebKit checks run against both pages in desktop Safari and iPhone profiles. |
| `package.json` | Adds `playwright` and a `serve` script. |

## Checks

Run these on your machine:

```
npm install
npx playwright install webkit
npm run serve          # in one terminal
npm run check:webkit   # in another
```

Expected results, predicted from the code and **not yet observed**:

- `before.html`: Escape, focus-on-open, and focus-return checks fail in WebKit. Close control and backdrop may pass on desktop, and may fail on the iPhone profile.
- `index.html`: all checks pass.

Still to do, which I could not run here:

- Real Safari on macOS and iOS (the reported platform), since WebKit in Playwright is not the same as Safari on a device.
- Chrome, Firefox, and Edge regression runs. The script only covers WebKit.
- Keyboard-only pass in a real browser, and VoiceOver on iOS/macOS.
- Body scroll lock on iOS. `overflow: hidden` on `body` does not stop background scrolling on older iOS Safari. I preserved the existing approach and did not change it.
