# Pricing page from Figma (responsive, keyboard-accessible)

## What's here

```
app/                      React 18 + TypeScript + Vite + react-router-dom sample app
  src/
    App.tsx               Routes + shell (skip link, header, footer)
    main.tsx              BrowserRouter + global styles
    styles/tokens.css     Design tokens (sample values)
    styles/global.css     Reset, focus styles, .button, .visually-hidden, .skip-link
    components/SiteHeader.tsx/.css   Inline nav ≥768px, disclosure "Menu" button below
    components/SiteFooter.tsx/.css
    components/FaqList.tsx/.css      Disclosure-pattern FAQ
    pages/PricingPage.tsx/.css       Hero, plan radio group, feature list, FAQ
    data/site.ts          Sample nav, plans, FAQ content
figma-reference/
  design-spec.md          Stand-in spec for the Figma node (SAMPLE values)
```

Run: `cd app && npm install && npm run dev` (then `npm run build` to type-check and bundle).

## Important: this is not verified against a real Figma file

- No Figma URL, export, or Figma MCP tools were available in this session, so `get_design_context`
  and `get_screenshot` could not be run. `figma-reference/design-spec.md` contains **sample** values.
  Every colour, size, and spacing value must be checked against the real node before this counts as
  a visual match.
- No existing React project was present in the work folder, so the "project conventions" could not be
  inspected. The structure above (component folders with colocated CSS, tokens in CSS custom
  properties, `react-router-dom` routing) is a reasonable default, not a copy of your conventions.
  If your project uses CSS Modules, Tailwind, or a component library, the styles should be ported to it.

## Assumptions made for missing mobile layouts

- Mobile-first. Breakpoints 768px (tablet) and 1024px (desktop), matching the spec.
- Header: inline nav at ≥768px; below that a "Menu" disclosure button (`aria-expanded`,
  `aria-controls`). Escape closes it and returns focus to the button.
- Plan cards: 1 column → 2 columns (third card centred full-width) → 3 columns at ≥1024px.
- Feature checklist: 1 column → 2 columns at ≥768px.
- Touch targets are at least 44×44px.
- Footer links (`#docs`, `#privacy`) and the nav targets (`#docs`, `#contact`) are placeholders.

## Accessibility decisions

- Plan selector is a native `<fieldset>`/`<legend>` with radio inputs, so arrow keys, Space, and
  Tab behave as users expect. The radio is visually hidden but focusable, and focus is shown on the
  card with `:focus-within`.
- FAQ uses the disclosure pattern (button with `aria-expanded`/`aria-controls`, region panel),
  not ARIA accordion roles.
- Skip link to `#main`; `:focus-visible` outline on every interactive element; `prefers-reduced-motion`
  respected; `scroll-margin-top` keeps anchor targets clear of the sticky header.
- Heading order: h1 → h2 → h3 (FAQ questions).
- Colour contrast of the sample palette was estimated by hand (text 16:1, muted 6:1, accent button
  text 5.9:1). Not measured with a tool.

## Checks run

- **Static review only.** I checked the code while writing it, not by re-reading each file afterwards. Checked for:
  - class names used in TSX matching the CSS (checked each block);
  - TypeScript issues under the strict tsconfig (unused locals, `useId` from React 18, the `Plan` type import);
  - anchor targets existing for every hash link (`#plans`, `#features`, `#main`; `#docs`, `#privacy`, `#contact` are placeholders).
- **Not run:** `npm install`, `tsc`, `vite build`, the dev server, a browser at narrow (320–390px) or wide
  (1440px) widths, Tab/keyboard walkthrough, axe-core, or a screen reader. This session had no shell
  or browser tool. These checks still need to be run.

## Next steps to finish

1. Provide the Figma URL (or let the Figma MCP run on the desktop selection) so the spec can be
   replaced with real values from `get_design_context`/`get_screenshot`, and any image/icon assets
   can be downloaded from the MCP localhost endpoint.
2. Point me at the existing React project so the components, tokens, and routing can be moved into its
   conventions.
3. Run `npm run build`, then check at 360px and 1440px in DevTools: tab through the page, use arrow keys
   in the plan group, open and close the FAQ with Enter/Space, and run axe.
