# Sample pricing page (React + Vite + TypeScript)

This project was created because the folder was empty: no existing React project, no Figma file, and no Figma MCP access were available. The conventions below are the ones this project establishes; if you have an existing project, port these patterns to it.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
npm run typecheck  # typecheck only
```

## Conventions

- `src/components/<Name>/<Name>.tsx` + `<Name>.module.css`: one folder per component, CSS Modules for scoped styles.
- `src/pages/<Name>/`: route-level screens, composed from components.
- `src/styles/tokens.css`: design tokens as CSS custom properties. Components use tokens only, never raw colours.
- `src/styles/global.css`: resets, focus styles, skip link, `visually-hidden`, reduced-motion.
- `src/data/`: typed sample content.
- Routing: `react-router-dom` v6, defined in `src/App.tsx`.
- Responsive: mobile-first `min-width` media queries at 48rem (768px) and 64rem (1024px).

## Design source

`design/design-spec.md` is a sample spec standing in for the Figma frame. Replace its values with the real Figma values when available.

## Verification status

The verification below was not run. In this session, shell execution was disabled, so `npm install`, the build, and the browser checks could not be executed.

- Verified by reading only: file structure, imports and exports, TypeScript strict settings, CSS token references.
- Not yet run: `npm install`, `npm run build`, dev server, axe or Lighthouse accessibility scan, keyboard walkthrough, and visual checks at 375px and 1440px.
