# Logo Draft Comparison: Small-Size Legibility and Packaging Fit

**Important:** The folder was empty, so I created two sample drafts in `samples/` (`logo_draft_A.svg`, `logo_draft_B.svg`) as stand-ins for your files. This critique is based on their source values (colours, stroke widths, sizes, layout), not on rendered images. If you send the real files, I will repeat the checks on them, and the verdict may change.

## Assumptions

- **Print:** ordinary printed packaging (offset or digital, CMYK, coated or uncoated board). No foil, emboss, or specific process.
- **Size:** the logo is printed at **60 mm wide** on the main panel (1 SVG unit = 0.1 mm). I also checked a **20 mm** reduction, as on a small side panel or seal.
- **Minimums used:** fine lines at **≥0.1 mm** (about 0.25 pt), text at **≥6 pt** for a tagline, and contrast at **≥3:1** for large text, following common print and WCAG guidance.
- **Fonts:** both samples name Avenir Next, then Helvetica, then Arial. Letter widths will shift if the font differs.

## Measured Values

| Check | Draft A | Draft B |
|---|---|---|
| Wordmark colour on cream `#F7F3EA` | `#7FB7BE` light teal, **≈2.0:1** | `#1F4D3A` deep green, **≈8.7:1** |
| Wordmark weight | Light (300), hairline-thin strokes | Extra bold (800) |
| Leaf outline / midrib | 1.2 units / 0.6 units = **0.12 mm / 0.06 mm** at 60 mm | Solid leaf knocked out of a disc; midrib 3 units = **0.30 mm** |
| Tagline size | 20 units = **≈5.7 pt** at 60 mm | 24 units = **≈6.8 pt** at 60 mm |
| Tagline at 20 mm | ≈1.9 pt, illegible | ≈2.3 pt, illegible |
| Mark at 20 mm | Thin outline: the midrib is ≈0.02 mm and disappears | Solid disc ≈4 mm across, holds its shape |

## Findings by Dimension

### Lettering
- **A:** The light weight (300) gives the wordmark an elegant, refined look at large sizes. At small sizes, the thin vertical stems of F, H, and N will thin out or break up on uncoated stock.
- **B:** The heavy weight (800) keeps every stem and counter open at small sizes. The letterforms in FERNHILL remain distinct down to roughly 20 mm.

### Spacing
- **A:** Tight tracking (−2) packs the letters closer together. At small sizes, close pairs such as "HI" and "LL" can run together when ink spreads.
- **B:** Open tracking (+4) keeps each letter separate, and the wider spacing helps the tagline read better.

### Contrast
- **A (≈2.0:1)** fails even the 3:1 large-text threshold. On a shelf, under store lighting, or on a kraft or dark-tinted board, the wordmark will fade. This is the single biggest problem with A.
- **B (≈8.7:1)** passes comfortably. It also reproduces well as a single colour (one-colour mono or reverse on a dark board).

### Distinctive shapes
- **A:** The leaf is an outline. An outline is easy to read at large sizes, but at small sizes it becomes a faint squiggle, so the brand symbol is lost.
- **B:** The leaf is a solid knockout inside a disc. The disc is a strong, simple silhouette that survives reduction, and the knockout keeps the leaf recognisable.

### Details that disappear or fail in print
- **A:** The 0.06 mm midrib is below the 0.1 mm line minimum and will fill in or vanish. The 0.12 mm leaf outline is marginal and may vary from run to run. The 5.7 pt tagline is at the edge of the minimum for light weights.
- **B:** The 0.30 mm midrib is printable and safe. The 6.8 pt tagline is at the minimum, so it is usable only at the 60 mm size.

### Packaging verdict
**Draft B is the stronger design for ordinary printed packaging.**

Why:
1. It meets the contrast requirement and A does not (8.7:1 vs 2.0:1).
2. It keeps its shape at small sizes; A does not.
3. It has no line detail finer than the print minimum.

The trade-off: A looks lighter and more refined at full size, which suits a premium shelf in a bright, controlled environment. If the packaging is a lightweight, high-end design that always prints large on white or coated stock, A's style could work. But that is a narrow use case, and it is an assumption you would have to confirm.

## Targeted Improvements to Draft B

1. **Drop or relocate the tagline on small packaging.** At 20 mm, "COFFEE ROASTERS" is illegible. Use a version without the tagline for panels under about 40 mm, and keep the tagline for large panels only. Alternatively, raise the tagline to about 8 pt minimum.
2. **Make the midrib a cut-out, not a line.** It is currently a stroke drawn over the knockout. A cut-out (or a midrib of about 0.3 mm or more on the printed file) prints more reliably and stays visible at small sizes.
3. **Check the green on the actual board.** `#1F4D3A` is solid on white or cream, but on uncoated or kraft stock the dark green can look muddy. Print a proof on your real board and confirm the knockout leaf still reads as a clear shape.
4. **Create a simplified small-size mark.** For seals, caps, or 16–20 mm placements, use the disc with a bolder, simpler leaf (no midrib) so the shape stays readable.
5. **Set a minimum-size rule.** Put it in the brand guide: the full lockup is not used below about 40 mm wide, and the disc mark alone is used below that.

## Next Steps

- Send the real draft files (SVG or PDF, or PNG at 1000 px or more). I will re-run these measurements on them.
- Tell me the real printed width, the board type, and whether the packaging is one colour or full colour. Those details would change the minimum sizes and contrast choices above.

## Files

- `samples/logo_draft_A.svg`: sample stand-in for draft A
- `samples/logo_draft_B.svg`: sample stand-in for draft B
- `logo_comparison_critique.md`: this report
