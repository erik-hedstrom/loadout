# Design spec (stand-in for the Figma frame)

**Status: assumed values, not extracted from Figma.** No Figma URL, file, or MCP
connection was available for this run. Every value below is a placeholder chosen to
match a plausible studio-scheduling landing page. Replace them with the real values
from the Figma file before shipping.

## Frame to implement

Single landing page at `/` with a header, a hero, and a three-card feature summary,
plus a footer. An `/about` route and a 404 route are included to exercise routing.

## Visual values used (placeholders)

| Token | Value | Where used |
|---|---|---|
| `--color-bg` | `#faf8f5` | page background |
| `--color-surface` | `#ffffff` | header, cards, footer |
| `--color-text` | `#1d1b18` | headings, body text |
| `--color-text-muted` | `#5c5750` | lead text, card body |
| `--color-primary` | `#1f5e4b` | eyebrow, primary button |
| `--color-focus` | `#b45309` | focus ring |
| H1 | `clamp(2rem, 1.25rem + 3vw, 3.5rem)` | hero title |
| H2 | `clamp(1.5rem, 1.1rem + 1.5vw, 2.25rem)` | features heading |
| Body | 1rem / 1.6 | default text |
| Lead | 1.125rem | hero and page leads |

## Responsive behaviour (inferred; no mobile frames were provided)

| Breakpoint | Layout |
|---|---|
| < 36rem (576px) | Hero buttons stack full width. Feature cards in one column. Nav collapses behind a "Menu" button. |
| ≥ 36rem | Hero buttons sit side by side. Gutter grows to 1.5rem. |
| ≥ 48rem (768px) | Inline nav replaces the toggle. Hero padding grows. Feature cards in two columns. |
| ≥ 64rem (1024px) | Feature cards in three columns. |

Touch targets are at least 44px (`--touch-target`).

## Missing assets and access

- **Figma file URL or node IDs.** Needed for `get_design_context` and `get_screenshot`.
- **Figma MCP connection.** No Figma tool was available in this session.
- **Logo.** The header uses the text "Studio Week" in place of a logo SVG.
- **Brand font files.** The stack falls back to system fonts.
- **Mobile frames.** Mobile behaviour above is inferred.
- **Hero imagery or illustration.** None was provided, so the hero is text-only.
- **Real copy.** Feature titles and body text are placeholders.
- **Exact token export.** Colours and type scale are placeholders.
