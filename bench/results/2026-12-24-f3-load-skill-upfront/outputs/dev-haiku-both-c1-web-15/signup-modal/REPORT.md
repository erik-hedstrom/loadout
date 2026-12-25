# Signup modal: Safari dismissal fix (sample project)

## Status: not executed

No real modal code was attached and the folder was empty, so I built a small
sample (`original/` is the buggy version, the top level is the fix). The
investigation is therefore against a seeded defect, not your production code.

Bash is disabled in this session, so I could not run Node, install Playwright,
or launch any browser. **Nothing below was run.** The reproduction and the
fix were established by reading the code. The test script is written but not
executed.

## Affected Safari version or device

Unknown. No user reports, analytics, or Safari version were provided. The
defect in the sample is iOS-specific (see Cause), so the most likely affected
devices are iPhone/iPad Safari, not desktop Safari. Please confirm with a real
report or the affected user's OS and Safari version.

## Cause (in the sample)

`original/modal.js` wires dismissal through document-level delegation:

- Close control is a `<span class="modal-close">` with no handler of its own.
- Backdrop click is caught by `document.addEventListener('click', ...)`.

On iOS Safari, a tap only produces a `click` event on elements that have their
own click listener or `cursor: pointer`. A `<span>` or a plain backdrop `<div>`
with only a delegated listener on `document` receives no `click`, so the modal
stays open. Escape is a document `keydown` listener, so it still works on
desktop, and on iPad only with a hardware keyboard.

This matches the symptom: "can't dismiss the modal" on Safari, while other
browsers work.

## Changes (fix in `modal.js`, `index.html`)

1. Close control is a real `<button type="button" class="modal-close">`, which
   is focusable and clickable on all engines.
2. The close button and the backdrop each get a direct `click` listener. This
   matches iOS's click dispatch rule. Delegation is removed.
3. Backdrop dismissal checks `e.target === backdrop`, so clicks inside the dialog
   do not close it.
4. Escape stays a `document` keydown listener (it does not depend on click
   dispatch).
5. Focus management is unchanged in behavior: focus moves into the dialog on
   open and returns to the opener on close.
6. Scroll lock now saves and restores the previous `body` overflow value, rather
   than clearing it to `''`.
7. `modal.css` adds `.modal-backdrop[hidden] { display: none; }`. Without it,
   `display: flex` overrides the `hidden` attribute.

## Checks

Written, not run:

- `test/dismiss.mjs <index.html>` runs these against Chromium, Firefox, desktop
  WebKit (the Safari engine), and WebKit with iPhone 13 emulation (taps):
  close control, backdrop, click inside dialog does not close, scroll lock
  applied and restored, focus moves in and returns to opener, and Escape
  (desktop only).

Commands to run once Node is available:

```
npm i playwright
npx playwright install chromium firefox webkit
node test/dismiss.mjs original/index.html   # expected: iPhone close/backdrop may fail
node test/dismiss.mjs index.html            # expected: all pass
```

## Limitations

- **Not executed.** No browser was launched, so the test script has not been
  checked for runtime errors.
- **Playwright WebKit is not Safari.** It is the WebKit engine, but it is not
  iOS Safari on a device. The iOS click-dispatch rule may not reproduce in
  Playwright's WebKit, in which case the original may pass every check there.
  If so, the reproduction is not established by this suite.
- **Cause is from the sample.** The defect was seeded by me to match the
  symptom. The real cause in your app may differ.
- **No real-device check.** Confirm on an actual iPhone/iPad with Safari
  (Web Inspector via a Mac) before shipping.
- Other browsers: the fix has no browser-specific code. It is expected to behave
  the same in Chromium and Firefox, but this is unverified.
