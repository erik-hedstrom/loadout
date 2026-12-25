# Design spec (SAMPLE — stand-in for a Figma node)

No Figma URL, file, or Figma MCP access was available in this session. The values below are
realistic placeholders chosen to demonstrate the page structure. Replace them with values read
from the real node (`get_design_context` / `get_screenshot`) before treating the page as a match.

## Page: "Pricing" (desktop frame 1440 × auto)

| Section     | Content                                                    | Desktop layout                 |
|-------------|------------------------------------------------------------|--------------------------------|
| Header      | Logo text, 4 nav links, "Start free" button                | Row, space-between, 72px tall  |
| Hero        | H1 "Plans that grow with your team", lead paragraph        | Left-aligned text, max 40ch    |
| Plans       | 3 selectable plan cards (Starter, Team, Enterprise)        | 3 columns, 24px gap            |
| Features    | Checklist of 6 features for the selected plan              | 2 columns                      |
| FAQ         | 4 questions, disclosure pattern                            | Single column, max 720px       |
| Footer      | Copyright line, 2 links                                    | Row, space-between             |

## Tokens (sample)

| Token                | Value     | Use                          |
|----------------------|-----------|------------------------------|
| color-text           | #1a1d24   | Body text (contrast 16:1 on white) |
| color-text-muted     | #5b6170   | Helper text (contrast 6:1)   |
| color-surface        | #ffffff   | Page background              |
| color-surface-alt    | #f5f7fa   | Section background           |
| color-border         | #d7dce5   | Card borders                 |
| color-accent         | #2355d6   | Primary buttons, selected plan (contrast 5.9:1 with white) |
| color-accent-text    | #ffffff   | Text on accent               |
| color-focus          | #1a4bb8   | Focus ring (2px, 3:1+ vs surface) |
| font-family          | "Inter", system-ui, sans-serif | |
| type-h1              | clamp(2rem, 1.2rem + 3vw, 3.25rem) / 1.15, weight 700 | |
| type-h2              | clamp(1.5rem, 1.1rem + 1.5vw, 2rem) / 1.2, weight 650 | |
| type-body            | 1rem / 1.6, weight 400 | |
| type-small           | 0.875rem / 1.5 | |
| space scale          | 4, 8, 12, 16, 24, 32, 48, 64, 96 px | |
| radius               | 8px (cards, buttons), 999px (pills) | |

## Responsive rules (assumed — no mobile frames were provided)

- **< 768px (mobile):** header collapses to a "Menu" button that toggles the nav; plan cards
  stack to one column; features stack to one column; hero padding 16px sides.
- **768–1023px (tablet):** nav visible inline; plan cards 2 columns, third card wraps full width
  centered; features 2 columns.
- **≥ 1024px (desktop):** nav inline; plan cards 3 columns; features 2 columns; content max-width 1200px.
- Touch targets ≥ 44 × 44 px on mobile.
