# Design spec: Pricing page (stand-in for the Figma frame)

**Status:** The Figma file and its URL were not provided, and the Figma MCP server is not connected in this session. This spec is a sample created so the implementation can be built and reviewed. Replace the values here with the real Figma values (`get_design_context` / `get_screenshot` on the target node) when access is available.

## Frame structure (top to bottom)

1. Site header: brand on the left, primary nav on the right (wraps on narrow screens).
2. Intro: eyebrow ("Pricing"), H1, one-paragraph lead. Centred, max width 40rem.
3. Billing period toggle: segmented control, Monthly / Annual.
4. Plan cards: Starter, Team (highlighted), Enterprise. Equal height within a row.
5. Status line (live region for CTA feedback).
6. Footnote: prices in USD, annual billing note.

## Tokens

| Token | Value | Use |
|---|---|---|
| `--color-bg` | #ffffff | Page and card background |
| `--color-surface` | #f5f7fa | Toggle track |
| `--color-text` | #1a1d24 | Headings and body |
| `--color-text-muted` | #545b68 | Lead, descriptions, units (6.4:1 on white) |
| `--color-border` | #d5dae3 | Card and header borders |
| `--color-primary` | #2456e0 | Eyebrow, highlighted card, primary CTA (6.0:1 with white text) |
| `--color-primary-hover` | #1b45b8 | Primary CTA hover |
| `--color-primary-soft` | #eaf0ff | Badge, secondary CTA hover |
| `--color-focus` | #1a1d24 | 3px focus ring, 2px offset |

Type scale (rem, root 16px): body 1, small 0.875, lead 1.125, plan name 1.375, price 2.5, H1 `clamp(2rem, 1.5rem + 2.5vw, 3rem)`. Font: Inter, with system-ui fallback. Inter is not bundled; see "Missing assets".

Spacing (4px base): 4, 8, 12, 16, 24, 32, 48, 64 px. Radius: 6 (buttons), 10 (cards), 999 (pills). Minimum touch target: 44px.

## Breakpoints (min-width)

| Name | Width | Layout |
|---|---|---|
| Mobile | 0 to 47.99rem (0 to 767px) | One column. Cards full width up to 28rem. Side padding 16px. |
| Tablet | 48rem (768px) to 63.99rem | Same single column, centred, page padding 32px. |
| Desktop | 64rem (1024px) and up | Three equal columns, 24px gap. |

Tablet layout is an inferred choice. The Figma file did not include tablet or mobile frames.

## Assumptions (inferred, not from the design)

- No mobile or tablet frames were provided, so the single-column stack is an inference.
- The Team plan is the highlighted plan. The "Most popular" badge is text, so emphasis is not conveyed by colour alone.
- Annual pricing is 10 USD per seat per month, against 12 USD monthly, giving "save 17%" and "two months" wording.
- Sample copy: plan names, features, and prices are placeholders.
- CTA buttons are placeholders. Sign-up is not connected, and the page shows a status message instead.

## Accessibility decisions

- Skip link as the first focusable element, targeting `#main`.
- One H1, plan names as H2, feature lists as H3 sections. No skipped levels.
- Billing toggle uses buttons with `aria-pressed` inside a labelled group. Activated by Enter or Space.
- CTA buttons include the plan name in a visually hidden span, so each button has a unique accessible name.
- Feature checkmarks are `aria-hidden`; the feature text carries the meaning.
- Status message uses `role="status"` so CTA feedback is announced.
- Focus rings are visible (3px, high contrast). `prefers-reduced-motion` removes transitions.
- Lists use explicit `role="list"` so Safari keeps list semantics when `list-style` is removed.

## Missing assets and access

- Figma file or node URL: not provided. Figma MCP not connected.
- Brand logo: not provided. The header uses text.
- Inter font files: not provided and not bundled. The fallback stack is used.
- Icons: none needed. The checkmark is a text glyph.
- Real copy, prices, and plan data: sample values only.
