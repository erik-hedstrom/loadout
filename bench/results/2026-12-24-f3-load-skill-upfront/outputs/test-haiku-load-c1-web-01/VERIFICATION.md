# Mobile navbar fix: verification

Status: verified by reading the code only. No browser was available in this session,
so nothing below has been run in a real browser yet.

## Browser checks to run (open index.html, compare with before/index.html)

Widths: 320, 375, 390, 767, 768, 1024, 1440 px (DevTools device mode).

| Check | Expected (after fix) |
|---|---|
| 320px, tap Menu | Six links stacked vertically, each full width, no horizontal scrollbar |
| Menu open/close | Toggle `aria-expanded` flips true/false; tapping Menu again closes it |
| Closed menu + Tab | Tab skips the nav links entirely (visibility: hidden) |
| Open menu + Tab | Focus moves through all six links in order |
| Escape while open | Menu closes; focus returns to the Menu button |
| Tap a link | Menu closes |
| Tap outside | Menu closes |
| Target size | Menu button and each link row are at least 44 x 44 px |
| Focus ring | Visible yellow outline on Menu button and links (keyboard Tab) |
| Screen reader | Button announced as "Menu, button, collapsed/expanded"; nav announced as "Main" landmark |
| 768px and up | Inline nav with Home/Services/Case studies/Pricing/Careers/Contact in one row; no Menu button |
| Resize from open menu to 1024px | Menu state resets; inline nav unchanged |
| Reduced motion | Menu appears without fade |

## Automated checks worth adding later
- axe-core run on the page at 320px and 1440px (name, aria-expanded, focus order).
- Playwright test: open/close, Escape focus return, Tab order when closed.
