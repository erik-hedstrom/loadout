# Studio Week landing page (responsive, accessible)

React + TypeScript + Vite + react-router-dom. Built from a **placeholder design spec**
because no Figma file, URL, or MCP connection was available. See `design-spec.md`.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check (tsc --noEmit) then production build
npm run preview
```

## Layout of the project

```
src/
  main.tsx                    entry: BrowserRouter, global styles
  App.tsx                     skip link, header, routes, footer
  styles/tokens.css           design tokens (PLACEHOLDER values)
  styles/global.css           base, focus ring, skip link, reduced motion
  styles/footer.css
  components/SiteHeader/      header + disclosure-style mobile menu
  components/Button/          buttonClassName() for <a>/<Link> buttons
  components/FeatureCard/     card with fixed h3 heading level
  pages/HomePage.tsx          hero + features
  pages/AboutPage.tsx         /about
  pages/NotFoundPage.tsx      * route
```

Components are colocated in folders with their CSS. Styling uses plain CSS with custom
properties; the project's existing conventions were not available to inspect.

## Responsive behaviour

| Width | Behaviour |
|---|---|
| < 576px | Single column. Nav collapses behind a "Menu" button. Hero buttons full width. |
| ≥ 576px | Hero buttons side by side. |
| ≥ 768px | Inline nav, no toggle. Two feature columns. |
| ≥ 1024px | Three feature columns. |

## Accessibility

- Skip link to `#main` as the first focusable element.
- Mobile menu is a disclosure button with `aria-expanded` and `aria-controls`.
  Escape closes it and returns focus to the button. It closes on route change.
- Nav uses `aria-label="Primary"`. The active link gets `aria-current="page"` from NavLink.
- One `h1` per page. Sections use `h2`, cards use `h3`. No skipped levels.
- Focus ring is a 3px amber outline (`#b45309`, about 4.7:1 on the background).
- Interactive targets are at least 44px.
- Muted text is about 6.8:1 on the background; primary button text is about 7.6:1.
- `prefers-reduced-motion` disables transitions and animations.

## Verification status

**Not run.** The session had no shell, so `npm install`, `npm run build`, the dev
server, and browser checks could not be executed. The following was done by reading:

- All imports and exports were traced to confirm each is used and each CSS file is
  loaded (`footer.css` was missing from `App.tsx` and was added).
- `tsconfig` is strict with `noUnusedLocals`/`noUnusedParameters`. Checked by reading;
  not compiled.
- Contrast ratios were calculated by hand from the placeholder hex values.
- Layout logic at 320px, 768px, and 1024px+ was traced through the CSS media queries.

Still to do on a machine with Node and a browser:

1. `npm install && npm run build` (confirms type-check and bundle).
2. Run `npm run dev`, then check 320×640 and 1440×900 in DevTools device mode.
   Confirm the menu opens and closes with mouse, keyboard, and Escape.
3. Tab through the whole page once and confirm the focus ring is visible on every control.
4. Run axe DevTools or Lighthouse accessibility and fix anything it flags.
5. Replace the tokens in `src/styles/tokens.css` and the copy in `HomePage.tsx` with the
   real Figma values.
